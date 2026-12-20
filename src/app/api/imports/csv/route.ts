import { and, eq, inArray } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { z } from "zod";
import { db } from "@/db";
import {
  bankConnections,
  financialAccounts,
  transactions,
  userPreferences,
} from "@/db/schema";
import { parseJson, withSession } from "@/lib/api";
import {
  parseCsvHeaders,
  parseCsvTransactions,
  type CsvParseResult,
} from "@/lib/providers/csv-provider";

const mappingSchema = z
  .object({
    date: z.string().min(1).max(128),
    description: z.string().min(1).max(128),
    amount: z.string().min(1).max(128).optional(),
    debit: z.string().min(1).max(128).optional(),
    credit: z.string().min(1).max(128).optional(),
    dateFormat: z.enum(["DD/MM/YYYY", "DD-MM-YYYY", "YYYY-MM-DD"]).optional(),
    invertSign: z.boolean().optional(),
  })
  .strict()
  .refine(
    (value) => !value.amount || (!value.debit && !value.credit),
    "Use either a signed amount column or debit/credit columns.",
  );

const requestSchema = z
  .object({
    mode: z.enum(["preview", "commit"]),
    csv: z.string().min(1).max(5_000_000),
    mapping: mappingSchema.optional(),
    defaultAccountId: z.string().min(1).max(256).nullable().optional(),
  })
  .strict();

export const POST = withSession(async (request, session) => {
  const parsed = await parseJson(request, requestSchema);
  if (!parsed.success) return parsed.response;

  let result: CsvParseResult;
  try {
    result = parseCsvTransactions(
      parsed.data.csv,
      parsed.data.mapping,
    );
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    let headers: string[] | undefined;
    try {
      headers = parseCsvHeaders(parsed.data.csv);
    } catch {
      headers = undefined;
    }
    return Response.json(
      { error: error.message, ...(headers ? { headers } : {}) },
      { status: 400 },
    );
  }

  const userId = session.user.id;
  const selectedAccountId = parsed.data.defaultAccountId;
  const selectedAccount = selectedAccountId
    ? await db
        .select({
          id: financialAccounts.id,
          currency: financialAccounts.currency,
        })
        .from(financialAccounts)
        .where(
          and(
            eq(financialAccounts.id, selectedAccountId),
            eq(financialAccounts.userId, userId),
          ),
        )
        .limit(1)
    : [];
  if (selectedAccountId && selectedAccount.length === 0) {
    return Response.json({ error: "Default account not found" }, { status: 400 });
  }
  const [preference] = await db
    .select({ defaultCurrency: userPreferences.defaultCurrency })
    .from(userPreferences)
    .where(eq(userPreferences.userId, userId))
    .limit(1);
  const csvAccountId = `csv:${userId}:default-account`;
  const [existingCsvAccount] = selectedAccountId
    ? []
    : await db
        .select({ currency: financialAccounts.currency })
        .from(financialAccounts)
        .where(
          and(
            eq(financialAccounts.id, csvAccountId),
            eq(financialAccounts.userId, userId),
          ),
        )
        .limit(1);
  const defaultCurrency =
    selectedAccount[0]?.currency ??
    existingCsvAccount?.currency ??
    preference?.defaultCurrency ??
    "INR";
  const userConnections = await db
    .select({ id: bankConnections.id })
    .from(bankConnections)
    .where(
      and(
        eq(bankConnections.userId, userId),
        eq(bankConnections.provider, "csv"),
      ),
    );
  const existingRows =
    userConnections.length === 0
      ? []
      : await db
          .select({ externalId: transactions.externalId })
          .from(transactions)
          .where(
            and(
              eq(transactions.userId, userId),
              inArray(
                transactions.connectionId,
                userConnections.map((connection) => connection.id),
              ),
            ),
          );
  const existing = new Set(
    existingRows.flatMap((row) => row.externalId ?? []),
  );
  const existingDuplicates = result.transactions
    .filter((transaction) => existing.has(transaction.fingerprint))
    .map((transaction) => ({
      rowNumber: transaction.rowNumber,
      fingerprint: transaction.fingerprint,
    }));
  const toInsert = result.transactions.filter(
    (transaction) => !existing.has(transaction.fingerprint),
  );

  if (parsed.data.mode === "preview") {
    return Response.json({
      headers: result.headers,
      rows: result.transactions.map((transaction) => ({
        rowNumber: transaction.rowNumber,
        date: transaction.postedDate,
        description: transaction.merchantName,
        amountMinor: transaction.amountMinor.toString(),
        duplicate: existing.has(transaction.fingerprint),
      })),
      errors: result.errors,
      duplicates: [...result.duplicates, ...existingDuplicates],
      acceptedCount: toInsert.length,
    });
  }
  if (result.errors.length > 0) {
    return Response.json(
      { error: "CSV contains invalid rows", errors: result.errors },
      { status: 400 },
    );
  }

  const connectionId = `csv:${userId}`;
  const accountId = selectedAccount[0]?.id ?? csvAccountId;
  const statements: BatchItem<"pg">[] = [
    db
      .insert(bankConnections)
      .values({
        id: connectionId,
        userId,
        provider: "csv",
        status: "healthy",
      })
      .onConflictDoNothing(),
    db
      .insert(financialAccounts)
      .values({
        id: accountId,
        userId,
        connectionId,
        name: "CSV Imports",
        type: "checking",
        currentBalanceMinor: 0n,
        availableBalanceMinor: 0n,
        currency: defaultCurrency,
      })
      .onConflictDoNothing(),
  ];
  if (toInsert.length > 0) {
    statements.push(
      db
        .insert(transactions)
        .values(
          toInsert.map((transaction) => ({
            id: crypto.randomUUID(),
            userId,
            connectionId,
            accountId,
            externalId: transaction.fingerprint,
            amountMinor: transaction.amountMinor,
            currency: defaultCurrency,
            authorizedDate: transaction.authorizedDate,
            postedDate: transaction.postedDate,
            rawMerchantName: transaction.merchantName,
            cleanMerchantName: transaction.merchantName,
            status: "posted" as const,
          })),
        )
        .onConflictDoNothing(),
    );
  }
  await db.batch(statements as [BatchItem<"pg">, ...BatchItem<"pg">[]]);
  return Response.json(
    {
      importedCount: toInsert.length,
      skippedDuplicateCount: result.duplicates.length + existingDuplicates.length,
    },
    { status: 201 },
  );
});
