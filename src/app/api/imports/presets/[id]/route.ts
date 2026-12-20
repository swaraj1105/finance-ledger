import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { csvImportPresets, financialAccounts } from "@/db/schema";
import { parseJson, withSession } from "@/lib/api";

const dateFormatSchema = z.enum(["DD/MM/YYYY", "DD-MM-YYYY", "YYYY-MM-DD"]);
const presetPatchSchema = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    dateColumn: z.string().trim().min(1).max(128).optional(),
    descriptionColumn: z.string().trim().min(1).max(128).optional(),
    amountColumn: z.string().trim().min(1).max(128).nullable().optional(),
    debitColumn: z.string().trim().min(1).max(128).nullable().optional(),
    creditColumn: z.string().trim().min(1).max(128).nullable().optional(),
    dateFormat: dateFormatSchema.nullable().optional(),
    invertSign: z.boolean().optional(),
    defaultAccountId: z.string().min(1).max(256).nullable().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, "Provide at least one field.");

export const PATCH = withSession(async (request, session, context) => {
  const parsed = await parseJson(request, presetPatchSchema);
  if (!parsed.success) return parsed.response;
  const parsedId = z.string().min(1).max(256).safeParse((await context.params).id);
  if (!parsedId.success) {
    return Response.json({ error: "Invalid preset ID" }, { status: 400 });
  }
  const value = parsed.data;
  const [existing] = await db
    .select({
      amountColumn: csvImportPresets.amountColumn,
      debitColumn: csvImportPresets.debitColumn,
      creditColumn: csvImportPresets.creditColumn,
    })
    .from(csvImportPresets)
    .where(
      and(
        eq(csvImportPresets.id, parsedId.data),
        eq(csvImportPresets.userId, session.user.id),
      ),
    )
    .limit(1);
  if (!existing) {
    return Response.json({ error: "Preset not found" }, { status: 404 });
  }
  const amountColumn = value.amountColumn === undefined
    ? existing.amountColumn
    : value.amountColumn;
  const debitColumn = value.debitColumn === undefined
    ? existing.debitColumn
    : value.debitColumn;
  const creditColumn = value.creditColumn === undefined
    ? existing.creditColumn
    : value.creditColumn;
  if (
    (!amountColumn && !debitColumn && !creditColumn) ||
    (amountColumn && (debitColumn || creditColumn))
  ) {
    return Response.json(
      { error: "Use a signed amount column or debit/credit columns." },
      { status: 400 },
    );
  }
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
  if (value.name) {
    const [duplicate] = await db
      .select({ id: csvImportPresets.id })
      .from(csvImportPresets)
      .where(
        and(
          eq(csvImportPresets.userId, session.user.id),
          eq(csvImportPresets.name, value.name),
          ne(csvImportPresets.id, parsedId.data),
        ),
      )
      .limit(1);
    if (duplicate) {
      return Response.json(
        { error: "A preset with this name already exists" },
        { status: 409 },
      );
    }
  }

  const [updated] = await db
    .update(csvImportPresets)
    .set({ ...value, updatedAt: new Date() })
    .where(
      and(
        eq(csvImportPresets.id, parsedId.data),
        eq(csvImportPresets.userId, session.user.id),
      ),
    )
    .returning({ id: csvImportPresets.id });
  if (!updated) {
    return Response.json({ error: "Preset not found" }, { status: 404 });
  }
  return Response.json({ updated: true });
});

export const DELETE = withSession(async (_request, session, context) => {
  const parsedId = z.string().min(1).max(256).safeParse((await context.params).id);
  if (!parsedId.success) {
    return Response.json({ error: "Invalid preset ID" }, { status: 400 });
  }
  const [deleted] = await db
    .delete(csvImportPresets)
    .where(
      and(
        eq(csvImportPresets.id, parsedId.data),
        eq(csvImportPresets.userId, session.user.id),
      ),
    )
    .returning({ id: csvImportPresets.id });
  if (!deleted) {
    return Response.json({ error: "Preset not found" }, { status: 404 });
  }
  return Response.json({ deleted: true });
});
