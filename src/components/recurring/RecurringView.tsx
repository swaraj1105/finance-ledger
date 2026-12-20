"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { MerchantMonogram } from "@/components/ui/MerchantMonogram";
import { Money } from "@/components/ui/Money";

export interface RecurringRow {
  id: string;
  merchant: string;
  cadence: "weekly" | "monthly" | "annual";
  expectedAmountMinor: string;
  previousAmountMinor: string | null;
  nextDueDate: string | null;
  priceChangeFlag: boolean;
  accountName: string;
  currency: string;
  categoryName: string;
  isActive: boolean;
}

export function RecurringView({
  rows: initialRows,
  today,
  limitDate,
}: {
  rows: RecurringRow[];
  today: string;
  limitDate: string;
}) {
  const router = useRouter();
  const [rows, setRows] = useState(initialRows);
  const [errorMessage, setErrorMessage] = useState("");
  const upcoming = rows
    .filter((row) => row.isActive && row.nextDueDate !== null && row.nextDueDate >= today && row.nextDueDate <= limitDate)
    .sort((left, right) => (left.nextDueDate ?? "").localeCompare(right.nextDueDate ?? ""));
  const expectedTotal = upcoming.reduce((total, row) => {
    const amount = BigInt(row.expectedAmountMinor);
    return total + (amount < 0n ? -amount : amount);
  }, 0n);

  async function patch(row: RecurringRow, changes: Partial<Pick<RecurringRow, "isActive" | "priceChangeFlag">>) {
    setErrorMessage("");
    try {
      const response = await fetch(`/api/recurring/${encodeURIComponent(row.id)}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(changes),
      });
      const body: unknown = await response.json();
      if (!response.ok) {
        const message =
          typeof body === "object" && body !== null && "error" in body && typeof body.error === "string"
            ? body.error
            : "Could not update recurring series.";
        throw new Error(message);
      }
      setRows(rows.map((item) => item.id === row.id ? { ...item, ...changes } : item));
      router.refresh();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Could not update recurring series.");
    }
  }

  return (
    <div className="mx-auto max-w-[1280px] space-y-5 px-5 py-6 lg:px-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-[-0.02em]">Recurring</h1>
        <p className="mt-1 text-sm text-secondary">Upcoming bills and subscriptions detected from your activity.</p>
      </div>

      <section className="rounded-lg border border-hairline bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold tracking-[-0.02em]">Due in the next 30 days</h2>
            <p className="mt-1 text-xs text-muted tabular-nums lining-nums">{today} — {limitDate}</p>
          </div>
          <div className="text-right">
            <p className="text-[11px] text-muted">Expected total</p>
            <Money amountMinor={expectedTotal} className="text-lg font-semibold tracking-[-0.02em]" />
          </div>
        </div>
        {upcoming.length === 0 ? (
          <p className="px-4 py-6 text-sm text-muted">No active bills are due in this window.</p>
        ) : (
          <ul className="divide-y divide-hairline">
            {upcoming.slice(0, 5).map((row) => (
              <li className="flex h-11 items-center gap-3 px-4" key={row.id}>
                <MerchantMonogram className="size-7 text-[10px]" name={row.merchant} />
                <span className="min-w-0 flex-1 truncate text-sm">{row.merchant}</span>
                <span className="text-xs text-muted tabular-nums lining-nums">{row.nextDueDate}</span>
                <Money amountMinor={BigInt(row.expectedAmountMinor) < 0n ? -BigInt(row.expectedAmountMinor) : BigInt(row.expectedAmountMinor)} currency={row.currency} className="text-sm text-secondary" />
              </li>
            ))}
          </ul>
        )}
      </section>

      {errorMessage ? <p aria-live="polite" className="text-sm text-negative" role="alert">{errorMessage}</p> : null}
      <section className="overflow-hidden rounded-lg border border-hairline bg-surface">
        <div className="flex h-12 items-center border-b border-hairline px-4">
          <h2 className="text-sm font-semibold tracking-[-0.02em]">Recurring series</h2>
        </div>
        {rows.length === 0 ? (
          <p className="px-4 py-8 text-sm text-muted">No recurring series have been identified yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px]">
              <thead>
                <tr className="h-10 border-b border-hairline text-left text-[11px] font-medium uppercase tracking-wide text-muted">
                  <th className="px-4">Merchant</th><th className="px-3">Cadence</th>
                  <th className="px-3 text-right">Expected</th><th className="px-3 text-right">Previous</th>
                  <th className="px-3 text-right">Change</th><th className="px-3">Next due</th>
                  <th className="px-3">Account / category</th><th className="px-4 text-right">Active</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {rows.map((row) => {
                  const expected = BigInt(row.expectedAmountMinor);
                  const previous = row.previousAmountMinor === null ? null : BigInt(row.previousAmountMinor);
                  const expectedMagnitude = expected < 0n ? -expected : expected;
                  const previousMagnitude =
                    previous === null ? null : previous < 0n ? -previous : previous;
                  const delta =
                    previousMagnitude === null ? null : expectedMagnitude - previousMagnitude;
                  return (
                    <tr className={`h-11 text-sm ${row.isActive ? "" : "text-muted"}`} key={row.id}>
                      <td className="px-4">
                        <div className="flex items-center gap-2">
                          <MerchantMonogram className="size-7 text-[10px]" name={row.merchant} />
                          <span className="max-w-40 truncate">{row.merchant}</span>
                          {row.priceChangeFlag ? <span className="rounded-md border border-warning px-1.5 py-0.5 text-[10px] text-warning">Price increase</span> : null}
                        </div>
                      </td>
                      <td className="px-3 capitalize text-secondary">{row.cadence}</td>
                      <td className="px-3 text-right"><Money amountMinor={expectedMagnitude} currency={row.currency} className="text-secondary" /></td>
                      <td className="px-3 text-right">{previousMagnitude === null ? <span className="text-muted">—</span> : <Money amountMinor={previousMagnitude} currency={row.currency} className="text-secondary" />}</td>
                      <td className="px-3 text-right">
                        {delta === null ? <span className="text-muted">—</span> : (
                          <span className={row.priceChangeFlag && delta > 0n ? "text-negative" : "text-secondary"}>
                            <Money amountMinor={delta} currency={row.currency} className="text-inherit" />
                          </span>
                        )}
                      </td>
                      <td className="px-3 text-xs text-muted tabular-nums lining-nums">{row.nextDueDate ?? "—"}</td>
                      <td className="px-3">
                        <span className="block max-w-40 truncate text-xs text-secondary">{row.accountName} · {row.categoryName}</span>
                      </td>
                      <td className="px-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          {row.priceChangeFlag ? <button className="text-[10px] text-secondary underline underline-offset-2" onClick={() => void patch(row, { priceChangeFlag: false })} type="button">Dismiss flag</button> : null}
                          <input aria-label={`${row.merchant} active`} checked={row.isActive} onChange={(event) => void patch(row, { isActive: event.target.checked })} type="checkbox" />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
