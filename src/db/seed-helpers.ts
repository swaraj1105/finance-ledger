import { and, eq, lt } from "drizzle-orm";
import { db } from "./index";
import {
  bankConnections,
  categories,
  financialAccounts,
  institutions,
  recurringSeries,
  transactions,
} from "./schema";

interface DefaultCategory {
  slug: string;
  name: string;
  kind: "expense" | "income" | "transfer";
  budgetMonthlyMinor: bigint | null;
  isEssential: boolean;
  colorToken: string;
}

const DEFAULT_CATEGORIES: DefaultCategory[] = [
  { slug: "salary", name: "Salary", kind: "income", budgetMonthlyMinor: null, isEssential: false, colorToken: "positive" },
  { slug: "rent", name: "Rent", kind: "expense", budgetMonthlyMinor: 180000n, isEssential: true, colorToken: "housing" },
  { slug: "utilities", name: "Utilities", kind: "expense", budgetMonthlyMinor: 25000n, isEssential: true, colorToken: "utilities" },
  { slug: "groceries", name: "Groceries", kind: "expense", budgetMonthlyMinor: 65000n, isEssential: true, colorToken: "groceries" },
  { slug: "dining", name: "Dining", kind: "expense", budgetMonthlyMinor: 35000n, isEssential: false, colorToken: "dining" },
  { slug: "subscriptions", name: "Subscriptions", kind: "expense", budgetMonthlyMinor: 10000n, isEssential: false, colorToken: "subscriptions" },
  { slug: "transfers", name: "Transfers", kind: "transfer", budgetMonthlyMinor: null, isEssential: false, colorToken: "muted" },
];

function seedId(userId: string, key: string): string {
  return `demo:${userId}:${key}`;
}

function dateAtMonthOffset(
  now: Date,
  monthsBack: number,
  day: number,
): string {
  const monthStart = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - monthsBack, 1),
  );
  const maximumDay = new Date(
    Date.UTC(monthStart.getUTCFullYear(), monthStart.getUTCMonth() + 1, 0),
  ).getUTCDate();
  const clampedDay =
    monthsBack === 0 ? Math.min(day, now.getUTCDate()) : day;
  return `${monthStart.getUTCFullYear()}-${String(
    monthStart.getUTCMonth() + 1,
  ).padStart(2, "0")}-${String(Math.min(clampedDay, maximumDay)).padStart(2, "0")}`;
}

export async function seedDefaultCategoriesForUser(
  userId: string,
): Promise<void> {
  const rows = DEFAULT_CATEGORIES.map((category) => ({
    id: seedId(userId, `category:${category.slug}`),
    userId,
    name: category.name,
    kind: category.kind,
    budgetMonthlyMinor: category.budgetMonthlyMinor,
    rollover: false,
    isEssential: category.isEssential,
    colorToken: category.colorToken,
  }));
  await db.batch([
    db.insert(categories).values(rows).onConflictDoNothing(),
  ]);
}

