import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { csvImportPresets, financialAccounts } from "@/db/schema";
import { parseJson, withSession } from "@/lib/api";

const dateFormatSchema = z.enum(["DD/MM/YYYY", "DD-MM-YYYY", "YYYY-MM-DD"]);
const presetSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    dateColumn: z.string().trim().min(1).max(128),
    descriptionColumn: z.string().trim().min(1).max(128),
    amountColumn: z.string().trim().min(1).max(128).nullable().optional(),
    debitColumn: z.string().trim().min(1).max(128).nullable().optional(),
    creditColumn: z.string().trim().min(1).max(128).nullable().optional(),
    dateFormat: dateFormatSchema.nullable().optional(),
    invertSign: z.boolean().default(false),
    defaultAccountId: z.string().min(1).max(256).nullable().optional(),
  })
  .strict()
  .refine(
    (value) => value.amountColumn || value.debitColumn || value.creditColumn,
    "Choose a signed amount column or a debit/credit column.",
  )
  .refine(
    (value) =>
      !value.amountColumn || (!value.debitColumn && !value.creditColumn),
    "Use either a signed amount column or debit/credit columns.",
  );

export const GET = withSession(async (_request, session) => {
  const presets = await db
    .select()
    .from(csvImportPresets)
    .where(eq(csvImportPresets.userId, session.user.id))
    .orderBy(asc(csvImportPresets.name));
  return Response.json(presets);
});

export const POST = withSession(async (request, session) => {
  const parsed = await parseJson(request, presetSchema);
  if (!parsed.success) return parsed.response;
  const value = parsed.data;
  if (value.defaultAccountId) {
    const [account] = await db
      .select({ id: financialAccounts.id })
      .from(financialAccounts)
      .where(
        and(
          eq(financialAccounts.id, value.defaultAccountId),
          eq(financialAccounts.userId, session.user.id),
        ),
      )
      .limit(1);
    if (!account) {
      return Response.json({ error: "Default account not found" }, { status: 400 });
    }
  }

  const [created] = await db
    .insert(csvImportPresets)
    .values({
      ...value,
      userId: session.user.id,
      amountColumn: value.amountColumn ?? null,
      debitColumn: value.debitColumn ?? null,
      creditColumn: value.creditColumn ?? null,
      dateFormat: value.dateFormat ?? null,
      defaultAccountId: value.defaultAccountId ?? null,
    })
    .onConflictDoNothing()
    .returning({ id: csvImportPresets.id });
  if (!created) {
    return Response.json(
      { error: "A preset with this name already exists" },
      { status: 409 },
    );
  }
  return Response.json({ id: created.id }, { status: 201 });
});
