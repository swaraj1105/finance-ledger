import { and, eq } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { PlaidClient, PlaidEnvironment } from "plaid";
import { db } from "@/db";
import {
  bankConnections,
  financialAccounts,
  syncLogs,
  transactions,
} from "@/db/schema";
import { decryptAccessToken } from "@/lib/crypto";
import { parseDecimalToMinor } from "@/lib/finance/money";
import type {
  BankSyncProvider,
  BankSyncResult,
  ProviderRemovedTransaction,
  ProviderTransaction,
} from "./types";

export class PlaidConfigurationError extends Error {
  constructor() {
    super("Plaid is not configured. Set PLAID_CLIENT_ID and PLAID_SECRET.");
    this.name = "PlaidConfigurationError";
  }
}

export function getPlaidClient(): PlaidClient {
  const clientId = process.env.PLAID_CLIENT_ID?.trim();
  const secret = process.env.PLAID_SECRET?.trim();
  if (!clientId || !secret) throw new PlaidConfigurationError();
  return new PlaidClient({
    clientId,
    secret,
    environment:
      process.env.PLAID_ENV?.trim().toLowerCase() === "production"
        ? PlaidEnvironment.Production
        : PlaidEnvironment.Sandbox,
  });
}

export function mapPlaidTransaction(
  transaction: {
    transaction_id: string;
    account_id: string;
    pending_transaction_id: string | null;
    amount: number;
    iso_currency_code: string | null;
    unofficial_currency_code: string | null;
    authorized_date: string | null;
    date: string;
    name: string;
    merchant_name?: string | null;
    pending: boolean;
  },
): ProviderTransaction {
  const amountMinor = parseDecimalToMinor(String(-transaction.amount));
  return {
    externalId: transaction.transaction_id,
    accountExternalId: transaction.account_id,
    pendingTransactionId: transaction.pending_transaction_id,
    amountMinor,
    currency:
      transaction.iso_currency_code ??
      transaction.unofficial_currency_code ??
      "USD",
    authorizedDate: transaction.authorized_date,
    postedDate: transaction.pending ? null : transaction.date,
    merchantName: transaction.merchant_name ?? transaction.name,
    status: transaction.pending ? "pending" : "posted",
  };
}

export function mapRemovedPlaidTransaction(
  externalId: string,
): ProviderRemovedTransaction {
  return { externalId, status: "removed" };
}

export function findPendingTransaction(
  knownTransactions: ReadonlyMap<
    string,
    { id: string; status: "pending" | "posted" | "removed" }
  >,
  pendingTransactionId: string | null,
): { id: string; status: "pending" | "posted" | "removed" } | undefined {
  if (!pendingTransactionId) return undefined;
  const pending = knownTransactions.get(pendingTransactionId);
  return pending?.status === "pending" ? pending : undefined;
}

function accountType(
  type: string,
  subtype: string | null,
): "checking" | "savings" | "credit" | "cash" {
  if (type === "depository" && subtype === "savings") return "savings";
  if (type === "depository") return "checking";
  if (type === "credit") return "credit";
  return "cash";
}

function plaidAccountId(connectionId: string, accountId: string): string {
  return `plaid:${connectionId}:${accountId}`;
}

