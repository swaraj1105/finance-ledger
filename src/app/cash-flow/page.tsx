import { and, count, eq, gte, lt, sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { DemoDataButton } from "@/components/overview/DemoDataButton";
import { EmptyStateActions } from "@/components/overview/EmptyStateActions";
import { AppShell } from "@/components/shell/AppShell";
import { CashFlowView, type CashFlowCategory, type MonthlySummary } from "@/components/cash-flow/CashFlowView";
import { db } from "@/db";
import { bankConnections, categories, financialAccounts, transactions } from "@/db/schema";
import {
  computeCategoryBreakdown,
  computeNetCashFlow,
  type LedgerCategory,
  type LedgerTransaction,
} from "@/lib/finance/ledger";
import { getSession } from "@/lib/session";
import { getDefaultCurrencyForUser } from "@/lib/finance/preferences";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

interface PageProps {
  searchParams: SearchParams;
}

function shiftMonth(month: string, offset: number): string {
  const [year, value] = month.split("-").map(Number);
  const date = new Date(Date.UTC(year, value - 1 + offset, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

function validMonth(value: string | string[] | undefined, current: string): string {
  if (typeof value !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value) || value > current) {
    return current;
  }
  return value;
}

function dateForMonth(month: string): string {
  const [year, value] = month.split("-").map(Number);
  const day = new Date(Date.UTC(year, value, 0)).getUTCDate();
  return `${month}-${String(day).padStart(2, "0")}`;
}

function monthStart(month: string): string {
  return `${month}-01`;
}

function monthLabel(month: string): string {
  const [year, value] = month.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric", timeZone: "UTC" })
    .format(new Date(Date.UTC(year, value - 1, 1)));
}

function decimalFromMinor(amount: bigint | null): string {
  if (amount === null) return "";
  const negative = amount < 0n;
  const absolute = negative ? -amount : amount;
  const whole = absolute / 100n;
  const fraction = String(absolute % 100n).padStart(2, "0");
  return `${negative ? "-" : ""}${whole.toString()}.${fraction}`;
}

function isInMonth(row: LedgerTransaction, month: string): boolean {
  return (row.postedDate ?? row.authorizedDate)?.slice(0, 7) === month;
}

function LoadingCashFlow() {
  return (
    <div className="mx-auto max-w-[1280px] space-y-5 px-5 py-6 lg:px-8" aria-label="Loading cash flow">
      <div className="h-14 animate-pulse rounded-lg border border-hairline bg-surface" />
      <div className="h-72 animate-pulse rounded-lg border border-hairline bg-surface" />
      <div className="h-64 animate-pulse rounded-lg border border-hairline bg-surface" />
    </div>
  );
}

export default function CashFlowPage({ searchParams }: PageProps) {
  return (
    <Suspense fallback={<LoadingCashFlow />}>
      <CashFlowContent searchParams={searchParams} />
    </Suspense>
  );
}

async function CashFlowContent({ searchParams }: PageProps) {
  const session = await getSession();
  if (!session) redirect("/login");

  const userId = session.user.id;
  const params = await searchParams;
  const currentMonth = new Date().toISOString().slice(0, 7);
  const month = validMonth(params.month, currentMonth);
  const firstMonth = shiftMonth(month, -5);
  const [accountRows, categoryRows, connections, transactionCount, transactionRows, defaultCurrency] =
    await Promise.all([
      db
        .select({ id: financialAccounts.id })
        .from(financialAccounts)
        .where(eq(financialAccounts.userId, userId)),
      db
        .select({
          id: categories.id,
          name: categories.name,
          kind: categories.kind,
          budgetMonthlyMinor: categories.budgetMonthlyMinor,
          rollover: categories.rollover,
          isEssential: categories.isEssential,
        })
        .from(categories)
        .where(eq(categories.userId, userId)),
      db
        .select({ id: bankConnections.id, provider: bankConnections.provider })
        .from(bankConnections)
        .where(eq(bankConnections.userId, userId)),
      db
        .select({ value: count() })
        .from(transactions)
        .where(eq(transactions.userId, userId)),
      db
        .select({
          id: transactions.id,
          userId: transactions.userId,
          accountId: transactions.accountId,
          amountMinor: transactions.amountMinor,
          categoryId: transactions.categoryId,
          status: transactions.status,
          postedDate: transactions.postedDate,
          authorizedDate: transactions.authorizedDate,
          transferPairId: transactions.transferPairId,
          isExcludedFromCashflow: transactions.isExcludedFromCashflow,
        })
        .from(transactions)
        .where(
          and(
            eq(transactions.userId, userId),
            gte(
              sql<string>`coalesce(${transactions.postedDate}, ${transactions.authorizedDate})`,
              monthStart(firstMonth),
            ),
            lt(
              sql<string>`coalesce(${transactions.postedDate}, ${transactions.authorizedDate})`,
              shiftMonth(month, 1) + "-01",
            ),
          ),
        ),
      getDefaultCurrencyForUser(userId),
    ]);

  const ledgerCategories: LedgerCategory[] = categoryRows;
  const ledgerTransactions: LedgerTransaction[] = transactionRows;
  const categoryBreakdown = computeCategoryBreakdown(
    ledgerTransactions,
    ledgerCategories,
    month === currentMonth ? new Date() : dateForMonth(month),
  );
  const categoriesForView: CashFlowCategory[] = categoryBreakdown.map((item) => {
    const source = categoryRows.find((category) => category.id === item.categoryId);
    return {
      id: item.categoryId,
      name: item.name,
      actualMinor: item.spentMinor.toString(),
      averageMinor: item.averageMonthlyMinor.toString(),
      budgetMinor: decimalFromMinor(item.budgetMonthlyMinor),
      rollover: source?.rollover ?? false,
      isEssential: source?.isEssential ?? false,
    };
  });
  const summary: MonthlySummary[] = Array.from({ length: 6 }, (_, index) => {
    const selectedMonth = shiftMonth(month, index - 5);
    const result = computeNetCashFlow(
      ledgerTransactions.filter((row) => isInMonth(row, selectedMonth)),
      ledgerCategories,
    );
    return {
      month: monthLabel(selectedMonth),
      incomeMinor: result.incomeMinor.toString(),
      expenseMinor: result.expenseMinor.toString(),
      netMinor: result.netMinor.toString(),
      savingsRateBps: result.savingsRateBps,
    };
  });
  const plaidConfigured = Boolean(
    process.env.PLAID_CLIENT_ID?.trim() && process.env.PLAID_SECRET?.trim(),
  );

  return (
    <AppShell
      connections={connections.map(({ id, provider }) => ({ id, provider }))}
      defaultCurrency={defaultCurrency}
      plaidConfigured={plaidConfigured}
      userEmail={session.user.email}
    >
      {accountRows.length === 0 || transactionCount[0]?.value === 0 ? (
        <div className="mx-auto max-w-[1280px] px-5 py-8 lg:px-8">
          <section className="rounded-lg border border-hairline bg-surface p-8">
            <p className="text-xs font-medium uppercase tracking-wide text-muted">Cash flow</p>
            <h1 className="mt-3 text-2xl font-semibold tracking-[-0.02em]">Start with your financial data</h1>
            <p className="mt-2 text-sm leading-6 text-secondary">Import a statement, connect a bank, or load private demo data for this account.</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <DemoDataButton />
              <EmptyStateActions plaidConfigured={plaidConfigured} />
            </div>
          </section>
        </div>
      ) : (
        <CashFlowView categories={categoriesForView} key={month} month={month} summary={summary} />
      )}
    </AppShell>
  );
}
