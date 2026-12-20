import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { categories } from "@/db/schema";
import { parseJson, withSession } from "@/lib/api";

const patchSchema = z
  .object({
    budgetMonthlyMinor: z.string().regex(/^\d+$/).nullable().optional(),
    rollover: z.boolean().optional(),
    isEssential: z.boolean().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one category field is required",
  });

export const PATCH = withSession(async (request, session, context) => {
  const parsed = await parseJson(request, patchSchema);
  if (!parsed.success) return parsed.response;
  const parsedId = z.string().min(1).max(256).safeParse((await context.params).id);
  if (!parsedId.success) {
    return Response.json({ error: "Invalid category ID" }, { status: 400 });
  }

  const userId = session.user.id;
  const update = parsed.data;
  const [category] = await db
    .select({ id: categories.id })
    .from(categories)
    .where(and(eq(categories.id, parsedId.data), eq(categories.userId, userId)))
    .limit(1);
  if (!category) {
    return Response.json({ error: "Category not found" }, { status: 404 });
  }

  await db
    .update(categories)
    .set({
      ...(update.budgetMonthlyMinor === undefined
        ? {}
        : {
            budgetMonthlyMinor:
              update.budgetMonthlyMinor === null
                ? null
                : BigInt(update.budgetMonthlyMinor),
          }),
      ...(update.rollover === undefined ? {} : { rollover: update.rollover }),
      ...(update.isEssential === undefined
        ? {}
        : { isEssential: update.isEssential }),
      updatedAt: new Date(),
    })
    .where(and(eq(categories.id, parsedId.data), eq(categories.userId, userId)));

  return Response.json({ updated: true });
});
