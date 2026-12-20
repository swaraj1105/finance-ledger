import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { userPreferences } from "@/db/schema";
import { parseJson, withSession } from "@/lib/api";
import {
  isSupportedCurrency,
  SUPPORTED_CURRENCIES,
} from "@/lib/finance/currency";

const preferenceSchema = z
  .object({
    defaultCurrency: z.enum(SUPPORTED_CURRENCIES),
  })
  .strict();

export const GET = withSession(async (_request, session) => {
  const [preference] = await db
    .select({ defaultCurrency: userPreferences.defaultCurrency })
    .from(userPreferences)
    .where(eq(userPreferences.userId, session.user.id))
    .limit(1);
  const defaultCurrency =
    preference && isSupportedCurrency(preference.defaultCurrency)
      ? preference.defaultCurrency
      : "INR";
  return Response.json({ defaultCurrency });
});

export const PATCH = withSession(async (request, session) => {
  const parsed = await parseJson(request, preferenceSchema);
  if (!parsed.success) return parsed.response;

  await db
    .insert(userPreferences)
    .values({
      userId: session.user.id,
      defaultCurrency: parsed.data.defaultCurrency,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: userPreferences.userId,
      set: {
        defaultCurrency: parsed.data.defaultCurrency,
        updatedAt: new Date(),
      },
    });
  return Response.json({ defaultCurrency: parsed.data.defaultCurrency });
});
