import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { categories, transactions } from "@/db/schema";
import { parseJson, withSession } from "@/lib/api";

const requestSchema = z
  .object({
    categoryId: z.string().min(1).max(256).nullable().optional(),
    cleanMerchantName: z.string().max(512).nullable().optional(),
    isReviewed: z.boolean().optional(),
    isExcludedFromCashflow: z.boolean().optional(),
    refundOfTransactionId: z.string().min(1).max(256).nullable().optional(),
    notes: z.string().max(5000).nullable().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one transaction field is required",
  });

export const PATCH = withSession(async (request, session, context) => {
  const parsed = await parseJson(request, requestSchema);
  if (!parsed.success) return parsed.response;
  const parsedId = z.string().min(1).max(256).safeParse((await context.params).id);
  if (!parsedId.success) {
    return Response.json({ error: "Invalid transaction ID" }, { status: 400 });
  }
  const id = parsedId.data;

  const userId = session.user.id;
  const [current] = await db
    .select({ id: transactions.id })
    .from(transactions)
    .where(and(eq(transactions.id, id), eq(transactions.userId, userId)))
    .limit(1);
  if (!current) return Response.json({ error: "Transaction not found" }, { status: 404 });

  if (parsed.data.categoryId) {
    const [category] = await db
      .select({ id: categories.id })
      .from(categories)
      .where(
        and(
          eq(categories.id, parsed.data.categoryId),
          eq(categories.userId, userId),
        ),
      )
      .limit(1);
    if (!category) return Response.json({ error: "Category not found" }, { status: 400 });
  }
  if (parsed.data.refundOfTransactionId) {
    const [refundTarget] = await db
      .select({ id: transactions.id })
      .from(transactions)
      .where(
        and(
          eq(transactions.id, parsed.data.refundOfTransactionId),
          eq(transactions.userId, userId),
        ),
      )
      .limit(1);
    if (!refundTarget) {
      return Response.json({ error: "Refund target not found" }, { status: 400 });
    }
  }

  await db
    .update(transactions)
    .set(parsed.data)
    .where(and(eq(transactions.id, id), eq(transactions.userId, userId)));
  return Response.json({ updated: true });
});
