import { and, desc, eq, isNull, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { z } from "zod";
import { db } from "@/db";
import { merchantRules, transactions } from "@/db/schema";
import { parseJson, withSession } from "@/lib/api";

const requestSchema = z.object({}).strict();

function matchesRule(
  rule: typeof merchantRules.$inferSelect,
  merchant: string,
  amountMinor: bigint,
): boolean {
  if (
    rule.minAmountMinor !== null &&
    amountMinor < rule.minAmountMinor
  ) {
    return false;
  }
  if (
    rule.maxAmountMinor !== null &&
    amountMinor > rule.maxAmountMinor
  ) {
    return false;
  }
  const candidate = merchant.toLocaleLowerCase();
  const pattern = rule.matchPattern.toLocaleLowerCase();
  if (rule.matchType === "exact") return candidate === pattern;
  if (rule.matchType === "contains") return candidate.includes(pattern);
  return new RegExp(rule.matchPattern, "i").test(merchant);
}

export const POST = withSession(async (request, session) => {
  const parsed = await parseJson(request, requestSchema);
  if (!parsed.success) return parsed.response;
  const userId = session.user.id;
  const [rules, candidates] = await Promise.all([
    db
      .select()
      .from(merchantRules)
      .where(eq(merchantRules.userId, userId))
      .orderBy(desc(merchantRules.priority), merchantRules.createdAt),
    db
      .select()
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, userId),
          eq(transactions.isReviewed, false),
          isNull(transactions.categoryId),
          sql`${transactions.status} <> 'removed'`,
        ),
      ),
  ]);
  const statements: BatchItem<"pg">[] = [];
  let matchedCount = 0;
  for (const transaction of candidates) {
    const merchant =
      transaction.cleanMerchantName ?? transaction.rawMerchantName ?? "";
    const rule = rules.find((candidate) =>
      matchesRule(candidate, merchant, transaction.amountMinor),
    );
    if (!rule) continue;
    matchedCount += 1;
    statements.push(
      db
        .update(transactions)
        .set({
          ...(rule.assignCategoryId ? { categoryId: rule.assignCategoryId } : {}),
          ...(rule.assignMerchantName
            ? { cleanMerchantName: rule.assignMerchantName }
            : {}),
          isExcludedFromCashflow: rule.excludeFromCashflow,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(transactions.id, transaction.id),
            eq(transactions.userId, userId),
            eq(transactions.isReviewed, false),
            isNull(transactions.categoryId),
          ),
        ),
    );
  }
  if (statements.length > 0) {
    await db.batch(statements as [BatchItem<"pg">, ...BatchItem<"pg">[]]);
  }
  return Response.json({ matchedCount });
});
