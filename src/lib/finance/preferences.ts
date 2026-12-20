import { eq } from "drizzle-orm";
import { db } from "@/db";
import { userPreferences } from "@/db/schema";
import { isSupportedCurrency } from "./currency";

export async function getDefaultCurrencyForUser(
  userId: string,
): Promise<string> {
  const [preference] = await db
    .select({ defaultCurrency: userPreferences.defaultCurrency })
    .from(userPreferences)
    .where(eq(userPreferences.userId, userId))
    .limit(1);
  return preference && isSupportedCurrency(preference.defaultCurrency)
    ? preference.defaultCurrency
    : "INR";
}
