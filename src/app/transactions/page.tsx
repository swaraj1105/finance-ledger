import { and, count, desc, eq, gte, ilike, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AppShell } from "@/components/shell/AppShell";
import { EmptyStateActions } from "@/components/overview/EmptyStateActions";
import { DemoDataButton } from "@/components/overview/DemoDataButton";
import { TransactionsView, type TransactionRow } from "@/components/transactions/TransactionsView";
import { db } from "@/db";
import {
  bankConnections,
  categories,
  financialAccounts,
  transactionSplits,
  transactions,
} from "@/db/schema";
import { getSession } from "@/lib/session";
import { getDefaultCurrencyForUser } from "@/lib/finance/preferences";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

interface PageProps {
  searchParams: SearchParams;
}

interface Filters {
  search: string;
  month: string;
  account: string;
  category: string;
  status: "" | "pending" | "posted" | "removed";
  review: string;
  hideTransfers: boolean;
}

function firstString(value: string | string[] | undefined): string {
  return typeof value === "string" ? value : "";
}

function validMonth(value: string): string {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(value) ? value : "";
}

function followingMonth(month: string): string {
  const [year, value] = month.split("-").map(Number);
  const date = new Date(Date.UTC(year, value, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-01`;
}

function LoadingTransactions() {
  return (
    <div className="mx-auto max-w-[1280px] space-y-5 px-5 py-6 lg:px-8" aria-label="Loading transactions">
      <div className="h-14 animate-pulse rounded-lg border border-hairline bg-surface" />
      <div className="h-24 animate-pulse rounded-lg border border-hairline bg-surface" />
      <div className="h-96 animate-pulse rounded-lg border border-hairline bg-surface" />
    </div>
  );
}

export default function TransactionsPage({ searchParams }: PageProps) {
  return (
    <Suspense fallback={<LoadingTransactions />}>
      <TransactionsContent searchParams={searchParams} />
    </Suspense>
  );
}

async function TransactionsContent({ searchParams }: PageProps) {
  const session = await getSession();
  if (!session) redirect("/login");

  const userId = session.user.id;
  const params = await searchParams;
  const requestedMonth = validMonth(firstString(params.month));
  const requestedStatus = firstString(params.status);
  const filters: Filters = {
    search: firstString(params.search),
    month: requestedMonth,
    account: firstString(params.account),
    category: firstString(params.category),
    status:
      requestedStatus === "pending" ||
      requestedStatus === "posted" ||
      requestedStatus === "removed"
        ? requestedStatus
        : "",
    review: ["reviewed", "unreviewed"].includes(firstString(params.review))
      ? firstString(params.review)
      : "",
    hideTransfers: firstString(params.hideTransfers) === "true",
  };

  const [accounts, categoryRows, connections, totalRows, defaultCurrency] = await Promise.all([
    db
      .select({
        id: financialAccounts.id,
        name: financialAccounts.name,
        currency: financialAccounts.currency,
      })
      .from(financialAccounts)
      .where(eq(financialAccounts.userId, userId)),
    db
      .select({
        id: categories.id,
        name: categories.name,
        kind: categories.kind,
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
  if (!accounts.some((account) => account.id === filters.account)) filters.account = "";
  if (!categoryRows.some((category) => category.id === filters.category)) filters.category = "";

  const conditions = [
    eq(transactions.userId, userId),
    filters.month
      ? and(
          gte(
            sql<string>`coalesce(${transactions.postedDate}, ${transactions.authorizedDate})`,
            `${filters.month}-01`,
          ),
          lt(
            sql<string>`coalesce(${transactions.postedDate}, ${transactions.authorizedDate})`,
            followingMonth(filters.month),
          ),
        )
      : undefined,
    filters.account ? eq(transactions.accountId, filters.account) : undefined,
    filters.category ? eq(transactions.categoryId, filters.category) : undefined,
    filters.status ? eq(transactions.status, filters.status) : undefined,
    filters.review === "reviewed" ? eq(transactions.isReviewed, true) : undefined,
    filters.review === "unreviewed" ? eq(transactions.isReviewed, false) : undefined,
    filters.hideTransfers ? isNull(transactions.transferPairId) : undefined,
    filters.search.trim()
      ? or(
          ilike(transactions.cleanMerchantName, `%${filters.search.trim()}%`),
          ilike(transactions.rawMerchantName, `%${filters.search.trim()}%`),
          ilike(transactions.notes, `%${filters.search.trim()}%`),
        )
      : undefined,
  ];

  const transactionRows = await db
    .select({
      id: transactions.id,
      accountId: transactions.accountId,
      accountName: financialAccounts.name,
      amountMinor: transactions.amountMinor,
      currency: transactions.currency,
      authorizedDate: transactions.authorizedDate,
      postedDate: transactions.postedDate,
      rawMerchantName: transactions.rawMerchantName,
      cleanMerchantName: transactions.cleanMerchantName,
      categoryId: transactions.categoryId,
      status: transactions.status,
      isReviewed: transactions.isReviewed,
      isExcludedFromCashflow: transactions.isExcludedFromCashflow,
      transferPairId: transactions.transferPairId,
      refundOfTransactionId: transactions.refundOfTransactionId,
      notes: transactions.notes,
    })
    .from(transactions)
    .leftJoin(
      financialAccounts,
      and(
        eq(financialAccounts.id, transactions.accountId),
        eq(financialAccounts.userId, userId),
      ),
    )
    .where(and(...conditions))
    .orderBy(desc(sql<string>`coalesce(${transactions.postedDate}, ${transactions.authorizedDate})`))
    .limit(1000);

  const transferPartnerIds = transactionRows.flatMap((row) =>
    row.transferPairId ? [row.transferPairId] : [],
  );
  const [transferPartners, splitRows, refundCandidates] = await Promise.all([
    transferPartnerIds.length
      ? db
          .select({
            id: transactions.id,
            rawMerchantName: transactions.rawMerchantName,
            cleanMerchantName: transactions.cleanMerchantName,
          })
          .from(transactions)
          .where(
            and(
              eq(transactions.userId, userId),
              inArray(transactions.id, transferPartnerIds),
            ),
          )
      : Promise.resolve([]),
    transactionRows.length
      ? db
          .select({
            id: transactionSplits.id,
            transactionId: transactionSplits.transactionId,
            categoryId: transactionSplits.categoryId,
            amountMinor: transactionSplits.amountMinor,
            notes: transactionSplits.notes,
          })
          .from(transactionSplits)
          .where(
            and(
              eq(transactionSplits.userId, userId),
              inArray(
                transactionSplits.transactionId,
                transactionRows.map((row) => row.id),
              ),
            ),
          )
      : Promise.resolve([]),
    db
      .select({
        id: transactions.id,
        amountMinor: transactions.amountMinor,
        currency: transactions.currency,
        postedDate: transactions.postedDate,
        authorizedDate: transactions.authorizedDate,
        rawMerchantName: transactions.rawMerchantName,
        cleanMerchantName: transactions.cleanMerchantName,
      })
      .from(transactions)
      .where(eq(transactions.userId, userId))
      .orderBy(desc(sql<string>`coalesce(${transactions.postedDate}, ${transactions.authorizedDate})`))
      .limit(500),
  ]);
  const transferNames = new Map(
    transferPartners.map((partner) => [
      partner.id,
      partner.cleanMerchantName ?? partner.rawMerchantName ?? "Linked transfer",
    ]),
  );
  const splitsByTransaction = new Map<string, TransactionRow["splits"]>();
  for (const split of splitRows) {
    const values = splitsByTransaction.get(split.transactionId) ?? [];
    values.push({
      id: split.id,
      categoryId: split.categoryId,
      amountMinor: split.amountMinor.toString(),
      notes: split.notes,
    });
    splitsByTransaction.set(split.transactionId, values);
  }
  const rows: TransactionRow[] = transactionRows.map((row) => ({
    ...row,
    amountMinor: row.amountMinor.toString(),
    transferPartnerName: row.transferPairId
      ? transferNames.get(row.transferPairId) ?? "Linked transaction"
      : null,
    splits: splitsByTransaction.get(row.id) ?? [],
  }));
  const refundOptions = new Map(
    refundCandidates.map((candidate) => [
      candidate.id,
      {
        id: candidate.id,
        amountMinor: candidate.amountMinor.toString(),
        currency: candidate.currency,
        date: candidate.postedDate ?? candidate.authorizedDate ?? "",
        merchant: candidate.cleanMerchantName ?? candidate.rawMerchantName ?? "Unknown merchant",
      },
    ]),
  );
  for (const row of transactionRows) {
    if (!refundOptions.has(row.id)) {
      refundOptions.set(row.id, {
        id: row.id,
        amountMinor: row.amountMinor.toString(),
        currency: row.currency,
        date: row.postedDate ?? row.authorizedDate ?? "",
        merchant: row.cleanMerchantName ?? row.rawMerchantName ?? "Unknown merchant",
      });
    }
  }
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
      {accounts.length === 0 || totalRows[0]?.value === 0 ? (
        <div className="mx-auto max-w-[1280px] px-5 py-8 lg:px-8">
          <section className="rounded-lg border border-hairline bg-surface p-8">
            <p className="text-xs font-medium uppercase tracking-wide text-muted">Transactions</p>
            <h1 className="mt-3 text-2xl font-semibold tracking-[-0.02em]">Start with your financial data</h1>
            <p className="mt-2 text-sm leading-6 text-secondary">Import a statement, connect a bank, or load private demo data for this account.</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <DemoDataButton />
              <EmptyStateActions plaidConfigured={plaidConfigured} />
            </div>
          </section>
        </div>
      ) : (
        <TransactionsView
          accounts={accounts}
          categories={categoryRows}
          filters={filters}
          refundOptions={[...refundOptions.values()]}
          rows={rows}
        />
      )}
    </AppShell>
  );
}
