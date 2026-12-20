"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Money } from "@/components/ui/Money";
import { MerchantMonogram } from "@/components/ui/MerchantMonogram";

interface ReviewTransaction {
  id: string;
  merchant: string;
  date: string;
  amountMinor: string;
  currency: string;
  categoryId: string | null;
}

interface ReviewCategory {
  id: string;
  name: string;
}

interface ReviewQueueProps {
  transactions: ReviewTransaction[];
  categories: ReviewCategory[];
}

export function ReviewQueue({
  transactions,
  categories,
}: ReviewQueueProps) {
  const router = useRouter();
  const [selected, setSelected] = useState<Record<string, string>>({});
  const [errorMessage, setErrorMessage] = useState("");
  const [savingId, setSavingId] = useState("");

  async function approve(transaction: ReviewTransaction) {
    setErrorMessage("");
    setSavingId(transaction.id);
    try {
      const response = await fetch(`/api/transactions/${transaction.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          categoryId:
            selected[transaction.id] ?? transaction.categoryId ?? null,
          isReviewed: true,
        }),
      });
      if (!response.ok) {
        const body: unknown = await response.json();
        const message =
          typeof body === "object" &&
          body !== null &&
          "error" in body &&
          typeof body.error === "string"
            ? body.error
            : "Could not approve this transaction.";
        throw new Error(message);
      }
      router.refresh();
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Could not approve this transaction.",
      );
    } finally {
      setSavingId("");
    }
  }

  return (
    <section className="rounded-lg border border-hairline bg-surface">
      <div className="flex h-12 items-center justify-between border-b border-hairline px-4">
        <h2 className="text-sm font-semibold tracking-[-0.02em]">
          Needs Review
        </h2>
        <span className="text-xs text-muted">{transactions.length}</span>
      </div>
      {transactions.length === 0 ? (
        <p className="px-4 py-5 text-sm text-muted">Nothing needs review.</p>
      ) : (
        <ul className="divide-y divide-hairline">
          {transactions.map((transaction) => (
            <li
              className="flex min-h-16 items-center gap-3 px-4 py-2"
              key={transaction.id}
            >
              <MerchantMonogram name={transaction.merchant} className="size-8" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-primary">
                  {transaction.merchant}
                </p>
                <p className="text-xs text-muted tabular-nums lining-nums">
                  {transaction.date}
                </p>
              </div>
              <Money
                amountMinor={BigInt(transaction.amountMinor)}
                currency={transaction.currency}
                className="text-sm text-primary"
              />
              <select
                aria-label={`Category for ${transaction.merchant}`}
                className="h-8 max-w-32 rounded-md border border-hairline bg-surface px-2 text-xs text-secondary"
                onChange={(event) =>
                  setSelected((current) => ({
                    ...current,
                    [transaction.id]: event.target.value,
                  }))
                }
                value={
                  selected[transaction.id] ?? transaction.categoryId ?? ""
                }
              >
                <option value="">Uncategorized</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </select>
              <button
                className="h-8 rounded-md border border-hairline px-2 text-xs text-secondary hover:bg-subtle disabled:opacity-60"
                disabled={savingId === transaction.id}
                onClick={() => void approve(transaction)}
                type="button"
              >
                {savingId === transaction.id ? "Saving" : "Approve"}
              </button>
            </li>
          ))}
        </ul>
      )}
      {errorMessage ? (
        <p aria-live="polite" className="px-4 py-2 text-xs text-negative" role="alert">
          {errorMessage}
        </p>
      ) : null}
    </section>
  );
}
