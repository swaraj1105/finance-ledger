export type ProviderTransactionStatus = "pending" | "posted" | "removed";

export interface ProviderTransaction {
  externalId: string;
  accountExternalId: string;
  pendingTransactionId: string | null;
  /** Negative values are outflows; positive values are inflows or refunds. */
  amountMinor: bigint;
  currency: string;
  authorizedDate: string | null;
  postedDate: string | null;
  merchantName: string;
  status: ProviderTransactionStatus;
}

export interface ProviderRemovedTransaction {
  externalId: string;
  status: "removed";
}

export interface BankSyncResult {
  addedCount: number;
  modifiedCount: number;
  removedCount: number;
  nextCursor: string | null;
}

export interface BankSyncProvider {
  sync(connectionId: string, userId: string): Promise<BankSyncResult>;
}
