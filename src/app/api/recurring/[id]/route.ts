import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { recurringSeries } from "@/db/schema";
import { parseJson, withSession } from "@/lib/api";

const patchSchema = z
  .object({
    isActive: z.boolean().optional(),
    priceChangeFlag: z.boolean().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one recurring series field is required",
  });

export const PATCH = withSession(async (request, session, context) => {
  const parsed = await parseJson(request, patchSchema);
  if (!parsed.success) return parsed.response;
  const parsedId = z.string().min(1).max(256).safeParse((await context.params).id);
  if (!parsedId.success) {
    return Response.json({ error: "Invalid recurring series ID" }, { status: 400 });
  }

  const updated = await db
    .update(recurringSeries)
    .set({ ...parsed.data, updatedAt: new Date() })
    .where(
      and(
        eq(recurringSeries.id, parsedId.data),
        eq(recurringSeries.userId, session.user.id),
      ),
    )
    .returning({ id: recurringSeries.id });
  if (updated.length === 0) {
    return Response.json({ error: "Recurring series not found" }, { status: 404 });
  }
  return Response.json({ updated: true });
});
