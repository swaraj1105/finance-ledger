import { describe, expect, it } from "vitest";
import {
  formatCompactCurrency,
  formatMinorDecimal,
  formatMinor,
  parseDecimalToMinor,
  stringifyBigInts,
} from "./money";
import { currencyLocale } from "./currency";
import {
  computeCumulativePacing,
  computeCsvFingerprint,
  computeNetCashFlow,
  pairInternalTransfers,
  type LedgerCategory,
  type LedgerTransaction,
} from "./ledger";

const categories: LedgerCategory[] = [
  { id: "food", kind: "expense", name: "Food" },
  { id: "income", kind: "income", name: "Income" },
];

function transaction(
  overrides: Partial<LedgerTransaction> &
    Pick<LedgerTransaction, "id" | "accountId" | "amountMinor" | "postedDate">,
): LedgerTransaction {
  return {
    userId: "user-1",
    categoryId: "food",
    status: "posted",
    authorizedDate: null,
    transferPairId: null,
    isExcludedFromCashflow: false,
    ...overrides,
  };
}

describe("parseDecimalToMinor", () => {
  it("parses decimal text without floating-point rounding", () => {
    expect(parseDecimalToMinor("123456789012345.67")).toBe(
      12345678901234567n,
    );
    expect(parseDecimalToMinor("-0.09")).toBe(-9n);
  });

  it("rejects excess fractional digits", () => {
    expect(() => parseDecimalToMinor("1.001")).toThrow(RangeError);
  });

  it("formats minor units and serializes bigint values without precision loss", () => {
    expect(formatMinor(123456n, "USD")).toBe("$1,234.56");
    expect(formatMinor(-5n, "USD")).toBe("-$0.05");
    expect(formatMinor(123456n, "INR")).toBe("₹1,234.56");
    expect(currencyLocale("INR")).toBe("en-IN");
    expect(currencyLocale("USD")).toBe("en-US");
    expect(formatMinorDecimal(-12345n)).toBe("-123.45");
    expect(formatMinorDecimal(900719925474099367n)).toBe("9007199254740993.67");
    expect(stringifyBigInts({ balanceMinor: 9007199254740993n })).toBe(
      '{"balanceMinor":"9007199254740993"}',
    );
  });

  it("keeps compact currency labels distinct with fractional precision", () => {
    expect(formatCompactCurrency(1700, "INR")).toBe("₹1.7K");
    expect(formatCompactCurrency(2550, "INR")).toBe("₹2.55K");
    expect(formatCompactCurrency(3000, "USD")).toBe("$3K");
  });
});

describe("pairInternalTransfers", () => {
  it("does not pair opposite amounts on the same account", () => {
    const pairs = pairInternalTransfers([
      transaction({
        id: "out",
        accountId: "checking",
        amountMinor: -100n,
        postedDate: "2026-07-01",
      }),
      transaction({
        id: "in",
        accountId: "checking",
        amountMinor: 100n,
        postedDate: "2026-07-02",
      }),
    ]);
    expect(pairs).toEqual([]);
  });

  it("does not pair transactions more than three days apart", () => {
    const pairs = pairInternalTransfers([
      transaction({
        id: "out",
        accountId: "checking",
        amountMinor: -100n,
        postedDate: "2026-07-01",
      }),
      transaction({
        id: "in",
        accountId: "savings",
        amountMinor: 100n,
        postedDate: "2026-07-05",
      }),
    ]);
    expect(pairs).toEqual([]);
  });

  it("matches duplicate amounts one-to-one", () => {
    const pairs = pairInternalTransfers([
      transaction({
        id: "out-1",
        accountId: "checking",
        amountMinor: -100n,
        postedDate: "2026-07-01",
      }),
      transaction({
        id: "out-2",
        accountId: "checking",
        amountMinor: -100n,
        postedDate: "2026-07-01",
      }),
      transaction({
        id: "in-1",
        accountId: "savings",
        amountMinor: 100n,
        postedDate: "2026-07-02",
      }),
      transaction({
        id: "in-2",
        accountId: "savings",
        amountMinor: 100n,
        postedDate: "2026-07-02",
      }),
    ]);
    expect(pairs).toHaveLength(2);
    expect(new Set(pairs.flatMap((pair) => [
      pair.outgoingTransactionId,
      pair.incomingTransactionId,
    ])).size).toBe(4);
  });
});

describe("cash flow and pacing", () => {
  it("nets expense refunds against expense, not income", () => {
    const result = computeNetCashFlow(
      [
        transaction({
          id: "paycheck",
          accountId: "checking",
          amountMinor: 1000n,
          categoryId: "income",
          postedDate: "2026-07-01",
        }),
        transaction({
          id: "purchase",
          accountId: "checking",
          amountMinor: -400n,
          postedDate: "2026-07-02",
        }),
        transaction({
          id: "refund",
          accountId: "checking",
          amountMinor: 100n,
          postedDate: "2026-07-03",
        }),
      ],
      categories,
    );
    expect(result).toEqual({
      incomeMinor: 1000n,
      expenseMinor: 300n,
      netMinor: 700n,
      savingsRateBps: 7000,
    });
  });

  it("aligns cumulative pacing by day across calendar months", () => {
    const pacing = computeCumulativePacing(
      [
        transaction({
          id: "current",
          accountId: "checking",
          amountMinor: -100n,
          postedDate: "2026-07-01",
        }),
        transaction({
          id: "previous",
          accountId: "checking",
          amountMinor: -200n,
          postedDate: "2026-06-02",
        }),
        transaction({
          id: "baseline-1",
          accountId: "checking",
          amountMinor: -300n,
          postedDate: "2026-04-03",
        }),
        transaction({
          id: "baseline-2",
          accountId: "checking",
          amountMinor: -600n,
          postedDate: "2026-05-04",
        }),
      ],
      categories,
      "2026-07-05",
    );
    expect(pacing).toHaveLength(5);
    expect(pacing[0]).toMatchObject({
      currentMonthMinor: 100n,
      previousMonthMinor: 0n,
      threeMonthBaselineMinor: 0n,
    });
    expect(pacing[1]?.previousMonthMinor).toBe(200n);
    expect(pacing[2]?.threeMonthBaselineMinor).toBe(166n);
  });
});

describe("computeCsvFingerprint", () => {
  it("returns a stable SHA-256 hex digest", () => {
    const first = computeCsvFingerprint("date,amount\n2026-01-01,-1.00");
    expect(first).toBe(computeCsvFingerprint("date,amount\n2026-01-01,-1.00"));
    expect(first).toMatch(/^[a-f0-9]{64}$/);
    expect(first).not.toBe(computeCsvFingerprint("date,amount\n2026-01-01,-2.00"));
  });
});
