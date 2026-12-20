import { count, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { DemoDataButton } from "@/components/overview/DemoDataButton";
import { EmptyStateActions } from "@/components/overview/EmptyStateActions";
import { RecurringView, type RecurringRow } from "@/components/recurring/RecurringView";
import { AppShell } from "@/components/shell/AppShell";
import { db } from "@/db";
import { bankConnections, categories, financialAccounts, recurringSeries, transactions } from "@/db/schema";
import { getSession } from "@/lib/session";
import { getDefaultCurrencyForUser } from "@/lib/finance/preferences";

function LoadingRecurring() {
  return (
    <div className="mx-auto max-w-[1280px] space-y-5 px-5 py-6 lg:px-8" aria-label="Loading recurring payments">
      <div className="h-14 animate-pulse rounded-lg border border-hairline bg-surface" />
      <div className="h-32 animate-pulse rounded-lg border border-hairline bg-surface" />
      <div className="h-80 animate-pulse rounded-lg border border-hairline bg-surface" />
    </div>
  );
}

export default function RecurringPage() {
  return (
    <Suspense fallback={<LoadingRecurring />}>
      <RecurringContent />
    </Suspense>
  );
}

async function RecurringContent() {
  const session = await getSession();
  if (!session) redirect("/login");

  const userId = session.user.id;
  const today = new Date();
  const todayString = today.toISOString().slice(0, 10);
  const limitDate = new Date(today.getTime() + 30 * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
  const [accounts, categoryRows, connections, series, transactionCount, defaultCurrency] = await Promise.all([
    db
      .select({
        id: financialAccounts.id,
        name: financialAccounts.name,
        currency: financialAccounts.currency,
      })
      .from(financialAccounts)
      .where(eq(financialAccounts.userId, userId)),
    db
      .select({ id: categories.id, name: categories.name })
      .from(categories)
      .where(eq(categories.userId, userId)),
    db
      .select({ id: bankConnections.id, provider: bankConnections.provider })
      .from(bankConnections)
      .where(eq(bankConnections.userId, userId)),
    db
      .select()
      .from(recurringSeries)
      .where(eq(recurringSeries.userId, userId))
      .orderBy(recurringSeries.nextDueDate),
    db
      .select({ value: count() })
      .from(transactions)
      .where(eq(transactions.userId, userId)),
    getDefaultCurrencyForUser(userId),
  ]);
  const accountNames = new Map(accounts.map((account) => [account.id, account.name]));
  const accountCurrencies = new Map(accounts.map((account) => [account.id, account.currency]));
  const categoryNames = new Map(categoryRows.map((category) => [category.id, category.name]));
  const rows: RecurringRow[] = series.map((item) => ({
    id: item.id,
    merchant: item.merchantKey
      .replace(/[-_]+/g, " ")
      .replace(/\b\w/g, (letter) => letter.toUpperCase()),
    cadence: item.cadence,
    expectedAmountMinor: item.expectedAmountMinor.toString(),
    previousAmountMinor: item.previousAmountMinor?.toString() ?? null,
    nextDueDate: item.nextDueDate,
    priceChangeFlag: item.priceChangeFlag,
    accountName: item.accountId ? accountNames.get(item.accountId) ?? "Account" : "—",
    currency: item.accountId ? accountCurrencies.get(item.accountId) ?? "INR" : "INR",
    categoryName: item.categoryId ? categoryNames.get(item.categoryId) ?? "Category" : "—",
    isActive: item.isActive,
  }));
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
      {accounts.length === 0 || transactionCount[0]?.value === 0 ? (
        <div className="mx-auto max-w-[1280px] px-5 py-8 lg:px-8">
          <section className="rounded-lg border border-hairline bg-surface p-8">
            <p className="text-xs font-medium uppercase tracking-wide text-muted">Recurring</p>
            <h1 className="mt-3 text-2xl font-semibold tracking-[-0.02em]">Start with your financial data</h1>
            <p className="mt-2 text-sm leading-6 text-secondary">Import a statement, connect a bank, or load private demo data for this account.</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <DemoDataButton />
              <EmptyStateActions plaidConfigured={plaidConfigured} />
            </div>
          </section>
        </div>
      ) : (
        <RecurringView limitDate={limitDate} rows={rows} today={todayString} />
      )}
    </AppShell>
  );
}
