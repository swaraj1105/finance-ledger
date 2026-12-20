import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { bankConnections } from "@/db/schema";
import { encryptAccessToken } from "@/lib/crypto";
import { parseJson, plaidConfigurationResponse, withSession } from "@/lib/api";
import { getPlaidClient } from "@/lib/providers/plaid-provider";

const requestSchema = z
  .object({
    publicToken: z.string().min(1).max(2048),
  })
  .strict();

export const POST = withSession(async (request, session) => {
  const parsed = await parseJson(request, requestSchema);
  if (!parsed.success) return parsed.response;

  try {
    const plaid = getPlaidClient();
    const exchange = await plaid.item.exchangePublicToken({
      public_token: parsed.data.publicToken,
    });
    const [existing] = await db
      .select({ id: bankConnections.id })
      .from(bankConnections)
      .where(
        and(
          eq(bankConnections.userId, session.user.id),
          eq(bankConnections.plaidItemId, exchange.item_id),
        ),
      )
      .limit(1);
    if (existing) {
      return Response.json({ connectionId: existing.id }, { status: 200 });
    }

    const connectionId = crypto.randomUUID();
    await db.insert(bankConnections).values({
      id: connectionId,
      userId: session.user.id,
      provider: "plaid",
      plaidItemId: exchange.item_id,
      accessToken: encryptAccessToken(exchange.access_token),
      status: "healthy",
    });
    return Response.json({ connectionId }, { status: 201 });
  } catch (error) {
    const configurationResponse = plaidConfigurationResponse(error);
    if (configurationResponse) return configurationResponse;
    throw error;
  }
});
