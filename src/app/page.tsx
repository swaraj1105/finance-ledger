import { and, count, desc, eq, gte, lte, ne, sql } from "drizzle-orm";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/shell/AppShell";
import { DemoDataButton } from "@/components/overview/DemoDataButton";
import { EmptyStateActions } from "@/components/overview/EmptyStateActions";
import {
  OverviewCharts,
  type CashFlowChartPoint,
  type PacingChartPoint,
} from "@/components/overview/OverviewCharts";
import { OverviewToolbar } from "@/components/overview/OverviewToolbar";
import { ReviewQueue } from "@/components/overview/ReviewQueue";
import { MerchantMonogram } from "@/components/ui/MerchantMonogram";
import { Money } from "@/components/ui/Money";
import { db } from "@/db";
import {
  bankConnections,
  categories,
  financialAccounts,
  recurringSeries,
  transactions,
} from "@/db/schema";
import {
  computeCategoryBreakdown,
  computeCumulativePacing,
  computeNetCashFlow,
  computeSafeToSpend,
  type LedgerCategory,
  type LedgerTransaction,
} from "@/lib/finance/ledger";
import { getSession } from "@/lib/session";
import { getDefaultCurrencyForUser } from "@/lib/finance/preferences";

type SearchParams = Promise<
  Record<string, string | string[] | undefined>
>;

interface PageProps {
  searchParams: SearchParams;
}

function monthStart(month: string): string {
  return `${month}-01`;
}

function monthEnd(month: string): string {
  const [year, value] = month.split("-").map(Number);
  const date = new Date(Date.UTC(year, value, 0));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
}

function shiftMonth(month: string, offset: number): string {
  const [year, value] = month.split("-").map(Number);
  const date = new Date(Date.UTC(year, value - 1 + offset, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

function validMonth(value: string | undefined, currentMonth: string): string {
  if (!value || !/^\d{4}-\d{2}$/.test(value)) return currentMonth;
  const monthNumber = Number(value.slice(5, 7));
  if (monthNumber < 1 || monthNumber > 12 || value > currentMonth) {
    return currentMonth;
  }
  return value;
}

function dateInMonth(transaction: LedgerTransaction, month: string): boolean {
  const date = transaction.postedDate ?? transaction.authorizedDate;
  return date !== null && date.slice(0, 7) === month;
}

function monthLabel(month: string): string {
  const [year, value] = month.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, value - 1, 1)));
}

function LoadingOverview() {
  return (
    <div className="space-y-5 p-5 lg:p-8" aria-label="Loading overview">
      <div className="h-14 animate-pulse rounded-lg border border-hairline bg-surface" />
      <div className="h-24 animate-pulse rounded-lg border border-hairline bg-surface" />
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="h-80 animate-pulse rounded-lg border border-hairline bg-surface lg:col-span-7" />
        <div className="h-80 animate-pulse rounded-lg border border-hairline bg-surface lg:col-span-5" />
      </div>
    </div>
  );
}

export default function Home({ searchParams }: PageProps) {
  return (
    <Suspense fallback={<LoadingOverview />}>
      <Overview searchParams={searchParams} />
    </Suspense>
  );
}

