import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { financialAccounts } from "@/db/schema";
import { withSession } from "@/lib/api";

export const GET = withSession(async (_request, session) => {
  const accounts = await db
    .select({
      id: financialAccounts.id,
      name: financialAccounts.name,
      currency: financialAccounts.currency,
    })
    .from(financialAccounts)
    .where(eq(financialAccounts.userId, session.user.id))
    .orderBy(asc(financialAccounts.name));
  return Response.json(accounts);
});
