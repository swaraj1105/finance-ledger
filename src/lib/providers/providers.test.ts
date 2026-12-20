import { describe, expect, it, vi } from "vitest";

vi.mock("@/db", () => ({ db: {} }));

import {
  findPendingTransaction,
  getPlaidClient,
  mapPlaidTransaction,
  mapRemovedPlaidTransaction,
} from "./plaid-provider";
import { parseCsvTransactions } from "./csv-provider";

function plaidTransaction(
  overrides: Partial<Parameters<typeof mapPlaidTransaction>[0]> = {},
): Parameters<typeof mapPlaidTransaction>[0] {
  return {
    transaction_id: "plaid-transaction",
    account_id: "plaid-account",
    pending_transaction_id: null,
    amount: 10.25,
    iso_currency_code: "USD",
    unofficial_currency_code: null,
    authorized_date: "2026-06-02",
    date: "2026-06-03",
    name: "Market",
    merchant_name: "Market",
    pending: false,
    ...overrides,
  };
}

describe("Plaid transaction mapping", () => {
  it("inverts outflows and preserves inflows and refunds", () => {
    expect(mapPlaidTransaction(plaidTransaction()).amountMinor).toBe(-1025n);
    expect(
      mapPlaidTransaction(plaidTransaction({ amount: -12.34 })).amountMinor,
    ).toBe(1234n);
    expect(
      mapPlaidTransaction(plaidTransaction({ amount: -2.5 })).amountMinor,
    ).toBe(250n);
  });

  it("defaults transactions with missing currency codes to INR", () => {
    const transaction = mapPlaidTransaction(
      plaidTransaction({
        iso_currency_code: null,
        unofficial_currency_code: null,
      }),
    );
    expect(transaction.currency).toBe("INR");
  });

  it("reconciles posted transactions through pending_transaction_id", () => {
    const pending = mapPlaidTransaction(
      plaidTransaction({
        transaction_id: "pending-id",
        amount: 8,
        pending: true,
        date: "2026-06-02",
      }),
    );
    const posted = mapPlaidTransaction(
      plaidTransaction({
        transaction_id: "posted-id",
        pending_transaction_id: "pending-id",
        amount: 9,
      }),
    );
    expect(pending.status).toBe("pending");
    expect(pending.postedDate).toBeNull();
    expect(posted.pendingTransactionId).toBe(pending.externalId);
    expect(posted.status).toBe("posted");
    expect(posted.postedDate).toBe("2026-06-03");
    expect(
      findPendingTransaction(
        new Map([
          [pending.externalId, { id: "local-pending", status: pending.status }],
        ]),
        posted.pendingTransactionId,
      ),
    ).toEqual({ id: "local-pending", status: "pending" });
  });

  it("maps removed transaction deltas to soft deletes", () => {
    expect(mapRemovedPlaidTransaction("removed-id")).toEqual({
      externalId: "removed-id",
      status: "removed",
    });
  });

  it("reports missing Plaid credentials as a configuration error", () => {
    vi.stubEnv("PLAID_CLIENT_ID", "");
    vi.stubEnv("PLAID_SECRET", "");
    try {
      expect(() => getPlaidClient()).toThrow(
        "Plaid is not configured. Set PLAID_CLIENT_ID and PLAID_SECRET.",
      );
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe("CSV provider", () => {
  it("validates headers and supports date, description, and signed amount mapping", () => {
    expect(() => parseCsvTransactions("posted,info,cents\n")).toThrow(
      /missing required columns/i,
    );
    const result = parseCsvTransactions(
      "Posted Date,Details,Value\n6/4/2026,Book shop,-12.34\n",
    );
    expect(result.errors).toEqual([]);
    expect(result.transactions).toHaveLength(1);
    expect(result.transactions[0]).toMatchObject({
      postedDate: "2026-06-04",
      merchantName: "Book shop",
      amountMinor: -1234n,
    });
  });

  it("maps debit/credit columns and skips duplicate rows during preview parsing", () => {
    const result = parseCsvTransactions(
      "Date,Description,Debit,Credit\n" +
        "2026-06-04,Book shop,12.34,\n" +
        "2026-06-04,Book shop,12.34,\n" +
        "2026-06-05,Refund,,2.50\n",
    );
    expect(result.transactions.map((transaction) => transaction.amountMinor)).toEqual([
      -1234n,
      250n,
    ]);
    expect(result.duplicates).toHaveLength(1);
    expect(result.duplicates[0]?.rowNumber).toBe(3);
  });

  it("parses supported day-first and ISO dates and can invert amount signs", () => {
    const formats = [
      ["DD/MM/YYYY", "31/12/2026", "2026-12-31"],
      ["DD-MM-YYYY", "30-11-2026", "2026-11-30"],
      ["YYYY-MM-DD", "2026-10-29", "2026-10-29"],
    ] as const;
    for (const [dateFormat, sourceDate, normalizedDate] of formats) {
      const result = parseCsvTransactions(
        `Date,Description,Amount\n${sourceDate},Refund,-12.34\n`,
        {
          date: "Date",
          description: "Description",
          amount: "Amount",
          dateFormat,
          invertSign: true,
        },
      );
      expect(result.errors).toEqual([]);
      expect(result.transactions[0]).toMatchObject({
        postedDate: normalizedDate,
        amountMinor: 1234n,
      });
    }
  });
});
