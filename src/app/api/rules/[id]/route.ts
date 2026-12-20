import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { categories, merchantRules } from "@/db/schema";
import { parseJson, withSession } from "@/lib/api";

const patchSchema = z
  .object({
    matchPattern: z.string().min(1).max(128).optional(),
    matchType: z.enum(["contains", "exact", "regex"]).optional(),
    minAmountMinor: z.string().regex(/^-?\d+$/).nullable().optional(),
    maxAmountMinor: z.string().regex(/^-?\d+$/).nullable().optional(),
    assignMerchantName: z.string().max(512).nullable().optional(),
    assignCategoryId: z.string().min(1).max(256).nullable().optional(),
    excludeFromCashflow: z.boolean().optional(),
    priority: z.number().int().min(-10000).max(10000).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one rule field is required",
  });

export const PATCH = withSession(async (request, session, context) => {
  const parsed = await parseJson(request, patchSchema);
  if (!parsed.success) return parsed.response;
  const parsedId = z.string().min(1).max(256).safeParse((await context.params).id);
  if (!parsedId.success) return Response.json({ error: "Invalid rule ID" }, { status: 400 });
  const id = parsedId.data;
  const userId = session.user.id;
  const [existing] = await db
    .select()
    .from(merchantRules)
    .where(and(eq(merchantRules.id, id), eq(merchantRules.userId, userId)))
    .limit(1);
  if (!existing) return Response.json({ error: "Rule not found" }, { status: 404 });

  const matchType = parsed.data.matchType ?? existing.matchType;
  const matchPattern = parsed.data.matchPattern ?? existing.matchPattern;
  if (matchType === "regex") {
    try {
      new RegExp(matchPattern, "i");
    } catch {
      return Response.json({ error: "Invalid regular expression" }, { status: 400 });
    }
  }
  const minAmount =
    parsed.data.minAmountMinor === undefined
      ? existing.minAmountMinor
      : parsed.data.minAmountMinor === null
        ? null
        : BigInt(parsed.data.minAmountMinor);
  const maxAmount =
    parsed.data.maxAmountMinor === undefined
      ? existing.maxAmountMinor
      : parsed.data.maxAmountMinor === null
        ? null
        : BigInt(parsed.data.maxAmountMinor);
  if (minAmount !== null && maxAmount !== null && minAmount > maxAmount) {
    return Response.json({ error: "Minimum amount exceeds maximum amount" }, { status: 400 });
  }
  if (parsed.data.assignCategoryId) {
    const [category] = await db
      .select({ id: categories.id })
      .from(categories)
      .where(
        and(
          eq(categories.id, parsed.data.assignCategoryId),
          eq(categories.userId, userId),
        ),
      )
      .limit(1);
    if (!category) return Response.json({ error: "Category not found" }, { status: 400 });
  }

  const data = parsed.data;
  await db
    .update(merchantRules)
    .set({
      ...data,
      minAmountMinor:
        data.minAmountMinor === undefined
          ? existing.minAmountMinor
          : data.minAmountMinor === null
            ? null
            : BigInt(data.minAmountMinor),
      maxAmountMinor:
        data.maxAmountMinor === undefined
          ? existing.maxAmountMinor
          : data.maxAmountMinor === null
            ? null
            : BigInt(data.maxAmountMinor),
      updatedAt: new Date(),
    })
    .where(and(eq(merchantRules.id, id), eq(merchantRules.userId, userId)));
  return Response.json({ updated: true });
});

export const DELETE = withSession(async (_request, session, context) => {
  const parsedId = z.string().min(1).max(256).safeParse((await context.params).id);
  if (!parsedId.success) return Response.json({ error: "Invalid rule ID" }, { status: 400 });
  const id = parsedId.data;
  const deleted = await db
    .delete(merchantRules)
    .where(and(eq(merchantRules.id, id), eq(merchantRules.userId, session.user.id)))
    .returning({ id: merchantRules.id });
  if (deleted.length === 0) return Response.json({ error: "Rule not found" }, { status: 404 });
  return Response.json({ deleted: true });
});
