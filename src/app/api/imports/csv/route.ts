import { and, eq, inArray } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { z } from "zod";
import { db } from "@/db";
import { bankConnections, financialAccounts, transactions } from "@/db/schema";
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
  })
  .strict();

const requestSchema = z
  .object({
    mode: z.enum(["preview", "commit"]),
    csv: z.string().min(1).max(5_000_000),
    mapping: mappingSchema.optional(),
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
  const accountId = `csv:${userId}:default-account`;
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
        currency: "USD",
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
            currency: transaction.currency,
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
