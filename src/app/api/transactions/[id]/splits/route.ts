import { and, eq, inArray } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { z } from "zod";
import { db } from "@/db";
import { categories, transactionSplits, transactions } from "@/db/schema";
import { parseJson, withSession } from "@/lib/api";

const splitSchema = z
  .object({
    categoryId: z.string().min(1).max(256).nullable(),
    amountMinor: z.string().regex(/^-?\d+$/),
    notes: z.string().max(2000).nullable().optional(),
  })
  .strict();

const requestSchema = z.object({ splits: z.array(splitSchema).max(100) }).strict();

export const PUT = withSession(async (request, session, context) => {
  const parsed = await parseJson(request, requestSchema);
  if (!parsed.success) return parsed.response;
  const parsedId = z.string().min(1).max(256).safeParse((await context.params).id);
  if (!parsedId.success) {
    return Response.json({ error: "Invalid transaction ID" }, { status: 400 });
  }
  const id = parsedId.data;

  const userId = session.user.id;
  const [parent] = await db
    .select({ id: transactions.id, amountMinor: transactions.amountMinor })
    .from(transactions)
    .where(and(eq(transactions.id, id), eq(transactions.userId, userId)))
    .limit(1);
  if (!parent) return Response.json({ error: "Transaction not found" }, { status: 404 });

  const total = parsed.data.splits.reduce(
    (sum, split) => sum + BigInt(split.amountMinor),
    0n,
  );
  if (total !== parent.amountMinor) {
    return Response.json(
      { error: "Split amounts must sum exactly to the parent transaction amount" },
      { status: 400 },
    );
  }

  const categoryIds = [
    ...new Set(
      parsed.data.splits.flatMap((split) =>
        split.categoryId === null ? [] : [split.categoryId],
      ),
    ),
  ];
  if (categoryIds.length > 0) {
    const ownedCategories = await db
      .select({ id: categories.id })
      .from(categories)
      .where(and(eq(categories.userId, userId), inArray(categories.id, categoryIds)));
    if (ownedCategories.length !== categoryIds.length) {
      return Response.json({ error: "One or more categories were not found" }, { status: 400 });
    }
  }

  const statements: BatchItem<"pg">[] = [
    db
      .delete(transactionSplits)
      .where(
        and(
          eq(transactionSplits.transactionId, id),
          eq(transactionSplits.userId, userId),
        ),
      ),
  ];
  if (parsed.data.splits.length > 0) {
    statements.push(
      db.insert(transactionSplits).values(
        parsed.data.splits.map((split) => ({
          id: crypto.randomUUID(),
          userId,
          transactionId: id,
          categoryId: split.categoryId,
          amountMinor: BigInt(split.amountMinor),
          notes: split.notes ?? null,
        })),
      ),
    );
  }
  await db.batch(statements as [BatchItem<"pg">, ...BatchItem<"pg">[]]);
  return Response.json({ replacedCount: parsed.data.splits.length });
});
