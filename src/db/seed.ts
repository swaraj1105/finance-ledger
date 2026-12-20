import { config } from "dotenv";

config({ path: ".env.local" });

async function seedDemoAccount(): Promise<void> {
  const [{ db }, schema, seedHelpers] = await Promise.all([
    import("./index"),
    import("./schema"),
    import("./seed-helpers"),
  ]);
  const email = "demo@financeledger.local";
  const existingUser = await db.query.user.findFirst({
    where: (table, operators) => operators.eq(table.email, email),
  });
  const userId =
    existingUser?.id ??
    `demo-user-${email.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}`;

  if (!existingUser) {
    await db
      .insert(schema.user)
      .values({
        id: userId,
        name: "Finance Ledger Demo",
        email,
        emailVerified: true,
      })
      .onConflictDoNothing({ target: schema.user.email });
  }

  const ensuredUser = await db.query.user.findFirst({
    where: (table, operators) => operators.eq(table.email, email),
  });
  if (!ensuredUser) {
    throw new Error(`Could not create or load demo user ${email}`);
  }

  await seedHelpers.seedDefaultCategoriesForUser(ensuredUser.id);
  await seedHelpers.seedDemoDataForUser(ensuredUser.id);
  console.log(`Seeded demo finance data for ${email}`);
}

seedDemoAccount().catch((error: unknown) => {
  console.error("Demo data seeding failed:", error);
  process.exitCode = 1;
});
