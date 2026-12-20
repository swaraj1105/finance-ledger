import { count, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AccountsView, type AccountRow, type ConnectionRow } from "@/components/accounts/AccountsView";
import { DemoDataButton } from "@/components/overview/DemoDataButton";
import { EmptyStateActions } from "@/components/overview/EmptyStateActions";
import { AppShell } from "@/components/shell/AppShell";
import { db } from "@/db";
import { bankConnections, categories, financialAccounts, institutions, transactions } from "@/db/schema";
import { getSession } from "@/lib/session";
import { getDefaultCurrencyForUser } from "@/lib/finance/preferences";

function LoadingAccounts() {
  return (
    <div className="mx-auto max-w-[1280px] space-y-5 px-5 py-6 lg:px-8" aria-label="Loading accounts">
      <div className="h-14 animate-pulse rounded-lg border border-hairline bg-surface" />
      <div className="h-48 animate-pulse rounded-lg border border-hairline bg-surface" />
      <div className="h-72 animate-pulse rounded-lg border border-hairline bg-surface" />
    </div>
  );
}

export default function AccountsPage() {
  return (
    <Suspense fallback={<LoadingAccounts />}>
      <AccountsContent />
    </Suspense>
  );
}

async function AccountsContent() {
  const session = await getSession();
  if (!session) redirect("/login");

  const userId = session.user.id;
  const [accounts, connections, institutionRows, categoryRows, transactionCount, defaultCurrency] = await Promise.all([
    db
      .select({
        id: financialAccounts.id,
        name: financialAccounts.name,
        type: financialAccounts.type,
        currentBalanceMinor: financialAccounts.currentBalanceMinor,
        availableBalanceMinor: financialAccounts.availableBalanceMinor,
        currency: financialAccounts.currency,
        isHidden: financialAccounts.isHidden,
      })
      .from(financialAccounts)
      .where(eq(financialAccounts.userId, userId)),
    db
      .select({
        id: bankConnections.id,
        provider: bankConnections.provider,
        status: bankConnections.status,
        lastSyncedAt: bankConnections.lastSyncedAt,
        institutionId: bankConnections.institutionId,
      })
      .from(bankConnections)
      .where(eq(bankConnections.userId, userId)),
    db
      .select({ id: institutions.id, name: institutions.name })
      .from(institutions)
      .where(eq(institutions.userId, userId)),
    db
      .select({ id: categories.id, name: categories.name })
      .from(categories)
      .where(eq(categories.userId, userId)),
    db
      .select({ value: count() })
      .from(transactions)
      .where(eq(transactions.userId, userId)),
    getDefaultCurrencyForUser(userId),
  ]);
  const institutionNames = new Map(institutionRows.map((institution) => [institution.id, institution.name]));
  const connectionRows: ConnectionRow[] = connections.map((connection) => ({
    id: connection.id,
    provider: connection.provider,
    status: connection.status,
    lastSyncedAt: connection.lastSyncedAt?.toISOString() ?? null,
    institutionName: connection.institutionId
      ? institutionNames.get(connection.institutionId) ?? "Bank connection"
      : connection.provider === "csv"
        ? "CSV imports"
        : connection.provider === "demo"
          ? "Demo data"
          : "Bank connection",
  }));
  const accountRows: AccountRow[] = accounts.map((account) => ({
    ...account,
    currentBalanceMinor: account.currentBalanceMinor.toString(),
    availableBalanceMinor: account.availableBalanceMinor.toString(),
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
      <div className="mx-auto max-w-[1280px] space-y-5 px-5 py-6 lg:px-8">
        {accounts.length === 0 || transactionCount[0]?.value === 0 ? (
          <section className="rounded-lg border border-hairline bg-surface p-6">
            <p className="text-xs font-medium uppercase tracking-wide text-muted">Accounts</p>
            <h1 className="mt-3 text-2xl font-semibold tracking-[-0.02em]">Start with your financial data</h1>
            <p className="mt-2 text-sm leading-6 text-secondary">Import a statement, connect a bank, or load private demo data for this account.</p>
            <div className="mt-5 flex flex-wrap gap-3">
              <DemoDataButton />
              <EmptyStateActions plaidConfigured={plaidConfigured} />
            </div>
          </section>
        ) : null}
        <AccountsView
          accounts={accountRows}
          categories={categoryRows}
          connections={connectionRows}
          plaidConfigured={plaidConfigured}
        />
      </div>
    </AppShell>
  );
}