async function Overview({ searchParams }: PageProps) {
  const session = await getSession();
  if (!session) redirect("/login");

  const userId = session.user.id;
  const params = await searchParams;
  const currentMonth = new Date().toISOString().slice(0, 7);
  const month = validMonth(
    typeof params.month === "string" ? params.month : undefined,
    currentMonth,
  );

  const [accountRows, categoryRows, connectionRows, transactionCount, defaultCurrency] =
    await Promise.all([
      db
        .select({
          id: financialAccounts.id,
          name: financialAccounts.name,
          type: financialAccounts.type,
          currentBalanceMinor: financialAccounts.currentBalanceMinor,
          currency: financialAccounts.currency,
        })
        .from(financialAccounts)
        .where(
          and(
            eq(financialAccounts.userId, userId),
            eq(financialAccounts.isHidden, false),
          ),
        ),
      db
        .select({
          id: categories.id,
          name: categories.name,
          kind: categories.kind,
          budgetMonthlyMinor: categories.budgetMonthlyMinor,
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
      getDefaultCurrencyForUser(userId),
    ]);

  const requestedAccount =
    typeof params.account === "string" ? params.account : null;
  const accountId =
    requestedAccount &&
    accountRows.some((account) => account.id === requestedAccount)
      ? requestedAccount
      : null;
  const filteredAccounts = accountRows.filter(
    (account) => !accountId || account.id === accountId,
  );
  const accountCurrency = filteredAccounts[0]?.currency;
  const displayCurrency =
    accountCurrency &&
    filteredAccounts.every((account) => account.currency === accountCurrency)
      ? accountCurrency
      : defaultCurrency || "INR";
  const fromMonth = shiftMonth(month, -5);
  const accountFilter = accountId
    ? eq(transactions.accountId, accountId)
    : undefined;
  const transactionRows = await db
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
      cleanMerchantName: transactions.cleanMerchantName,
      rawMerchantName: transactions.rawMerchantName,
      currency: transactions.currency,
      isReviewed: transactions.isReviewed,
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        gte(
          sql<string>`coalesce(${transactions.postedDate}, ${transactions.authorizedDate})`,
          monthStart(fromMonth),
        ),
        lte(
          sql<string>`coalesce(${transactions.postedDate}, ${transactions.authorizedDate})`,
          monthEnd(month),
        ),
        ne(transactions.status, "removed"),
        accountFilter,
      ),
    )
    .orderBy(
      desc(
        sql<string>`coalesce(${transactions.postedDate}, ${transactions.authorizedDate})`,
      ),
    );

  const [recurringRows] = await Promise.all([
    db
      .select({
        expectedAmountMinor: recurringSeries.expectedAmountMinor,
        nextDueDate: recurringSeries.nextDueDate,
        accountId: recurringSeries.accountId,
      })
      .from(recurringSeries)
      .where(
        and(
          eq(recurringSeries.userId, userId),
          eq(recurringSeries.isActive, true),
          gte(recurringSeries.nextDueDate, monthStart(month)),
          lte(recurringSeries.nextDueDate, monthEnd(month)),
          accountId ? eq(recurringSeries.accountId, accountId) : undefined,
        ),
      ),
  ]);

  const ledgerCategories: LedgerCategory[] = categoryRows;
  const ledgerTransactions: LedgerTransaction[] = transactionRows;
  const selectedMonthTransactions = ledgerTransactions.filter((transaction) =>
    dateInMonth(transaction, month),
  );
  const cashFlow = computeNetCashFlow(
    selectedMonthTransactions,
    ledgerCategories,
  );
  const breakdown = computeCategoryBreakdown(
    ledgerTransactions,
    ledgerCategories,
    month === currentMonth ? new Date() : monthEnd(month),
  );
  const spendTotal = breakdown.reduce(
    (total, category) => total + category.spentMinor,
    0n,
  );
  const liquidBalance = filteredAccounts
    .filter((account) => ["checking", "savings", "cash"].includes(account.type))
    .reduce((total, account) => total + account.currentBalanceMinor, 0n);
  const essentialBudgetRemaining = breakdown.reduce((total, item) => {
    const category = categoryRows.find((candidate) => candidate.id === item.categoryId);
    if (!category?.isEssential || item.budgetMonthlyMinor === null) return total;
    const remaining = item.budgetMonthlyMinor - item.spentMinor;
    return total + (remaining > 0n ? remaining : 0n);
  }, 0n);
  const upcomingRecurring = recurringRows.reduce(
    (total, recurring) =>
      total +
      (recurring.expectedAmountMinor < 0n
        ? -recurring.expectedAmountMinor
        : recurring.expectedAmountMinor),
    0n,
  );
  const safeToSpend = computeSafeToSpend({
    liquidBalanceMinor: liquidBalance,
    upcomingRecurringMinor: upcomingRecurring,
    remainingEssentialBudgetsMinor: essentialBudgetRemaining,
  });
  const monthDays = new Date(
    Date.UTC(
      Number(month.slice(0, 4)),
      Number(month.slice(5, 7)),
      0,
    ),
  ).getUTCDate();
  const elapsedDays =
    month === currentMonth ? new Date().getUTCDate() : monthDays;
  const spendPace =
    elapsedDays > 0 ? (spendTotal * BigInt(monthDays)) / BigInt(elapsedDays) : 0n;

  const pacing: PacingChartPoint[] = computeCumulativePacing(
    ledgerTransactions,
    ledgerCategories,
    month === currentMonth ? new Date() : monthEnd(month),
  ).map((point) => ({
    day: point.day,
    current: Number(point.currentMonthMinor) / 100,
    previous: Number(point.previousMonthMinor) / 100,
    baseline: Number(point.threeMonthBaselineMinor) / 100,
  }));
  const cashFlowChart: CashFlowChartPoint[] = Array.from(
    { length: 6 },
    (_, index) => shiftMonth(month, index - 5),
  ).map((chartMonth) => {
    const monthResult = computeNetCashFlow(
      ledgerTransactions.filter((transaction) =>
        dateInMonth(transaction, chartMonth),
      ),
      ledgerCategories,
    );
    return {
      month: monthLabel(chartMonth),
      income: Number(monthResult.incomeMinor) / 100,
      spending: -Number(monthResult.expenseMinor) / 100,
    };
  });

  const pendingReviewRows = transactionRows.filter(
    (transaction) =>
      !transaction.isReviewed &&
      transaction.status !== "removed" &&
      (transaction.postedDate ?? transaction.authorizedDate)?.slice(0, 7) ===
        month,
  );
  const reviewTransactions = pendingReviewRows
    .slice(0, 5)
    .map((transaction) => ({
      id: transaction.id,
      merchant:
        transaction.cleanMerchantName ??
        transaction.rawMerchantName ??
        "Unknown merchant",
      date: transaction.postedDate ?? transaction.authorizedDate ?? "",
      amountMinor: transaction.amountMinor.toString(),
      categoryId: transaction.categoryId,
    }));

  const recentTransactions = transactionRows.slice(0, 6);
  const expenses = breakdown.filter((category) => category.spentMinor !== 0n);
  const plaidConfigured = Boolean(
    process.env.PLAID_CLIENT_ID?.trim() && process.env.PLAID_SECRET?.trim(),
  );
  const shellConnections = connectionRows.map((connection) => ({
    id: connection.id,
    provider: connection.provider,
  }));

  return (
    <AppShell
      connections={shellConnections}
      defaultCurrency={defaultCurrency}
      plaidConfigured={plaidConfigured}
      userEmail={session.user.email}
    >
      {accountRows.length === 0 || transactionCount[0]?.value === 0 ? (
        <div className="mx-auto flex min-h-screen max-w-3xl items-center px-6 py-12">
          <section className="w-full rounded-lg border border-hairline bg-surface p-8">
            <p className="text-xs font-medium uppercase tracking-wide text-muted">
              Ledger setup
            </p>
            <h1 className="mt-3 text-2xl font-semibold tracking-[-0.02em]">
              Start with your financial data
            </h1>
            <p className="mt-2 max-w-xl text-sm leading-6 text-secondary">
              Connect a bank, import a statement, or load private demo data for
              this account. No shared sample ledger is used.
            </p>
            <div className="mt-6 flex flex-wrap items-start gap-3">
              <DemoDataButton />
              <EmptyStateActions plaidConfigured={plaidConfigured} />
            </div>
          </section>
        </div>
      ) : (
        <>
          <div className="mx-auto max-w-[1280px] space-y-5 px-5 py-6 lg:px-8">
            <div>
              <h1 className="text-2xl font-semibold tracking-[-0.02em]">
                Overview
              </h1>
              <p className="mt-1 text-sm text-secondary">
                A current view of your accounts and activity.
              </p>
            </div>
            <OverviewToolbar
              accountId={accountId}
              accounts={accountRows.map(({ id, name }) => ({ id, name }))}
              month={month}
              reviewCount={pendingReviewRows.length}
            />
            <section
              aria-label="Monthly financial summary"
              className="grid grid-cols-2 divide-x divide-y divide-hairline overflow-hidden rounded-lg border border-hairline bg-surface md:grid-cols-4 md:divide-y-0"
            >
              <Metric
                label="Net Cash Flow"
                value={cashFlow.netMinor}
                currency={displayCurrency}
              />
              <Metric
                label="Liquid Balance"
                value={liquidBalance}
                currency={displayCurrency}
              />
              <Metric
                label="Safe to Spend"
                value={safeToSpend}
                currency={displayCurrency}
              />
              <Metric
                label="Monthly Spend Pace"
                value={spendPace}
                currency={displayCurrency}
              />
            </section>
            <div className="grid gap-5 lg:grid-cols-12">
              <div className="lg:col-span-7">
                <OverviewCharts
                  cashFlow={cashFlowChart}
                  displayCurrency={displayCurrency}
                  pacing={pacing}
                />
              </div>
              <section className="rounded-lg border border-hairline bg-surface lg:col-span-5">
                <div className="flex h-12 items-center justify-between border-b border-hairline px-4">
                  <h2 className="text-sm font-semibold tracking-[-0.02em]">
                    Category Breakdown
                  </h2>
                  <span className="text-xs text-muted">This month</span>
                </div>
                {expenses.length === 0 ? (
                  <p className="px-4 py-6 text-sm text-muted">
                    No categorized spending for this month.
                  </p>
                ) : (
                  <ul className="space-y-5 px-4 py-5">
                    {expenses.slice(0, 7).map((category) => {
                      const budget = category.budgetMonthlyMinor;
                      const scale =
                        budget !== null && budget > category.spentMinor
                          ? budget
                          : category.spentMinor;
                      const spentWidth =
                        scale > 0n
                          ? Math.min(
                              100,
                              (Number(category.spentMinor) * 100) /
                                Number(scale),
                            )
                          : 0;
                      const budgetPosition =
                        budget !== null && scale > 0n
                          ? Math.min(
                              100,
                              (Number(budget) * 100) / Number(scale),
                            )
                          : null;
                      const categoryQuery = new URLSearchParams({
                        month,
                        category: category.categoryId,
                      });
                      return (
                        <li key={category.categoryId}>
                          <a
                            className="group block"
                            href={`/transactions?${categoryQuery.toString()}`}
                          >
                            <span className="flex items-center justify-between gap-4 text-sm">
                              <span className="font-medium text-primary group-hover:underline">
                                {category.name}
                              </span>
                              <Money
                                amountMinor={category.spentMinor}
                                currency={displayCurrency}
                                className="text-secondary"
                              />
                            </span>
                            <span className="relative mt-2 block h-1.5 rounded-full bg-subtle">
                              <span
                                className={`absolute inset-y-0 left-0 rounded-full ${
                                  category.overBudget ? "bg-warning" : "bg-accent"
                                }`}
                                style={{ width: `${spentWidth}%` }}
                              />
                              {budgetPosition !== null ? (
                                <span
                                  aria-label="Monthly budget"
                                  className="absolute -top-1 z-10 h-3 w-px bg-white"
                                  style={{ left: `${budgetPosition}%` }}
                                />
                              ) : null}
                            </span>
                            {budget !== null ? (
                              <span className="mt-1 block text-right text-[11px] text-muted">
                                Budget{" "}
                                <Money
                                  amountMinor={budget}
                                  currency={displayCurrency}
                                  className="text-muted"
                                />
                              </span>
                            ) : null}
                          </a>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            </div>
            <div className="grid gap-5 lg:grid-cols-2">
              <ReviewQueue
                categories={categoryRows
                  .filter((category) => category.kind === "expense")
                  .map(({ id, name }) => ({ id, name }))}
                currency={displayCurrency}
                transactions={reviewTransactions}
              />
              <section className="rounded-lg border border-hairline bg-surface">
                <div className="flex h-12 items-center justify-between border-b border-hairline px-4">
                  <h2 className="text-sm font-semibold tracking-[-0.02em]">
                    Recent Activity
                  </h2>
                  <a
                    className="text-xs text-secondary hover:text-primary"
                    href={`/transactions?month=${encodeURIComponent(month)}`}
                  >
                    View transactions
                  </a>
                </div>
                {recentTransactions.length === 0 ? (
                  <p className="px-4 py-5 text-sm text-muted">
                    No recent activity in this period.
                  </p>
                ) : (
                  <ul className="divide-y divide-hairline">
                    {recentTransactions.map((transaction) => {
                      const merchant =
                        transaction.cleanMerchantName ??
                        transaction.rawMerchantName ??
                        "Unknown merchant";
                      return (
                        <li
                          className="flex h-11 items-center gap-3 px-4"
                          key={transaction.id}
                        >
                          <MerchantMonogram
                            className="size-7 text-[10px]"
                            name={merchant}
                          />
                          <span className="min-w-0 flex-1 truncate text-sm text-primary">
                            {merchant}
                          </span>
                          <span className="mr-2 text-xs text-muted tabular-nums lining-nums">
                            {transaction.postedDate ??
                              transaction.authorizedDate ??
                              ""}
                          </span>
                          <Money
                            amountMinor={transaction.amountMinor}
                            currency={displayCurrency}
                            className="text-sm text-primary"
                          />
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            </div>
          </div>
        </>
      )}
    </AppShell>
  );
}

function Metric({
  label,
  value,
  currency,
}: {
  label: string;
  value: bigint;
  currency: string;
}) {
  return (
    <div className="min-w-0 px-4 py-4">
      <p className="text-xs text-secondary">{label}</p>
      <Money
        amountMinor={value}
        currency={currency}
        className="mt-2 block truncate text-lg font-semibold tracking-[-0.02em] text-primary"
      />
    </div>
  );
}

