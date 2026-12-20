"use client";

import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
} from "@tanstack/react-table";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { MerchantMonogram } from "@/components/ui/MerchantMonogram";
import { Money } from "@/components/ui/Money";
import { formatMinor } from "@/lib/finance/money";

export interface TransactionSplitRow {
  id: string;
  categoryId: string | null;
  amountMinor: string;
  notes: string | null;
}

export interface TransactionRow {
  id: string;
  accountId: string;
  accountName: string | null;
  amountMinor: string;
  currency: string;
  authorizedDate: string | null;
  postedDate: string | null;
  rawMerchantName: string | null;
  cleanMerchantName: string | null;
  categoryId: string | null;
  status: "pending" | "posted" | "removed";
  isReviewed: boolean;
  isExcludedFromCashflow: boolean;
  transferPairId: string | null;
  transferPartnerName: string | null;
  refundOfTransactionId: string | null;
  notes: string | null;
  splits: TransactionSplitRow[];
}

interface AccountOption {
  id: string;
  name: string;
  currency: string;
}

interface CategoryOption {
  id: string;
  name: string;
  kind: "expense" | "income" | "transfer";
}

interface Filters {
  search: string;
  month: string;
  account: string;
  category: string;
  status: string;
  review: string;
  hideTransfers: boolean;
}

interface RefundOption {
  id: string;
  amountMinor: string;
  currency: string;
  date: string;
  merchant: string;
}

interface TransactionsViewProps {
  rows: TransactionRow[];
  accounts: AccountOption[];
  categories: CategoryOption[];
  filters: Filters;
  refundOptions: RefundOption[];
}

interface TransactionDraft {
  cleanMerchantName: string;
  categoryId: string;
  notes: string;
  isExcludedFromCashflow: boolean;
  refundOfTransactionId: string;
}

interface RuleOffer {
  merchant: string;
  categoryId: string;
}

function isEditableTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      target.closest("input, textarea, select, [contenteditable='true']") !== null)
  );
}

