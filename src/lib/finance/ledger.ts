import { createHash } from "node:crypto";

export type LedgerCategoryKind = "expense" | "income" | "transfer";
export type LedgerTransactionStatus = "pending" | "posted" | "removed";

export interface LedgerCategory {
  id: string;
  kind: LedgerCategoryKind;
  name?: string;
  budgetMonthlyMinor?: bigint | null;
  isEssential?: boolean;
}

export interface LedgerTransaction {
  id: string;
  userId: string;
  accountId: string;
  amountMinor: bigint;
  categoryId: string | null;
  status: LedgerTransactionStatus;
  postedDate: string | null;
  authorizedDate: string | null;
  transferPairId: string | null;
  isExcludedFromCashflow: boolean;
}

export interface TransferPair {
  outgoingTransactionId: string;
  incomingTransactionId: string;
}

function transactionDate(transaction: LedgerTransaction): string | null {
  return transaction.postedDate ?? transaction.authorizedDate;
}

function utcDay(date: string): number {
  return Date.parse(`${date.slice(0, 10)}T00:00:00.000Z`);
}

function isIncludedPostedTransaction(transaction: LedgerTransaction): boolean {
  return (
    transaction.status === "posted" &&
    transaction.transferPairId === null &&
    !transaction.isExcludedFromCashflow
  );
}

function expenseMagnitude(
  transaction: LedgerTransaction,
  categoryKinds: ReadonlyMap<string, LedgerCategoryKind>,
): bigint {
  if (
    !isIncludedPostedTransaction(transaction) ||
    !transaction.categoryId ||
    categoryKinds.get(transaction.categoryId) !== "expense"
  ) {
    return 0n;
  }
  return -transaction.amountMinor;
}

function monthStart(year: number, month: number): Date {
  return new Date(Date.UTC(year, month, 1));
}

