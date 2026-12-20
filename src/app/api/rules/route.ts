import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { categories, merchantRules } from "@/db/schema";
import { parseJson, withSession } from "@/lib/api";

const ruleSchema = z
  .object({
    matchPattern: z.string().min(1).max(128),
    matchType: z.enum(["contains", "exact", "regex"]),
    minAmountMinor: z.string().regex(/^-?\d+$/).nullable().optional(),
    maxAmountMinor: z.string().regex(/^-?\d+$/).nullable().optional(),
    assignMerchantName: z.string().max(512).nullable().optional(),
    assignCategoryId: z.string().min(1).max(256).nullable().optional(),
    excludeFromCashflow: z.boolean().optional(),
    priority: z.number().int().min(-10000).max(10000).optional(),
  })
  .strict();

export const GET = withSession(async (_request, session) => {
  const rules = await db
    .select()
    .from(merchantRules)
    .where(eq(merchantRules.userId, session.user.id))
    .orderBy(asc(merchantRules.priority), asc(merchantRules.createdAt));
  return Response.json(
    rules.map((rule) => ({
      ...rule,
      minAmountMinor: rule.minAmountMinor?.toString() ?? null,
      maxAmountMinor: rule.maxAmountMinor?.toString() ?? null,
    })),
  );
});

export const POST = withSession(async (request, session) => {
  const parsed = await parseJson(request, ruleSchema);
  if (!parsed.success) return parsed.response;
  const { data } = parsed;
  if (
    data.matchType === "regex" &&
    (() => {
      try {
        new RegExp(data.matchPattern, "i");
        return false;
      } catch {
        return true;
      }
    })()
  ) {
    return Response.json({ error: "Invalid regular expression" }, { status: 400 });
  }
  if (data.minAmountMinor && data.maxAmountMinor && BigInt(data.minAmountMinor) > BigInt(data.maxAmountMinor)) {
    return Response.json({ error: "Minimum amount exceeds maximum amount" }, { status: 400 });
  }
  if (data.assignCategoryId) {
    const [category] = await db
      .select({ id: categories.id })
      .from(categories)
      .where(
        and(
          eq(categories.id, data.assignCategoryId),
          eq(categories.userId, session.user.id),
        ),
      )
      .limit(1);
    if (!category) return Response.json({ error: "Category not found" }, { status: 400 });
  }

  const id = crypto.randomUUID();
  await db.insert(merchantRules).values({
    id,
    userId: session.user.id,
    matchPattern: data.matchPattern,
    matchType: data.matchType,
    minAmountMinor:
      data.minAmountMinor === undefined || data.minAmountMinor === null
        ? null
        : BigInt(data.minAmountMinor),
    maxAmountMinor:
      data.maxAmountMinor === undefined || data.maxAmountMinor === null
        ? null
        : BigInt(data.maxAmountMinor),
    assignMerchantName: data.assignMerchantName ?? null,
    assignCategoryId: data.assignCategoryId ?? null,
    excludeFromCashflow: data.excludeFromCashflow ?? false,
    priority: data.priority ?? 0,
  });
  return Response.json({ id }, { status: 201 });
});
