import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  categories,
  financialAccounts,
  transactions,
} from "@/db/schema";
import { withSession } from "@/lib/api";
import { formatMinorDecimal } from "@/lib/finance/money";
import { serializeCsvRow } from "@/lib/finance/csv-export";

const headers = [
  "date",
  "postedDate",
  "account",
  "currency",
  "rawMerchantName",
  "cleanMerchantName",
  "amount",
  "category",
  "status",
  "isReviewed",
  "isExcludedFromCashflow",
  "transferPairId",
  "refundOfTransactionId",
  "notes",
] as const;
const textFieldIndexes = new Set([0, 1, 2, 3, 4, 5, 7, 8, 11, 12, 13]);

export const GET = withSession(async (_request, session) => {
  const rows = await db
    .select({
      date: transactions.authorizedDate,
      postedDate: transactions.postedDate,
      account: financialAccounts.name,
      currency: transactions.currency,
      rawMerchantName: transactions.rawMerchantName,
      cleanMerchantName: transactions.cleanMerchantName,
      amountMinor: transactions.amountMinor,
      category: categories.name,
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
        eq(financialAccounts.userId, session.user.id),
      ),
    )
    .leftJoin(
      categories,
      and(
        eq(categories.id, transactions.categoryId),
        eq(categories.userId, session.user.id),
      ),
    )
    .where(eq(transactions.userId, session.user.id))
    .orderBy(asc(transactions.postedDate), asc(transactions.id));

  const csv = [
    serializeCsvRow(headers, textFieldIndexes),
    ...rows.map((row) =>
      serializeCsvRow(
        [
          row.date ?? "",
          row.postedDate ?? "",
          row.account ?? "",
          row.currency,
          row.rawMerchantName ?? "",
          row.cleanMerchantName ?? "",
          formatMinorDecimal(row.amountMinor),
          row.category ?? "",
          row.status,
          String(row.isReviewed),
          String(row.isExcludedFromCashflow),
          row.transferPairId ?? "",
          row.refundOfTransactionId ?? "",
          row.notes ?? "",
        ],
        textFieldIndexes,
      ),
    ),
  ].join("\r\n");
  const date = new Date().toISOString().slice(0, 10);
  return new Response(`${csv}\r\n`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="finance-ledger-export-${date}.csv"`,
      "Cache-Control": "no-store",
    },
  });
});
