# Finance Ledger

A private, multi-user finance ledger built with Next.js 16, React, TypeScript, Neon Postgres, Drizzle ORM, Better Auth, and Tailwind CSS.

## Features

- **Overview** — cash-flow summary, spending pace, category totals, and review queue.
- **Transactions** — search, review, categorize, split, exclude, pair transfers, and link refunds.
- **Cash Flow** — monthly income, net expenses, and category budgets.
- **Recurring** — upcoming and detected recurring payments.
- **Accounts & Rules** — bank connections, account visibility, merchant rules, and CSV import.
- **Settings** — default currency, full-ledger CSV backup, saved import presets, password change, and account deletion.
- **CSV presets & export** — reusable column/date/sign/account mappings and spreadsheet-safe full-ledger export.
- **Optional Plaid adapter** — link and sync accounts when Plaid credentials are configured; CSV import works without them.

## Architecture and invariants

- Money is stored and calculated as signed PostgreSQL `bigint` minor units. Negative values are outflows; positive values are inflows or refunds. Decimal CSV amounts are rendered from integer arithmetic, never binary floating-point conversion.
- Internal transfers are paired and excluded from cash-flow totals; refunds net against their original expense category.
- Neon uses the HTTP driver. Grouped writes use `db.batch()`; `db.transaction()` is unsupported.
- Every finance read and write is scoped to the verified Better Auth `session.user.id`. The server-side `requireSession()` returns `401` for unauthenticated API requests. `src/proxy.ts` guards app pages; protected server pages also verify the session.
- Plaid access tokens are encrypted with AES-256-GCM using `TOKEN_ENCRYPTION_KEY` and are never returned to client code.
- Better Auth trusted origins include only configured app and exact Vercel deployment origins. Wildcard Vercel origins are not trusted.
- Currency defaults to INR, while transaction and account rows retain their stored currency.

## Database tables

| PostgreSQL table | Purpose |
| --- | --- |
| `user`, `session`, `account`, `verification` | Better Auth users, sessions, provider credentials, and verification tokens |
| `user_preferences` | Per-user default currency |
| `institutions`, `bank_connections` | Financial institutions and Plaid/CSV/demo connections |
| `financial_accounts` | User-owned accounts, balances, and currencies |
| `categories` | User-owned income, expense, and transfer categories |
| `transactions` | Signed ledger entries, review state, transfers, and refunds |
| `transaction_splits` | Per-transaction category allocations |
| `merchant_rules` | User-owned merchant matching and automation rules |
| `recurring_series` | Detected recurring payments |
| `sync_logs` | Per-user provider synchronization results |
| `csv_import_presets` | Reusable user-owned CSV column and import settings |

Finance tables reference `user` with cascading deletes. CSV presets optionally reference a financial account with `ON DELETE SET NULL`.

## Application routes

Pages: `/`, `/transactions`, `/cash-flow`, `/recurring`, `/accounts`, `/settings`, `/login`, `/signup`, `/forgot-password`, and `/reset-password`.

API endpoints:

- `/api/auth/[...all]`, `/api/preferences`
- `/api/accounts`, `/api/accounts/[id]`, `/api/categories/[id]`
- `/api/transactions/[id]`, `/api/transactions/[id]/splits`
- `/api/recurring/[id]`, `/api/rules`, `/api/rules/[id]`, `/api/rules/backfill`
- `/api/imports/csv`, `/api/imports/presets`, `/api/imports/presets/[id]`, `/api/export/csv`
- `/api/onboarding/demo`
- `/api/plaid/link-token`, `/api/plaid/exchange`, `/api/plaid/sync`, `/api/webhooks/plaid`

Password reset is handled by Better Auth. Reset email delivery uses Resend only when both `RESEND_API_KEY` and `EMAIL_FROM` are configured.

## Environment variables

| Name | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Yes | Neon Postgres connection string |
| `BETTER_AUTH_SECRET` | Yes | Better Auth signing and encryption secret |
| `BETTER_AUTH_URL` | Yes | Canonical Better Auth application URL |
| `TOKEN_ENCRYPTION_KEY` | Yes for Plaid token encryption | 32-byte AES-256-GCM key, encoded as 64 hex characters or base64 |
| `BETTER_AUTH_TRUSTED_ORIGINS` | Optional | Comma-separated additional exact HTTP(S) origins |
| `PLAID_CLIENT_ID` | Optional | Plaid client ID; required with `PLAID_SECRET` to enable linking |
| `PLAID_SECRET` | Optional | Plaid secret |
| `PLAID_ENV` | Optional | Plaid environment (`sandbox` by default, or `production`) |
| `RESEND_API_KEY` | Optional | Resend API key for password reset email |
| `EMAIL_FROM` | Optional | Verified sender address for reset email |
| `VERCEL_URL` | Vercel-provided | Current deployment host |
| `VERCEL_BRANCH_URL` | Vercel-provided | Branch deployment host |
| `VERCEL_PROJECT_PRODUCTION_URL` | Vercel-provided | Production deployment host |

Do not commit `.env.local` or real credentials. Plaid and email variables may be omitted; their features show configuration status instead of using fake integrations.

## Local setup

1. Install Node.js and dependencies:

   ```sh
   npm install
   ```

2. Create `.env.local` with the required local values. Obtain a Neon development database URL, a strong Better Auth secret, and a 32-byte token encryption key. Do not copy production credentials into a local environment.
3. Apply the Drizzle schema and optionally seed the demo ledger:

   ```sh
   npx drizzle-kit push
   npx tsx src/db/seed.ts
   ```

4. Start the app:

   ```sh
   npm run dev
   ```

The seed command creates/uses a local demo user and is optional.

## Verification

```sh
npx tsc --noEmit
npm test
npm run lint
npm run build
```

The npm scripts are `dev`, `build`, `start`, `lint`, and `test`.

## Vercel deployment

Set the required environment variables in the Vercel project. Vercel deployment host variables are included as exact trusted origins; configure `BETTER_AUTH_TRUSTED_ORIGINS` for any additional explicit origins. Never add a wildcard such as `https://*.vercel.app`.

Use a separate Neon development branch for previews and schema work. Review schema changes and back up production before applying `drizzle-kit push` to the production database. The INR currency-default changes affect future inserts only; adding `user_preferences` and `csv_import_presets` does not rewrite existing ledger rows.
