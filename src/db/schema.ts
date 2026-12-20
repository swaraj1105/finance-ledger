import {
  boolean,
  date,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  bigint,
} from "drizzle-orm/pg-core";
import { sql, isNotNull } from "drizzle-orm";

const createdAt = () =>
  timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow();
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow();
const newId = () => text("id").primaryKey().$defaultFn(() => crypto.randomUUID());

export const connectionStatusEnum = pgEnum("connection_status", [
  "healthy",
  "reauth_required",
  "error",
]);
export const connectionProviderEnum = pgEnum("connection_provider", [
  "plaid",
  "csv",
  "demo",
]);
export const financialAccountTypeEnum = pgEnum("financial_account_type", [
  "checking",
  "savings",
  "credit",
  "cash",
]);
export const categoryKindEnum = pgEnum("category_kind", [
  "expense",
  "income",
  "transfer",
]);
export const transactionStatusEnum = pgEnum("transaction_status", [
  "pending",
  "posted",
  "removed",
]);
export const merchantMatchTypeEnum = pgEnum("merchant_match_type", [
  "contains",
  "exact",
  "regex",
]);
export const recurringCadenceEnum = pgEnum("recurring_cadence", [
  "weekly",
  "monthly",
  "annual",
]);
export const syncLogStatusEnum = pgEnum("sync_log_status", [
  "running",
  "succeeded",
  "failed",
]);

export const user = pgTable(
  "user",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    email: text("email").notNull(),
    emailVerified: boolean("email_verified").notNull().default(false),
    image: text("image"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [uniqueIndex("user_email_unique").on(table.email)],
);

export const userPreferences = pgTable("user_preferences", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  defaultCurrency: text("default_currency").notNull().default("INR"),
  updatedAt: updatedAt(),
});

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
    token: text("token").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (table) => [
    uniqueIndex("session_token_unique").on(table.token),
    index("session_user_id_idx").on(table.userId),
  ],
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", {
      withTimezone: true,
      mode: "date",
    }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", {
      withTimezone: true,
      mode: "date",
    }),
    scope: text("scope"),
    password: text("password"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    index("account_user_id_idx").on(table.userId),
    uniqueIndex("account_provider_account_unique").on(
      table.providerId,
      table.accountId,
    ),
  ],
);

export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [index("verification_identifier_idx").on(table.identifier)],
);