export const plaidBankSyncProvider: BankSyncProvider = {
  async sync(connectionId, userId): Promise<BankSyncResult> {
    const [connection] = await db
      .select()
      .from(bankConnections)
      .where(
        and(
          eq(bankConnections.id, connectionId),
          eq(bankConnections.userId, userId),
          eq(bankConnections.provider, "plaid"),
        ),
      )
      .limit(1);
    if (!connection?.accessToken) {
      throw new Error("Plaid connection was not found or has no access token");
    }

    const plaid = getPlaidClient();
    const accessToken = decryptAccessToken(connection.accessToken);
    const logId = crypto.randomUUID();
    await db.insert(syncLogs).values({
      id: logId,
      userId,
      connectionId,
      status: "running",
    });

    try {
      const [accountResponse, currentTransactions] = await Promise.all([
        plaid.accounts.get({ access_token: accessToken }),
        db
          .select()
          .from(transactions)
          .where(
            and(
              eq(transactions.userId, userId),
              eq(transactions.connectionId, connectionId),
            ),
          ),
      ]);
      const accountIdMap = new Map<string, string>();
      const accountStatements = accountResponse.accounts.map((account) => {
        const id = plaidAccountId(connectionId, account.account_id);
        accountIdMap.set(account.account_id, id);
        return db
          .insert(financialAccounts)
          .values({
            id,
            userId,
            connectionId,
            name: account.name,
            type: accountType(account.type, account.subtype),
            currentBalanceMinor: parseDecimalToMinor(
              String(account.balances.current ?? 0),
            ),
            availableBalanceMinor: parseDecimalToMinor(
              String(account.balances.available ?? 0),
            ),
            currency:
              account.balances.iso_currency_code ??
              account.balances.unofficial_currency_code ??
              "USD",
          })
          .onConflictDoUpdate({
            target: financialAccounts.id,
            set: {
              name: account.name,
              connectionId,
              currentBalanceMinor: parseDecimalToMinor(
                String(account.balances.current ?? 0),
              ),
              availableBalanceMinor: parseDecimalToMinor(
                String(account.balances.available ?? 0),
              ),
              updatedAt: new Date(),
            },
            setWhere: eq(financialAccounts.userId, userId),
          });
      });

      let cursor = connection.syncCursor;
      let nextCursor = cursor;
      let hasMore = true;
      let addedCount = 0;
      let modifiedCount = 0;
      let removedCount = 0;
      const knownTransactions = new Map(
        currentTransactions
          .filter((transaction) => transaction.externalId !== null)
          .map((transaction) => [
            transaction.externalId!,
            { id: transaction.id, status: transaction.status },
          ]),
      );
      const incomingStatements: BatchItem<"pg">[] = [];

      while (hasMore) {
        const page = await plaid.transactions.sync({
          access_token: accessToken,
          ...(cursor ? { cursor } : {}),
        });
        for (const item of page.added) {
          const mapped = mapPlaidTransaction(item);
          const pending = findPendingTransaction(
            knownTransactions,
            mapped.pendingTransactionId,
          );
          const accountId = accountIdMap.get(mapped.accountExternalId);
          if (!accountId) {
            throw new Error(`Plaid account ${mapped.accountExternalId} was not returned`);
          }
          const values = {
            userId,
            connectionId,
            accountId,
            externalId: mapped.externalId,
            pendingTransactionId: mapped.pendingTransactionId,
            amountMinor: mapped.amountMinor,
            currency: mapped.currency,
            authorizedDate: mapped.authorizedDate,
            postedDate: mapped.postedDate,
            rawMerchantName: mapped.merchantName,
            cleanMerchantName: mapped.merchantName,
            status: mapped.status,
          } satisfies typeof transactions.$inferInsert;
          const transactionId = pending?.id ?? crypto.randomUUID();
          if (pending && pending.status === "pending") {
            incomingStatements.push(
              db
                .update(transactions)
                .set(values)
                .where(
                  and(
                    eq(transactions.id, pending.id),
                    eq(transactions.userId, userId),
                    eq(transactions.connectionId, connectionId),
                  ),
                ),
            );
            knownTransactions.delete(mapped.pendingTransactionId!);
            modifiedCount += 1;
          } else {
            incomingStatements.push(
              db
                .insert(transactions)
                .values({ id: transactionId, ...values })
                .onConflictDoUpdate({
                  target: [transactions.connectionId, transactions.externalId],
                  set: values,
                  setWhere: eq(transactions.userId, userId),
                }),
            );
            addedCount += 1;
          }
          knownTransactions.set(mapped.externalId, {
            id: transactionId,
            status: mapped.status,
          });
        }
        for (const item of page.modified) {
          const mapped = mapPlaidTransaction(item);
          const existing = knownTransactions.get(mapped.externalId);
          const accountId = accountIdMap.get(mapped.accountExternalId);
          if (!accountId) {
            throw new Error(`Plaid account ${mapped.accountExternalId} was not returned`);
          }
          if (existing) {
            incomingStatements.push(
              db
                .update(transactions)
                .set({
                  accountId,
                  pendingTransactionId: mapped.pendingTransactionId,
                  amountMinor: mapped.amountMinor,
                  currency: mapped.currency,
                  authorizedDate: mapped.authorizedDate,
                  postedDate: mapped.postedDate,
                  rawMerchantName: mapped.merchantName,
                  cleanMerchantName: mapped.merchantName,
                  status: mapped.status,
                })
                .where(
                  and(
                    eq(transactions.id, existing.id),
                    eq(transactions.userId, userId),
                    eq(transactions.connectionId, connectionId),
                  ),
                ),
            );
            modifiedCount += 1;
          } else {
            incomingStatements.push(
              db.insert(transactions).values({
                id: crypto.randomUUID(),
                userId,
                connectionId,
                accountId,
                externalId: mapped.externalId,
                pendingTransactionId: mapped.pendingTransactionId,
                amountMinor: mapped.amountMinor,
                currency: mapped.currency,
                authorizedDate: mapped.authorizedDate,
                postedDate: mapped.postedDate,
                rawMerchantName: mapped.merchantName,
                cleanMerchantName: mapped.merchantName,
                status: mapped.status,
              }),
            );
            addedCount += 1;
          }
          knownTransactions.set(mapped.externalId, {
            id: existing?.id ?? crypto.randomUUID(),
            status: mapped.status,
          });
        }
        for (const item of page.removed) {
          const removed = mapRemovedPlaidTransaction(item.transaction_id);
          const existing = knownTransactions.get(removed.externalId);
          if (existing) {
            incomingStatements.push(
              db
                .update(transactions)
                .set({ status: removed.status })
                .where(
                  and(
                    eq(transactions.id, existing.id),
                    eq(transactions.userId, userId),
                    eq(transactions.connectionId, connectionId),
                  ),
                ),
            );
            knownTransactions.delete(removed.externalId);
            removedCount += 1;
          }
        }
        cursor = page.next_cursor;
        nextCursor = page.next_cursor;
        hasMore = page.has_more;
      }

      const batch: BatchItem<"pg">[] = [
        ...accountStatements,
        ...incomingStatements,
        db
          .update(bankConnections)
          .set({ syncCursor: nextCursor, lastSyncedAt: new Date() })
          .where(
            and(
              eq(bankConnections.id, connectionId),
              eq(bankConnections.userId, userId),
            ),
          ),
        db
          .update(syncLogs)
          .set({
            finishedAt: new Date(),
            addedCount,
            modifiedCount,
            removedCount,
            status: "succeeded",
          })
          .where(and(eq(syncLogs.id, logId), eq(syncLogs.userId, userId))),
      ];
      await db.batch(batch as [BatchItem<"pg">, ...BatchItem<"pg">[]]);
      return { addedCount, modifiedCount, removedCount, nextCursor };
    } catch (error) {
      const message =
        error instanceof Error ? error.message.slice(0, 1000) : "Plaid sync failed";
      await db
        .update(syncLogs)
        .set({ finishedAt: new Date(), status: "failed", errorMessage: message })
        .where(and(eq(syncLogs.id, logId), eq(syncLogs.userId, userId)));
      throw error;
    }
  },
};
