"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Money } from "@/components/ui/Money";
import { parseDecimalToMinor } from "@/lib/finance/money";

export interface CashFlowCategory {
  id: string;
  name: string;
  actualMinor: string;
  averageMinor: string;
  budgetMinor: string;
  rollover: boolean;
  isEssential: boolean;
}

export interface MonthlySummary {
  month: string;
  incomeMinor: string;
  expenseMinor: string;
  netMinor: string;
  savingsRateBps: number;
}

export function CashFlowView({
  month,
  categories,
  summary,
}: {
  month: string;
  categories: CashFlowCategory[];
  summary: MonthlySummary[];
}) {
  const router = useRouter();
  const [rows, setRows] = useState(categories);
  const [errorMessage, setErrorMessage] = useState("");
  const [status, setStatus] = useState("");

  function stepMonth(offset: number) {
    const [year, value] = month.split("-").map(Number);
    const next = new Date(Date.UTC(year, value - 1 + offset, 1));
    const nextMonth = `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}`;
    router.push(`/cash-flow?month=${nextMonth}`);
  }

  async function saveCategory(id: string, changes: Partial<CashFlowCategory>) {
    setErrorMessage("");
    const original = rows.find((row) => row.id === id);
    if (!original) return;
    const next = { ...original, ...changes };
    try {
      const budget = next.budgetMinor.trim()
        ? parseDecimalToMinor(next.budgetMinor).toString()
        : null;
      const response = await fetch(`/api/categories/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          budgetMonthlyMinor: budget,
          rollover: next.rollover,
          isEssential: next.isEssential,
        }),
      });
      const body: unknown = await response.json();
      if (!response.ok) {
        const message =
          typeof body === "object" && body !== null && "error" in body && typeof body.error === "string"
            ? body.error
            : "Could not update category budget.";
        throw new Error(message);
      }
      setRows(rows.map((row) => row.id === id ? next : row));
      setStatus(`${next.name} budget updated.`);
      router.refresh();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Could not update category budget.");
    }
  }

  const maximum = rows.reduce((largest, row) => {
    const actual = BigInt(row.actualMinor);
    const average = BigInt(row.averageMinor);
    let budget = 0n;
    if (row.budgetMinor.trim()) {
      try {
        budget = parseDecimalToMinor(row.budgetMinor);
      } catch {
        budget = 0n;
      }
    }
    return [largest, actual, average, budget].reduce(
      (best, value) => value > best ? value : best,
      1n,
    );
  }, 1n);

  return (
    <div className="mx-auto max-w-[1280px] space-y-5 px-5 py-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.02em]">Cash Flow</h1>
          <p className="mt-1 text-sm text-secondary">Monthly budgets compared with spending and recent averages.</p>
        </div>
        <div aria-label="Month selector" className="flex h-9 items-center rounded-md border border-hairline bg-surface">
          <button aria-label="Previous month" className="h-full px-3 text-secondary hover:bg-subtle" onClick={() => stepMonth(-1)} type="button">‹</button>
          <span className="min-w-24 text-center text-sm font-medium tabular-nums lining-nums">{month}</span>
          <button aria-label="Next month" className="h-full px-3 text-secondary hover:bg-subtle disabled:opacity-40" disabled={month >= new Date().toISOString().slice(0, 7)} onClick={() => stepMonth(1)} type="button">›</button>
        </div>
      </div>

      <section className="overflow-hidden rounded-lg border border-hairline bg-surface">
        <div className="flex h-12 items-center justify-between border-b border-hairline px-4">
          <h2 className="text-sm font-semibold tracking-[-0.02em]">Actual vs. budget</h2>
          <div className="flex gap-4 text-[11px] text-muted">
            <span>Actual</span><span>Budget</span><span>3-month average</span>
          </div>
        </div>
        {rows.length === 0 ? (
          <p className="px-4 py-8 text-sm text-muted">No expense categories are available.</p>
        ) : (
          <div className="divide-y divide-hairline">
            {rows.map((row) => {
              const actual = BigInt(row.actualMinor);
              const average = BigInt(row.averageMinor);
              let budgetMinor = 0n;
              if (row.budgetMinor.trim()) {
                try {
                  budgetMinor = parseDecimalToMinor(row.budgetMinor);
                } catch {
                  budgetMinor = 0n;
                }
              }
              const width = (value: bigint) => `${Math.max(0, Math.min(100, Number((value * 10_000n) / maximum) / 100))}%`;
              return (
                <div className="grid gap-4 px-4 py-4 lg:grid-cols-[180px_minmax(200px,1fr)_300px]" key={row.id}>
                  <div className="min-w-0">
                    <a className="truncate text-sm font-medium text-primary hover:underline" href={`/transactions?month=${month}&category=${encodeURIComponent(row.id)}`}>{row.name}</a>
                    <p className="mt-1 text-xs text-muted">
                      Actual <Money amountMinor={actual} className="text-secondary" />
                    </p>
                  </div>
                  <div className="space-y-2 self-center">
                    <div className="relative h-2 rounded-full bg-subtle">
                      <span className="absolute inset-y-0 left-0 rounded-full bg-accent" style={{ width: width(actual) }} />
                    </div>
                    <div className="relative h-2 rounded-full bg-subtle">
                      <span className="absolute inset-y-0 left-0 rounded-full bg-primary/30" style={{ width: width(budgetMinor) }} />
                    </div>
                    <div className="relative h-2 rounded-full bg-subtle">
                      <span className="absolute inset-y-0 left-0 rounded-full bg-secondary/35" style={{ width: width(average) }} />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3 lg:grid-cols-[1fr_auto]">
                    <label className="space-y-1 text-[11px] text-muted">
                      Monthly cap
                      <input
                        aria-label={`${row.name} monthly budget`}
                        className="h-8 w-full rounded-md border border-hairline bg-canvas px-2 text-right text-xs text-primary tabular-nums lining-nums"
                        inputMode="decimal"
                        onBlur={() => void saveCategory(row.id, {})}
                        onChange={(event) => setRows(rows.map((item) => item.id === row.id ? { ...item, budgetMinor: event.target.value } : item))}
                        placeholder="No limit"
                        value={row.budgetMinor}
                      />
                    </label>
                    <div className="space-y-1">
                      <label className="flex h-8 items-center gap-2 text-[11px] text-secondary">
                        <input checked={row.rollover} onChange={(event) => void saveCategory(row.id, { rollover: event.target.checked })} type="checkbox" />
                        Rollover
                      </label>
                      <label className="flex h-8 items-center gap-2 text-[11px] text-secondary">
                        <input checked={row.isEssential} onChange={(event) => void saveCategory(row.id, { isEssential: event.target.checked })} type="checkbox" />
                        Essential
                      </label>
                    </div>
                    <div className="col-span-2 flex justify-between text-[11px] text-muted lg:col-span-2">
                      <span>Average <Money amountMinor={average} className="text-muted" /></span>
                      {budgetMinor > 0n ? (
                        <span className={actual > budgetMinor ? "text-negative" : "text-secondary"}>
                          Budget <Money amountMinor={budgetMinor} className="text-inherit" />
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {errorMessage ? <p aria-live="polite" className="text-sm text-negative" role="alert">{errorMessage}</p> : null}
      {status ? <p aria-live="polite" className="text-sm text-secondary" role="status">{status}</p> : null}

      <section className="overflow-hidden rounded-lg border border-hairline bg-surface">
        <div className="flex h-12 items-center border-b border-hairline px-4">
          <h2 className="text-sm font-semibold tracking-[-0.02em]">Six-month summary</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px]">
            <thead>
              <tr className="h-10 border-b border-hairline text-left text-[11px] font-medium uppercase tracking-wide text-muted">
                <th className="px-4">Month</th>
                <th className="px-4 text-right">Income</th>
                <th className="px-4 text-right">Expense</th>
                <th className="px-4 text-right">Net</th>
                <th className="px-4 text-right">Savings rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline">
              {summary.map((item) => (
                <tr className="h-11 text-sm" key={item.month}>
                  <td className="px-4 text-secondary">{item.month}</td>
                  <td className="px-4 text-right"><Money amountMinor={BigInt(item.incomeMinor)} className="text-secondary" /></td>
                  <td className="px-4 text-right"><Money amountMinor={BigInt(item.expenseMinor)} className="text-secondary" /></td>
                  <td className="px-4 text-right"><Money amountMinor={BigInt(item.netMinor)} className="text-primary" /></td>
                  <td className="px-4 text-right"><span className="tabular-nums lining-nums">{(item.savingsRateBps / 100).toFixed(2)}%</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="border-t border-hairline px-4 py-3 text-xs text-muted">Internal transfers are excluded; refunds reduce their expense categories.</p>
      </section>
    </div>
  );
}