export const institutions = pgTable(
  "institutions",
  {
    id: newId(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    providerInstitutionId: text("provider_institution_id"),
    logoUrl: text("logo_url"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    index("institutions_user_id_idx").on(table.userId),
    uniqueIndex("institutions_user_provider_unique").on(
      table.userId,
      table.providerInstitutionId,
    ),
  ],
);

export const bankConnections = pgTable(
  "bank_connections",
  {
    id: newId(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    institutionId: text("institution_id").references(() => institutions.id, {
      onDelete: "set null",
    }),
    provider: connectionProviderEnum("provider").notNull(),
    accessToken: text("access_token"),
    plaidItemId: text("plaid_item_id"),
    syncCursor: text("sync_cursor"),
    lastSyncedAt: timestamp("last_synced_at", {
      withTimezone: true,
      mode: "date",
    }),
    status: connectionStatusEnum("status").notNull().default("healthy"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    index("bank_connections_user_id_idx").on(table.userId),
    uniqueIndex("bank_connections_plaid_item_unique")
      .on(table.plaidItemId)
      .where(isNotNull(table.plaidItemId)),
  ],
);

export const financialAccounts = pgTable(
  "financial_accounts",
  {
    id: newId(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    connectionId: text("connection_id").references(() => bankConnections.id, {
      onDelete: "set null",
    }),
    name: text("name").notNull(),
    type: financialAccountTypeEnum("type").notNull(),
    currentBalanceMinor: bigint("current_balance_minor", {
      mode: "bigint",
    }).notNull().default(sql`0`),
    availableBalanceMinor: bigint("available_balance_minor", {
      mode: "bigint",
    }).notNull().default(sql`0`),
    currency: text("currency").notNull().default("INR"),
    isHidden: boolean("is_hidden").notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    index("financial_accounts_user_id_idx").on(table.userId),
    index("financial_accounts_connection_id_idx").on(table.connectionId),
  ],
);

export const csvImportPresets = pgTable(
  "csv_import_presets",
  {
    id: newId(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    dateColumn: text("date_column").notNull(),
    descriptionColumn: text("description_column").notNull(),
    amountColumn: text("amount_column"),
    debitColumn: text("debit_column"),
    creditColumn: text("credit_column"),
    dateFormat: text("date_format"),
    invertSign: boolean("invert_sign").notNull().default(false),
    defaultAccountId: text("default_account_id").references(
      () => financialAccounts.id,
      { onDelete: "set null" },
    ),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("csv_import_presets_user_name_unique").on(
      table.userId,
      table.name,
    ),
    index("csv_import_presets_user_id_idx").on(table.userId),
  ],
);

export const categories = pgTable(
  "categories",
  {
    id: newId(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    parentId: text("parent_id").references((): AnyPgColumn => categories.id, {
      onDelete: "set null",
    }),
    name: text("name").notNull(),
    kind: categoryKindEnum("kind").notNull(),
    budgetMonthlyMinor: bigint("budget_monthly_minor", {
      mode: "bigint",
    }),
    rollover: boolean("rollover").notNull().default(false),
    isEssential: boolean("is_essential").notNull().default(false),
    colorToken: text("color_token"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    index("categories_user_id_idx").on(table.userId),
    uniqueIndex("categories_user_name_unique").on(table.userId, table.name),
    index("categories_parent_id_idx").on(table.parentId),
  ],
);

export const transactions = pgTable(
  "transactions",
  {
    id: newId(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    connectionId: text("connection_id")
      .notNull()
      .references(() => bankConnections.id, { onDelete: "cascade" }),
    accountId: text("account_id")
      .notNull()
      .references(() => financialAccounts.id, { onDelete: "cascade" }),
    externalId: text("external_id"),
    pendingTransactionId: text("pending_transaction_id"),
    amountMinor: bigint("amount_minor", { mode: "bigint" }).notNull(),
    currency: text("currency").notNull().default("INR"),
    authorizedDate: date("authorized_date", { mode: "string" }),
    postedDate: date("posted_date", { mode: "string" }),
    rawMerchantName: text("raw_merchant_name"),
    cleanMerchantName: text("clean_merchant_name"),
    categoryId: text("category_id").references(() => categories.id, {
      onDelete: "set null",
    }),
    status: transactionStatusEnum("status").notNull().default("posted"),
    isReviewed: boolean("is_reviewed").notNull().default(false),
    isExcludedFromCashflow: boolean("is_excluded_from_cashflow")
      .notNull()
      .default(false),
    transferPairId: text("transfer_pair_id").references(
      (): AnyPgColumn => transactions.id,
      { onDelete: "set null" },
    ),
    refundOfTransactionId: text("refund_of_transaction_id").references(
      (): AnyPgColumn => transactions.id,
      { onDelete: "set null" },
    ),
    notes: text("notes"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    index("transactions_user_id_idx").on(table.userId),
    index("transactions_account_posted_date_idx").on(
      table.accountId,
      table.postedDate,
    ),
    index("transactions_user_posted_date_idx").on(
      table.userId,
      table.postedDate,
    ),
    index("transactions_category_posted_date_idx").on(
      table.categoryId,
      table.postedDate,
    ),
    index("transactions_transfer_pair_idx").on(table.transferPairId),
    uniqueIndex("transactions_connection_external_unique").on(
      table.connectionId,
      table.externalId,
    ),
  ],
);

export const transactionSplits = pgTable(
  "transaction_splits",
  {
    id: newId(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    transactionId: text("transaction_id")
      .notNull()
      .references(() => transactions.id, { onDelete: "cascade" }),
    categoryId: text("category_id").references(() => categories.id, {
      onDelete: "set null",
    }),
    amountMinor: bigint("amount_minor", { mode: "bigint" }).notNull(),
    notes: text("notes"),
    createdAt: createdAt(),
  },
  (table) => [
    index("transaction_splits_user_id_idx").on(table.userId),
    index("transaction_splits_transaction_id_idx").on(table.transactionId),
  ],
);

export const merchantRules = pgTable(
  "merchant_rules",
  {
    id: newId(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    matchPattern: text("match_pattern").notNull(),
    matchType: merchantMatchTypeEnum("match_type").notNull(),
    minAmountMinor: bigint("min_amount_minor", { mode: "bigint" }),
    maxAmountMinor: bigint("max_amount_minor", { mode: "bigint" }),
    assignMerchantName: text("assign_merchant_name"),
    assignCategoryId: text("assign_category_id").references(
      () => categories.id,
      { onDelete: "set null" },
    ),
    excludeFromCashflow: boolean("exclude_from_cashflow")
      .notNull()
      .default(false),
    priority: integer("priority").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    index("merchant_rules_user_id_idx").on(table.userId),
    index("merchant_rules_user_priority_idx").on(table.userId, table.priority),
  ],
);

export const recurringSeries = pgTable(
  "recurring_series",
  {
    id: newId(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    merchantKey: text("merchant_key").notNull(),
    cadence: recurringCadenceEnum("cadence").notNull(),
    expectedAmountMinor: bigint("expected_amount_minor", {
      mode: "bigint",
    }).notNull(),
    previousAmountMinor: bigint("previous_amount_minor", {
      mode: "bigint",
    }),
    nextDueDate: date("next_due_date", { mode: "string" }),
    priceChangeFlag: boolean("price_change_flag").notNull().default(false),
    accountId: text("account_id").references(() => financialAccounts.id, {
      onDelete: "set null",
    }),
    categoryId: text("category_id").references(() => categories.id, {
      onDelete: "set null",
    }),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    index("recurring_series_user_id_idx").on(table.userId),
    uniqueIndex("recurring_series_user_merchant_unique").on(
      table.userId,
      table.merchantKey,
    ),
  ],
);

export const syncLogs = pgTable(
  "sync_logs",
  {
    id: newId(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    connectionId: text("connection_id")
      .notNull()
      .references(() => bankConnections.id, { onDelete: "cascade" }),
    startedAt: timestamp("started_at", {
      withTimezone: true,
      mode: "date",
    })
      .notNull()
      .defaultNow(),
    finishedAt: timestamp("finished_at", {
      withTimezone: true,
      mode: "date",
    }),
    addedCount: integer("added_count").notNull().default(0),
    modifiedCount: integer("modified_count").notNull().default(0),
    removedCount: integer("removed_count").notNull().default(0),
    status: syncLogStatusEnum("status").notNull().default("running"),
    errorMessage: text("error_message"),
  },
  (table) => [
    index("sync_logs_user_id_idx").on(table.userId),
    index("sync_logs_connection_started_at_idx").on(
      table.connectionId,
      table.startedAt,
    ),
  ],
);

type AnyPgColumn = import("drizzle-orm/pg-core").AnyPgColumn;