async function requestJson(url: string, method: string, body: unknown): Promise<unknown> {
  const response = await fetch(url, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const value: unknown = await response.json();
  if (!response.ok) {
    const message =
      typeof value === "object" &&
      value !== null &&
      "error" in value &&
      typeof value.error === "string"
        ? value.error
        : "The request could not be completed.";
    throw new Error(message);
  }
  return value;
}

function merchantName(row: TransactionRow): string {
  return row.cleanMerchantName ?? row.rawMerchantName ?? "Unknown merchant";
}

export function TransactionsView({
  rows,
  accounts,
  categories,
  filters,
  refundOptions,
}: TransactionsViewProps) {
  const router = useRouter();
  const [selectedId, setSelectedId] = useState(rows[0]?.id ?? "");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [ruleOffer, setRuleOffer] = useState<RuleOffer | null>(null);
  const [createBackfill, setCreateBackfill] = useState(false);
  const [message, setMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const categorySelectRef = useRef<HTMLSelectElement>(null);
  const selected = rows.find((row) => row.id === selectedId) ?? null;

  useEffect(() => {
    if (!rows.some((row) => row.id === selectedId)) {
      setSelectedId(rows[0]?.id ?? "");
    }
  }, [rows, selectedId]);

  const markReviewed = useCallback(async () => {
    const current = rows.find((row) => row.id === selectedId);
    if (!current || current.isReviewed) return;
    setErrorMessage("");
    try {
      await requestJson(`/api/transactions/${encodeURIComponent(current.id)}`, "PATCH", {
        isReviewed: true,
      });
      router.refresh();
      setMessage("Transaction marked reviewed.");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Could not mark transaction reviewed.");
    }
  }, [rows, router, selectedId]);

  const openDetail = useCallback(() => {
    if (selectedId) setDrawerOpen(true);
  }, [selectedId]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        isEditableTarget(event.target)
      ) {
        return;
      }
      const currentIndex = rows.findIndex((row) => row.id === selectedId);
      if (event.key.toLowerCase() === "j") {
        event.preventDefault();
        setSelectedId(rows[Math.min(currentIndex + 1, rows.length - 1)]?.id ?? "");
      } else if (event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSelectedId(rows[Math.max(currentIndex - 1, 0)]?.id ?? "");
      } else if (event.key === "Enter") {
        event.preventDefault();
        openDetail();
      } else if (event.key.toLowerCase() === "c") {
        event.preventDefault();
        categorySelectRef.current?.focus();
      } else if (event.key.toLowerCase() === "r") {
        event.preventDefault();
        void markReviewed();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [markReviewed, openDetail, rows, selectedId]);

  async function createRule() {
    if (!ruleOffer) return;
    setErrorMessage("");
    try {
      await requestJson("/api/rules", "POST", {
        matchPattern: ruleOffer.merchant,
        matchType: "contains",
        assignCategoryId: ruleOffer.categoryId,
      });
      if (createBackfill) {
        const result = await requestJson("/api/rules/backfill", "POST", {});
        const count =
          typeof result === "object" &&
          result !== null &&
          "matchedCount" in result &&
          typeof result.matchedCount === "number"
            ? result.matchedCount
            : 0;
        setMessage(`Rule created. ${count} existing transaction${count === 1 ? "" : "s"} updated.`);
      } else {
        setMessage("Rule created for future matches.");
      }
      setRuleOffer(null);
      router.refresh();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Could not create merchant rule.");
    }
  }

  const changeCategory = useCallback(async (row: TransactionRow, categoryId: string) => {
    const nextCategoryId = categoryId || null;
    setErrorMessage("");
    try {
      await requestJson(`/api/transactions/${encodeURIComponent(row.id)}`, "PATCH", {
        categoryId: nextCategoryId,
      });
      setRuleOffer(
        nextCategoryId
          ? {
              merchant: merchantName(row),
              categoryId: nextCategoryId,
            }
          : null,
      );
      setMessage("Category updated.");
      router.refresh();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Could not update category.");
    }
  }, [router]);

  const columns = useMemo<ColumnDef<TransactionRow>[]>(
    () => [
      {
        id: "merchant",
        header: "Merchant",
        cell: ({ row }) => {
          const transaction = row.original;
          const isTransfer = transaction.transferPairId !== null;
          return (
            <div className={`flex min-w-0 items-center gap-3 ${isTransfer ? "opacity-55" : ""}`}>
              <MerchantMonogram className="size-7 text-[10px]" name={merchantName(transaction)} />
              <span className="min-w-0 truncate text-sm text-primary">
                {merchantName(transaction)}
                {isTransfer ? (
                  <span className="ml-2 inline-flex rounded-md border border-hairline px-1.5 py-0.5 text-[10px] text-muted">
                    Transfer pair
                  </span>
                ) : null}
              </span>
            </div>
          );
        },
      },
      {
        id: "date",
        header: "Date",
        cell: ({ row }) => (
          <span className="text-xs text-muted tabular-nums lining-nums">
            {row.original.postedDate ?? row.original.authorizedDate ?? "—"}
          </span>
        ),
      },
      {
        id: "account",
        header: "Account",
        cell: ({ row }) => (
          <span className="block max-w-36 truncate text-xs text-secondary">
            {row.original.accountName ?? "Unknown account"}
          </span>
        ),
      },
      {
        id: "category",
        header: "Category",
        cell: ({ row }) => (
          <select
            aria-label={`Category for ${merchantName(row.original)}`}
            className="h-8 max-w-40 rounded-md border border-hairline bg-surface px-2 text-xs text-secondary"
            onChange={(event) => void changeCategory(row.original, event.target.value)}
            onClick={(event) => event.stopPropagation()}
            ref={row.original.id === selectedId ? categorySelectRef : undefined}
            value={row.original.categoryId ?? ""}
          >
            <option value="">Uncategorized</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>{category.name}</option>
            ))}
          </select>
        ),
      },
      {
        id: "status",
        header: "Status",
        cell: ({ row }) => (
          <span className="text-xs capitalize text-muted">{row.original.status}</span>
        ),
      },
      {
        id: "amount",
        header: () => <span className="block text-right">Amount</span>,
        cell: ({ row }) => (
          <span className="block text-right">
            <Money
              amountMinor={BigInt(row.original.amountMinor)}
              currency={row.original.currency}
              className="text-sm text-primary"
            />
          </span>
        ),
      },
    ],
    [categories, changeCategory, selectedId],
  );
  // TanStack Table v8 exposes stable table APIs that React Compiler intentionally cannot memoize.
  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({ data: rows, columns, getCoreRowModel: getCoreRowModel() });

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const next = new URLSearchParams();
    for (const key of ["search", "month", "account", "category", "status", "review"]) {
      const value = formData.get(key);
      if (typeof value === "string" && value.trim()) next.set(key, value.trim());
    }
    if (formData.get("hideTransfers") === "on") next.set("hideTransfers", "true");
    router.push(`/transactions${next.size ? `?${next.toString()}` : ""}`);
  }

  return (
    <>
      <div className="mx-auto max-w-[1280px] space-y-5 px-5 py-6 lg:px-8">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.02em]">Transactions</h1>
          <p className="mt-1 text-sm text-secondary">Review, categorize, and inspect your activity.</p>
        </div>
        <form
          className="grid gap-3 rounded-lg border border-hairline bg-surface p-4 md:grid-cols-4 xl:grid-cols-8"
          onSubmit={applyFilters}
        >
          <input
            aria-label="Search transactions"
            className="h-9 rounded-md border border-hairline bg-canvas px-3 text-sm outline-none focus:border-accent"
            defaultValue={filters.search}
            name="search"
            placeholder="Search merchant or notes"
          />
          <input
            aria-label="Filter by month"
            className="h-9 rounded-md border border-hairline bg-canvas px-3 text-sm"
            defaultValue={filters.month}
            name="month"
            type="month"
          />
          <select className="h-9 rounded-md border border-hairline bg-canvas px-2 text-sm" defaultValue={filters.account} name="account">
            <option value="">All accounts</option>
            {accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
          </select>
          <select className="h-9 rounded-md border border-hairline bg-canvas px-2 text-sm" defaultValue={filters.category} name="category">
            <option value="">All categories</option>
            {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
          </select>
          <select className="h-9 rounded-md border border-hairline bg-canvas px-2 text-sm" defaultValue={filters.status} name="status">
            <option value="">All statuses</option>
            <option value="posted">Posted</option>
            <option value="pending">Pending</option>
            <option value="removed">Removed</option>
          </select>
          <select className="h-9 rounded-md border border-hairline bg-canvas px-2 text-sm" defaultValue={filters.review} name="review">
            <option value="">All review states</option>
            <option value="unreviewed">Needs review</option>
            <option value="reviewed">Reviewed</option>
          </select>
          <label className="flex items-center gap-2 text-xs text-secondary">
            <input defaultChecked={filters.hideTransfers} name="hideTransfers" type="checkbox" />
            Hide transfers
          </label>
          <button className="h-9 rounded-md bg-accent px-3 text-sm font-medium text-surface" type="submit">Apply filters</button>
        </form>

        {ruleOffer ? (
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-hairline bg-surface px-4 py-3">
            <div>
              <p className="text-sm font-medium">Category updated for {ruleOffer.merchant}.</p>
              <button className="mt-1 text-xs text-accent underline underline-offset-2" onClick={() => void createRule()} type="button">
                Create rule for future matches
              </button>
            </div>
            <label className="flex items-center gap-2 text-xs text-secondary">
              <input checked={createBackfill} onChange={(event) => setCreateBackfill(event.target.checked)} type="checkbox" />
              Also apply to matching existing transactions
            </label>
            <button aria-label="Dismiss rule suggestion" className="rounded-md px-2 py-1 text-xs text-muted hover:bg-subtle" onClick={() => setRuleOffer(null)} type="button">Dismiss</button>
          </section>
        ) : null}
        {errorMessage ? <p aria-live="polite" className="text-sm text-negative" role="alert">{errorMessage}</p> : null}
        {message ? <p aria-live="polite" className="text-sm text-secondary" role="status">{message}</p> : null}

        <section className="overflow-hidden rounded-lg border border-hairline bg-surface">
          <div className="flex h-12 items-center justify-between border-b border-hairline px-4">
            <h2 className="text-sm font-semibold tracking-[-0.02em]">Activity</h2>
            <span className="text-xs text-muted">{rows.length} shown · J/K move · Enter details · C category · R review</span>
          </div>
          {rows.length === 0 ? (
            <p className="px-4 py-8 text-sm text-muted">No transactions match these filters.</p>
          ) : (
            <div className="max-h-[70vh] overflow-auto">
              <table className="w-full min-w-[900px] border-collapse">
                <thead className="sticky top-0 z-10 bg-surface">
                  {table.getHeaderGroups().map((headerGroup) => (
                    <tr className="h-10 border-b border-hairline text-left text-[11px] font-medium uppercase tracking-wide text-muted" key={headerGroup.id}>
                      {headerGroup.headers.map((header) => (
                        <th className="px-4" key={header.id}>
                          {header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}
                        </th>
                      ))}
                    </tr>
                  ))}
                </thead>
                <tbody className="divide-y divide-hairline">
                  {table.getRowModel().rows.map((tableRow) => {
                    const row = tableRow.original;
                    return (
                      <tr
                        aria-selected={row.id === selectedId}
                        className={`h-11 cursor-pointer ${row.id === selectedId ? "bg-subtle" : "hover:bg-canvas"} ${row.transferPairId ? "text-muted" : ""}`}
                        key={row.id}
                        onClick={() => setSelectedId(row.id)}
                        onDoubleClick={openDetail}
                      >
                        {tableRow.getVisibleCells().map((cell) => (
                          <td className="px-4" key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {drawerOpen && selected ? (
        <TransactionDrawer
          categories={categories}
          onClose={() => setDrawerOpen(false)}
          onSaved={(updated) => {
            setMessage("Transaction details saved.");
            setDrawerOpen(false);
            if (updated) router.refresh();
          }}
          refundOptions={refundOptions}
          transaction={selected}
        />
      ) : null}
    </>
  );
}

function TransactionDrawer({
  transaction,
  refundOptions,
  categories,
  onClose,
  onSaved,
}: {
  transaction: TransactionRow;
  refundOptions: RefundOption[];
  categories: CategoryOption[];
  onClose: () => void;
  onSaved: (updated: boolean) => void;
}) {
  const [draft, setDraft] = useState<TransactionDraft>({
    cleanMerchantName: transaction.cleanMerchantName ?? "",
    categoryId: transaction.categoryId ?? "",
    notes: transaction.notes ?? "",
    isExcludedFromCashflow: transaction.isExcludedFromCashflow,
    refundOfTransactionId: transaction.refundOfTransactionId ?? "",
  });
  const [errorMessage, setErrorMessage] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  async function saveDetails(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSaving(true);
    setErrorMessage("");
    try {
      await requestJson(`/api/transactions/${encodeURIComponent(transaction.id)}`, "PATCH", {
        cleanMerchantName: draft.cleanMerchantName.trim() || null,
        categoryId: draft.categoryId || null,
        notes: draft.notes.trim() || null,
        isExcludedFromCashflow: draft.isExcludedFromCashflow,
        refundOfTransactionId: draft.refundOfTransactionId || null,
      });
      onSaved(true);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Could not save transaction.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-40 bg-black/30" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <aside aria-label="Transaction details" aria-modal="true" className="absolute inset-y-0 right-0 flex w-full max-w-xl flex-col border-l border-hairline bg-surface" role="dialog">
        <div className="flex h-14 items-center justify-between border-b border-hairline px-5">
          <h2 className="text-sm font-semibold tracking-[-0.02em]">Transaction details</h2>
          <button className="rounded-md border border-hairline px-3 py-1.5 text-xs text-secondary hover:bg-subtle" onClick={onClose} type="button">Close</button>
        </div>
        <div className="flex-1 space-y-6 overflow-y-auto p-5">
          <section className="flex items-center gap-3">
            <MerchantMonogram name={merchantName(transaction)} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{merchantName(transaction)}</p>
              <p className="mt-1 text-xs text-muted tabular-nums lining-nums">{transaction.postedDate ?? transaction.authorizedDate ?? "—"} · {transaction.accountName ?? "Unknown account"}</p>
            </div>
            <Money amountMinor={BigInt(transaction.amountMinor)} currency={transaction.currency} className="text-sm font-medium" />
          </section>
          <p className="rounded-md border border-hairline bg-canvas px-3 py-2 text-xs text-secondary">
            Bank description: {transaction.rawMerchantName ?? "Not provided"}
          </p>
          {transaction.transferPairId ? (
            <p className="rounded-md border border-hairline px-3 py-2 text-xs text-secondary">
              Linked transfer: {transaction.transferPartnerName ?? "Paired transaction"}
            </p>
          ) : null}
          <form className="space-y-4" onSubmit={(event) => void saveDetails(event)}>
            <label className="block space-y-1.5 text-xs font-medium text-secondary">
              Clean merchant name
              <input className="h-9 w-full rounded-md border border-hairline bg-canvas px-3 text-sm text-primary" onChange={(event) => setDraft({ ...draft, cleanMerchantName: event.target.value })} value={draft.cleanMerchantName} />
            </label>
            <label className="block space-y-1.5 text-xs font-medium text-secondary">
              Category
              <select className="h-9 w-full rounded-md border border-hairline bg-canvas px-2 text-sm text-primary" onChange={(event) => setDraft({ ...draft, categoryId: event.target.value })} value={draft.categoryId}>
                <option value="">Uncategorized</option>
                {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
              </select>
            </label>
            <label className="block space-y-1.5 text-xs font-medium text-secondary">
              Notes
              <textarea className="min-h-20 w-full rounded-md border border-hairline bg-canvas px-3 py-2 text-sm text-primary" onChange={(event) => setDraft({ ...draft, notes: event.target.value })} value={draft.notes} />
            </label>
            <label className="flex items-center gap-2 text-sm text-secondary">
              <input checked={draft.isExcludedFromCashflow} onChange={(event) => setDraft({ ...draft, isExcludedFromCashflow: event.target.checked })} type="checkbox" />
              Exclude from cash flow
            </label>
            <label className="block space-y-1.5 text-xs font-medium text-secondary">
              Refund of
              <select className="h-9 w-full rounded-md border border-hairline bg-canvas px-2 text-sm text-primary" onChange={(event) => setDraft({ ...draft, refundOfTransactionId: event.target.value })} value={draft.refundOfTransactionId}>
                <option value="">Not a refund</option>
                {refundOptions.filter((row) => row.id !== transaction.id && row.amountMinor !== "0").map((row) => (
                  <option key={row.id} value={row.id}>{row.merchant} · {row.date || "—"} · {formatMinor(BigInt(row.amountMinor), row.currency)}</option>
                ))}
              </select>
            </label>
            {errorMessage ? <p aria-live="polite" className="text-sm text-negative" role="alert">{errorMessage}</p> : null}
            <button className="h-9 rounded-md bg-accent px-4 text-sm font-medium text-surface disabled:opacity-60" disabled={isSaving} type="submit">{isSaving ? "Saving..." : "Save details"}</button>
          </form>
          <SplitEditor categories={categories} splits={transaction.splits} transaction={transaction} />
        </div>
      </aside>
    </div>
  );
}

function SplitEditor({
  transaction,
  categories,
  splits,
}: {
  transaction: TransactionRow;
  categories: CategoryOption[];
  splits: TransactionSplitRow[];
}) {
  const [parts, setParts] = useState(
    splits.map((split) => ({ categoryId: split.categoryId ?? "", amountMinor: split.amountMinor, notes: split.notes ?? "" })),
  );
  const [status, setStatus] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const total = parts.reduce((sum, part) => {
    if (!/^-?\d+$/.test(part.amountMinor)) return sum;
    return sum + BigInt(part.amountMinor);
  }, 0n);
  const remaining = BigInt(transaction.amountMinor) - total;
  const valid = parts.length > 0 && parts.every((part) => /^-?\d+$/.test(part.amountMinor));

  async function saveSplits() {
    setErrorMessage("");
    try {
      await requestJson(`/api/transactions/${encodeURIComponent(transaction.id)}/splits`, "PUT", {
        splits: parts.map((part) => ({
          categoryId: part.categoryId || null,
          amountMinor: part.amountMinor,
          notes: part.notes.trim() || null,
        })),
      });
      setStatus("Splits saved.");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Could not save splits.");
    }
  }

  return (
    <section className="space-y-3 border-t border-hairline pt-5">
      <div>
        <h3 className="text-sm font-semibold tracking-[-0.02em]">Split editor</h3>
        <p className="mt-1 text-xs text-secondary">Enter split amounts in paise/cents. Remaining: <span className="font-medium tabular-nums lining-nums">{formatMinor(remaining, transaction.currency)}</span></p>
      </div>
      {parts.map((part, index) => (
        <div className="grid grid-cols-[1fr_110px_auto] gap-2" key={`${transaction.id}-split-${index}`}>
          <select aria-label={`Split ${index + 1} category`} className="h-9 min-w-0 rounded-md border border-hairline bg-canvas px-2 text-xs" onChange={(event) => setParts(parts.map((current, position) => position === index ? { ...current, categoryId: event.target.value } : current))} value={part.categoryId}>
            <option value="">Uncategorized</option>
            {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
          </select>
          <input aria-label={`Split ${index + 1} amount in paise or cents`} className="h-9 w-full rounded-md border border-hairline bg-canvas px-2 text-right text-xs tabular-nums lining-nums" inputMode="numeric" onChange={(event) => setParts(parts.map((current, position) => position === index ? { ...current, amountMinor: event.target.value } : current))} placeholder="Amount in paise/cents" value={part.amountMinor} />
          <button aria-label={`Remove split ${index + 1}`} className="h-9 rounded-md border border-hairline px-2 text-xs text-secondary hover:bg-subtle" onClick={() => setParts(parts.filter((_, position) => position !== index))} type="button">Remove</button>
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <button className="h-8 rounded-md border border-hairline px-3 text-xs text-secondary hover:bg-subtle" onClick={() => setParts([...parts, { categoryId: "", amountMinor: "0", notes: "" }])} type="button">Add split</button>
        <button className="h-8 rounded-md bg-accent px-3 text-xs font-medium text-surface disabled:opacity-50" disabled={!valid || remaining !== 0n} onClick={() => void saveSplits()} type="button">Save splits</button>
      </div>
      {status ? <p className="text-xs text-secondary" role="status">{status}</p> : null}
      {errorMessage ? <p className="text-xs text-negative" role="alert">{errorMessage}</p> : null}
    </section>
  );
}