export async function seedDemoDataForUser(userId: string): Promise<void> {
  await seedDefaultCategoriesForUser(userId);

  const now = new Date();
  const institutionId = seedId(userId, "institution:demo");
  const connectionId = seedId(userId, "connection:demo");
  const checkingId = seedId(userId, "account:checking");
  const savingsId = seedId(userId, "account:savings");
  const creditId = seedId(userId, "account:credit");
  const categoryId = (slug: string) => seedId(userId, `category:${slug}`);
  const transactionRows: Array<typeof transactions.$inferInsert> = [];
  const addTransaction = (input: {
    key: string;
    accountId: string;
    amountMinor: bigint;
    categoryId: string;
    date: string;
    merchant: string;
    reviewed?: boolean;
    status?: "pending" | "posted" | "removed";
    notes?: string;
    transferPairId?: string;
    refundOfTransactionId?: string;
  }) => {
    const id = seedId(userId, `transaction:${input.key}`);
    transactionRows.push({
      id,
      userId,
      connectionId,
      accountId: input.accountId,
      externalId: input.key,
      amountMinor: input.amountMinor,
      currency: "USD",
      authorizedDate: input.date,
      postedDate: input.status === "pending" ? null : input.date,
      rawMerchantName: input.merchant,
      cleanMerchantName: input.merchant,
      categoryId: input.categoryId,
      status: input.status ?? "posted",
      isReviewed: input.reviewed ?? true,
      isExcludedFromCashflow: false,
      transferPairId: input.transferPairId ?? null,
      refundOfTransactionId: input.refundOfTransactionId ?? null,
      notes: input.notes ?? null,
    });
    return id;
  };

  for (let monthsBack = 5; monthsBack >= 0; monthsBack -= 1) {
    const monthKey = dateAtMonthOffset(now, monthsBack, 1).slice(0, 7);
    addTransaction({
      key: `${monthKey}:salary`,
      accountId: checkingId,
      amountMinor: 520000n,
      categoryId: categoryId("salary"),
      date: dateAtMonthOffset(now, monthsBack, 1),
      merchant: "NORTHSTAR PAYROLL",
    });
    addTransaction({
      key: `${monthKey}:rent`,
      accountId: checkingId,
      amountMinor: -180000n,
      categoryId: categoryId("rent"),
      date: dateAtMonthOffset(now, monthsBack, 2),
      merchant: "OAK STREET RENT",
    });
    addTransaction({
      key: `${monthKey}:utilities`,
      accountId: checkingId,
      amountMinor: -15400n - BigInt(monthsBack * 175),
      categoryId: categoryId("utilities"),
      date: dateAtMonthOffset(now, monthsBack, 10),
      merchant: "CITY UTILITIES",
    });
    for (const [index, day] of [5, 12, 19, 26].entries()) {
      addTransaction({
        key: `${monthKey}:groceries:${index}`,
        accountId: checkingId,
        amountMinor: -BigInt(7800 + index * 950 + monthsBack * 110),
        categoryId: categoryId("groceries"),
        date: dateAtMonthOffset(now, monthsBack, day),
        merchant: ["FRESH MARKET", "GREEN BASKET", "MARKET STREET", "FRESH MARKET"][index]!,
      });
    }
    for (const [index, day] of [8, 22].entries()) {
      addTransaction({
        key: `${monthKey}:dining:${index}`,
        accountId: checkingId,
        amountMinor: -BigInt(3200 + index * 1300 + monthsBack * 90),
        categoryId: categoryId("dining"),
        date: dateAtMonthOffset(now, monthsBack, day),
        merchant: ["NORTH PIZZA", "RIVER CAFE"][index]!,
      });
    }
    addTransaction({
      key: `${monthKey}:saas`,
      accountId: creditId,
      amountMinor: -2999n,
      categoryId: categoryId("subscriptions"),
      date: dateAtMonthOffset(now, monthsBack, 15),
      merchant: "NOTION LABS",
    });

    const transferOutId = seedId(userId, `transaction:${monthKey}:transfer-out`);
    const transferInId = seedId(userId, `transaction:${monthKey}:transfer-in`);
    addTransaction({
      key: `${monthKey}:transfer-out`,
      accountId: checkingId,
      amountMinor: -25000n,
      categoryId: categoryId("transfers"),
      date: dateAtMonthOffset(now, monthsBack, 17),
      merchant: "CREDIT CARD PAYMENT",
      transferPairId: transferInId,
    });
    addTransaction({
      key: `${monthKey}:transfer-in`,
      accountId: creditId,
      amountMinor: 25000n,
      categoryId: categoryId("transfers"),
      date: dateAtMonthOffset(now, monthsBack, 18),
      merchant: "CREDIT CARD PAYMENT",
      transferPairId: transferOutId,
    });
  }

  const groceryRefundTarget = seedId(
    userId,
    `transaction:${dateAtMonthOffset(now, 4, 1).slice(0, 7)}:groceries:0`,
  );
  addTransaction({
    key: "refund:groceries:one",
    accountId: checkingId,
    amountMinor: 2500n,
    categoryId: categoryId("groceries"),
    date: dateAtMonthOffset(now, 4, 7),
    merchant: "FRESH MARKET REFUND",
    refundOfTransactionId: groceryRefundTarget,
  });
  const diningRefundTarget = seedId(
    userId,
    `transaction:${dateAtMonthOffset(now, 1, 1).slice(0, 7)}:dining:0`,
  );
  addTransaction({
    key: "refund:dining:two",
    accountId: checkingId,
    amountMinor: 1800n,
    categoryId: categoryId("dining"),
    date: dateAtMonthOffset(now, 1, 9),
    merchant: "NORTH PIZZA REFUND",
    refundOfTransactionId: diningRefundTarget,
  });

  for (const [key, merchant, amount, category] of [
    ["auth:one", "PARKING METER", -1800n, "dining"],
    ["auth:two", "COFFEE HOUSE", -950n, "dining"],
    ["auth:three", "FRESH MARKET", -6420n, "groceries"],
  ] as const) {
    addTransaction({
      key,
      accountId: checkingId,
      amountMinor: amount,
      categoryId: categoryId(category),
      date: dateAtMonthOffset(now, 0, 27),
      merchant,
      status: "pending",
    });
  }

  addTransaction({
    key: "anomaly:one",
    accountId: checkingId,
    amountMinor: -12999n,
    categoryId: categoryId("groceries"),
    date: dateAtMonthOffset(now, 0, 11),
    merchant: "UNKNOWN POS 4317",
    reviewed: false,
    notes: "Unrecognized merchant",
  });
  addTransaction({
    key: "anomaly:two",
    accountId: checkingId,
    amountMinor: -18750n,
    categoryId: categoryId("dining"),
    date: dateAtMonthOffset(now, 0, 13),
    merchant: "LATE NIGHT MARKET",
    reviewed: false,
    notes: "Unusually high dining charge",
  });

  const saasDate = dateAtMonthOffset(now, 0, 15);
  const additionalAnomalies = [
    {
      key: "anomaly:three",
      accountId: checkingId,
      amountMinor: -24500n,
      categoryId: categoryId("utilities"),
      date: dateAtMonthOffset(now, 0, 16),
      merchant: "CITY UTILITIES ADJUSTMENT",
      reviewed: false,
      notes: "Amount is above the recent utility range",
    },
    {
      key: "anomaly:four",
      accountId: checkingId,
      amountMinor: -9700n,
      categoryId: categoryId("groceries"),
      date: dateAtMonthOffset(now, 0, 23),
      merchant: "CORNER SHOP",
      reviewed: false,
      notes: "Unusual repeat merchant",
    },
    {
      key: "anomaly:five",
      accountId: checkingId,
      amountMinor: -15100n,
      categoryId: categoryId("dining"),
      date: dateAtMonthOffset(now, 0, 24),
      merchant: "RIVER CAFE",
      reviewed: false,
      notes: "Unusually high restaurant charge",
    },
  ] as const;
  for (const anomaly of additionalAnomalies) addTransaction(anomaly);

  const currentMonthKey = saasDate.slice(0, 7);
  const currentSaasId = seedId(userId, `transaction:${currentMonthKey}:saas`);
  if (!transactionRows.some((row) => row.id === currentSaasId)) {
    throw new Error("Demo recurring subscription transaction was not generated");
  }

  const cutoffDate = dateAtMonthOffset(now, 5, 1);
  const bankBatch = [
    db
      .insert(institutions)
      .values({
        id: institutionId,
        userId,
        name: "Demo Credit Union",
        providerInstitutionId: "demo-credit-union",
      })
      .onConflictDoNothing(),
    db
      .insert(bankConnections)
      .values({
        id: connectionId,
        userId,
        institutionId,
        provider: "demo",
        status: "healthy",
      })
      .onConflictDoNothing(),
    db
      .insert(financialAccounts)
      .values([
        {
          id: checkingId,
          userId,
          connectionId,
          name: "Everyday Checking",
          type: "checking",
          currentBalanceMinor: 284350n,
          availableBalanceMinor: 284350n,
          currency: "USD",
        },
        {
          id: savingsId,
          userId,
          connectionId,
          name: "High-Yield Savings",
          type: "savings",
          currentBalanceMinor: 1250000n,
          availableBalanceMinor: 1250000n,
          currency: "USD",
        },
        {
          id: creditId,
          userId,
          connectionId,
          name: "Everyday Rewards",
          type: "credit",
          currentBalanceMinor: -74250n,
          availableBalanceMinor: 4925750n,
          currency: "USD",
        },
      ])
      .onConflictDoNothing(),
    db
      .delete(transactions)
      .where(
        and(
          eq(transactions.userId, userId),
          eq(transactions.connectionId, connectionId),
          lt(transactions.postedDate, cutoffDate),
        ),
      ),
    db
      .insert(transactions)
      .values(transactionRows)
      .onConflictDoNothing(),
    db
      .insert(recurringSeries)
      .values({
        id: seedId(userId, "recurring:notion"),
        userId,
        merchantKey: "notion-labs",
        cadence: "monthly",
        expectedAmountMinor: 2999n,
        previousAmountMinor: 1999n,
        nextDueDate: dateAtMonthOffset(now, -1, 15),
        priceChangeFlag: true,
        accountId: creditId,
        categoryId: categoryId("subscriptions"),
        isActive: true,
      })
      .onConflictDoNothing(),
  ] as const;

  await db.batch(bankBatch);
}
