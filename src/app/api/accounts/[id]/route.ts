import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { financialAccounts } from "@/db/schema";
import { parseJson, withSession } from "@/lib/api";

const patchSchema = z.object({ isHidden: z.boolean() }).strict();

export const PATCH = withSession(async (request, session, context) => {
  const parsed = await parseJson(request, patchSchema);
  if (!parsed.success) return parsed.response;
  const parsedId = z.string().min(1).max(256).safeParse((await context.params).id);
  if (!parsedId.success) {
    return Response.json({ error: "Invalid account ID" }, { status: 400 });
  }

  const updated = await db
    .update(financialAccounts)
    .set({ isHidden: parsed.data.isHidden, updatedAt: new Date() })
    .where(
      and(
        eq(financialAccounts.id, parsedId.data),
        eq(financialAccounts.userId, session.user.id),
      ),
    )
    .returning({ id: financialAccounts.id });
  if (updated.length === 0) {
    return Response.json({ error: "Account not found" }, { status: 404 });
  }
  return Response.json({ updated: true });
});