function monthKey(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

function parseDate(date: Date | string): Date {
  const parsed =
    date instanceof Date ? new Date(date.getTime()) : new Date(`${date.slice(0, 10)}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) {
    throw new TypeError(`Invalid date: ${String(date)}`);
  }
  return parsed;
}

export function pairInternalTransfers(
  transactions: readonly LedgerTransaction[],
): TransferPair[] {
  const candidates = transactions
    .filter(
      (transaction) =>
        transaction.status === "posted" &&
        transaction.transferPairId === null &&
        !transaction.isExcludedFromCashflow &&
        transaction.amountMinor !== 0n &&
        transactionDate(transaction) !== null,
    )
    .slice()
    .sort((left, right) => {
      const dateDifference =
        utcDay(transactionDate(left)!) - utcDay(transactionDate(right)!);
      return dateDifference || left.id.localeCompare(right.id);
    });

  const matchedIds = new Set<string>();
  const pairs: TransferPair[] = [];
  for (const outgoing of candidates) {
    if (outgoing.amountMinor >= 0n || matchedIds.has(outgoing.id)) continue;
    const outgoingDate = transactionDate(outgoing);
    if (outgoingDate === null) continue;

    const incoming = candidates.find((candidate) => {
      if (
        candidate.amountMinor !== -outgoing.amountMinor ||
        candidate.userId !== outgoing.userId ||
        candidate.accountId === outgoing.accountId ||
        matchedIds.has(candidate.id) ||
        candidate.id === outgoing.id
      ) {
        return false;
      }
      const candidateDate = transactionDate(candidate);
      return (
        candidateDate !== null &&
        Math.abs(utcDay(candidateDate) - utcDay(outgoingDate)) <=
          3 * 24 * 60 * 60 * 1000
      );
    });
    if (incoming) {
      matchedIds.add(outgoing.id);
      matchedIds.add(incoming.id);
      pairs.push({
        outgoingTransactionId: outgoing.id,
        incomingTransactionId: incoming.id,
      });
    }
  }
  return pairs;
}

export function computeNetCashFlow(
  transactions: readonly LedgerTransaction[],
  categories: readonly LedgerCategory[],
): {
  incomeMinor: bigint;
  expenseMinor: bigint;
  netMinor: bigint;
  savingsRateBps: number;
} {
  const categoryKinds = new Map(
    categories.map((category) => [category.id, category.kind]),
  );
  let incomeMinor = 0n;
  let expenseMinor = 0n;

  for (const transaction of transactions) {
    if (!isIncludedPostedTransaction(transaction) || !transaction.categoryId) {
      continue;
    }
    const categoryKind = categoryKinds.get(transaction.categoryId);
    if (categoryKind === "income" && transaction.amountMinor > 0n) {
      incomeMinor += transaction.amountMinor;
    } else if (categoryKind === "expense") {
      expenseMinor += -transaction.amountMinor;
    }
  }

  const netMinor = incomeMinor - expenseMinor;
  const savingsRateBps =
    incomeMinor === 0n ? 0 : Number((netMinor * 10_000n) / incomeMinor);
  return { incomeMinor, expenseMinor, netMinor, savingsRateBps };
}

export interface CategoryBreakdown {
  categoryId: string;
  name: string;
  spentMinor: bigint;
  averageMonthlyMinor: bigint;
  deltaPercent: number | null;
  budgetMonthlyMinor: bigint | null;
  overBudget: boolean;
}

export function computeCategoryBreakdown(
  transactions: readonly LedgerTransaction[],
  categories: readonly LedgerCategory[],
  asOf: Date | string = new Date(),
): CategoryBreakdown[] {
  const currentDate = parseDate(asOf);
  const currentMonth = monthStart(
    currentDate.getUTCFullYear(),
    currentDate.getUTCMonth(),
  );
  const firstBaselineMonth = monthStart(
    currentMonth.getUTCFullYear(),
    currentMonth.getUTCMonth() - 3,
  );
  const categoryKinds = new Map(
    categories.map((category) => [category.id, category.kind]),
  );
  const currentTotals = new Map<string, bigint>();
  const baselineTotals = new Map<string, bigint>();

  for (const transaction of transactions) {
    if (!transaction.categoryId) continue;
    const date = transactionDate(transaction);
    if (!date || utcDay(date) > currentDate.getTime()) continue;
    const dateObject = parseDate(date);
    const key = monthKey(dateObject);
    const amount = expenseMagnitude(transaction, categoryKinds);
    if (amount === 0n) continue;
    if (key === monthKey(currentMonth)) {
      currentTotals.set(
        transaction.categoryId,
        (currentTotals.get(transaction.categoryId) ?? 0n) + amount,
      );
    } else if (
      dateObject >= firstBaselineMonth &&
      dateObject < currentMonth
    ) {
      baselineTotals.set(
        transaction.categoryId,
        (baselineTotals.get(transaction.categoryId) ?? 0n) + amount,
      );
    }
  }

  return categories
    .filter((category) => category.kind === "expense")
    .map((category) => {
      const spentMinor = currentTotals.get(category.id) ?? 0n;
      const averageMonthlyMinor =
        (baselineTotals.get(category.id) ?? 0n) / 3n;
      const deltaPercent =
        averageMonthlyMinor === 0n
          ? null
          : Number(
              ((spentMinor - averageMonthlyMinor) * 10_000n) /
                averageMonthlyMinor,
            ) / 100;
      const budgetMonthlyMinor = category.budgetMonthlyMinor ?? null;
      return {
        categoryId: category.id,
        name: category.name ?? category.id,
        spentMinor,
        averageMonthlyMinor,
        deltaPercent,
        budgetMonthlyMinor,
        overBudget:
          budgetMonthlyMinor !== null && spentMinor > budgetMonthlyMinor,
      };
    })
    .sort(
      (left, right) =>
        left.spentMinor === right.spentMinor
          ? left.categoryId.localeCompare(right.categoryId)
          : left.spentMinor > right.spentMinor
            ? -1
            : 1,
    );
}

export interface PacingPoint {
  day: number;
  currentMonthMinor: bigint;
  previousMonthMinor: bigint;
  threeMonthBaselineMinor: bigint;
}

function cumulativeExpenseThroughDay(
  transactions: readonly LedgerTransaction[],
  categories: ReadonlyMap<string, LedgerCategoryKind>,
  month: Date,
  day: number,
): bigint {
  const monthId = monthKey(month);
  return transactions.reduce((total, transaction) => {
    if (!transaction.categoryId) return total;
    const date = transactionDate(transaction);
    if (!date) return total;
    const dateObject = parseDate(date);
    if (
      monthKey(dateObject) !== monthId ||
      dateObject.getUTCDate() > day
    ) {
      return total;
    }
    return total + expenseMagnitude(transaction, categories);
  }, 0n);
}

export function computeCumulativePacing(
  transactions: readonly LedgerTransaction[],
  categories: readonly LedgerCategory[],
  asOf: Date | string = new Date(),
): PacingPoint[] {
  const currentDate = parseDate(asOf);
  const currentMonth = monthStart(
    currentDate.getUTCFullYear(),
    currentDate.getUTCMonth(),
  );
  const previousMonth = monthStart(
    currentMonth.getUTCFullYear(),
    currentMonth.getUTCMonth() - 1,
  );
  const baselineMonths = [1, 2, 3].map((offset) =>
    monthStart(currentMonth.getUTCFullYear(), currentMonth.getUTCMonth() - offset),
  );
  const categoryKinds = new Map(
    categories.map((category) => [category.id, category.kind]),
  );
  const asOfDay = currentDate.getUTCDate();

  return Array.from({ length: asOfDay }, (_, index) => {
    const day = index + 1;
    const baselineTotal = baselineMonths.reduce((total, month) => {
      const daysInMonth = new Date(
        Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 0),
      ).getUTCDate();
      return (
        total +
        cumulativeExpenseThroughDay(
          transactions,
          categoryKinds,
          month,
          Math.min(day, daysInMonth),
        )
      );
    }, 0n);
    return {
      day,
      currentMonthMinor: cumulativeExpenseThroughDay(
        transactions,
        categoryKinds,
        currentMonth,
        day,
      ),
      previousMonthMinor: cumulativeExpenseThroughDay(
        transactions,
        categoryKinds,
        previousMonth,
        day,
      ),
      threeMonthBaselineMinor: baselineTotal / 3n,
    };
  });
}

export function computeSafeToSpend(input: {
  liquidBalanceMinor: bigint;
  upcomingRecurringMinor: bigint;
  remainingEssentialBudgetsMinor: bigint;
}): bigint {
  return (
    input.liquidBalanceMinor -
    input.upcomingRecurringMinor -
    input.remainingEssentialBudgetsMinor
  );
}

export function computeCsvFingerprint(csvContents: string): string {
  return createHash("sha256").update(csvContents, "utf8").digest("hex");
}
