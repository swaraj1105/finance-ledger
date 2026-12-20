# Personal Finance Ledger — Engineering & Design Rules

## Stack (Locked)
- Next.js 16.5.3 (App Router), React, TypeScript (`strict: true`, zero `any`, zero `@ts-ignore`)
- PostgreSQL (Neon HTTP driver via `src/db/index.ts`) + Drizzle ORM + Zod
- Auth: Self-hosted Better Auth (`better-auth`) using the Drizzle adapter against the same `src/db/schema.ts` tables (`/api/auth/[...all]`). Do NOT use Neon Managed Auth or legacy NextAuth/Auth.js.
- Bank sync: Plaid Node SDK (`plaid`) behind `src/lib/providers/types.ts` + CSV import adapter
- UI & tests: Tailwind CSS, TanStack Table v8, Recharts, lucide-react, Vitest

## Multi-User Isolation & Security (Non-Negotiable)
1. Real signup/login via email + password (`/signup`, `/login`). Unauthenticated visitors to dashboard pages redirect to `/login`; unauthenticated API requests return `401`.
2. Derive `userId` strictly from the verified Better Auth server session — NEVER trust a `userId` passed from the client body or query string.
3. Every finance table (`bankConnections`, `accounts`, `categories`, `transactions`, `transactionSplits`, `merchantRules`, `recurringSeries`, `syncLogs`) is owned by `userId`. Every read/write query filters by `userId`.
4. Background Plaid webhooks (`/api/webhooks/plaid`) resolve the owning connection and `userId` server-side via Plaid `item_id`.
5. New users start with default categories and an empty dashboard offering Connect Bank, Import CSV, or Load Demo Data (do not share one global sample ledger across users).
6. Encrypt Plaid `access_token` with AES-256-GCM (`src/lib/crypto.ts`, env `TOKEN_ENCRYPTION_KEY`). Never expose tokens to client components or API responses.

## Database & Accounting Invariants
1. Neon HTTP driver does NOT support `db.transaction()`. Use `db.batch()` when grouping atomic writes.
2. Never use floats for money. Store all amounts in PostgreSQL as `bigint` minor units (cents/paise).
3. Signed convention: negative `amountMinor` = outflow/spending (`-4599`), positive = inflow/income/refund (`+350000`). Flip Plaid's sign (Plaid returns positive for outflows) ONLY inside `src/lib/providers/plaid-provider.ts`.
4. Exclude internal transfers (`transferPairId !== null` or `isExcludedFromCashflow === true`) from income, expense, budget, and category totals.
5. Refunds assigned to an expense category reduce that category's net spend instead of inflating income.
6. Zero `// TODO` stubs and zero dead links. Demo/seed data and CSV imports must work with empty Plaid env vars.

## Visual Rules (No Generic AI Look)
Exact CSS variables in `src/app/globals.css`:
- Light (`:root`): `--bg-canvas: #FBFBFA`, `--bg-surface: #FFFFFF`, `--bg-subtle: #F4F3F0`, `--border-hairline: #E8E6E1`, `--text-primary: #171716`, `--text-secondary: #62605B`, `--text-muted: #8C8982`, `--accent-primary: #1E3A34`, `--positive: #166534`, `--positive-soft: #EDF7F0`, `--negative: #991B1B`, `--negative-soft: #FDF2F2`, `--warning: #92400E`, `--warning-soft: #FEF7EC`.
- Dark (`.dark`): `--bg-canvas: #111110`, `--bg-surface: #181817`, `--bg-subtle: #222220`, `--border-hairline: #2D2C29`, `--text-primary: #F5F4F0`, `--text-secondary: #A8A49B`, `--text-muted: #78746B`, `--accent-primary: #6BA092`.

Typography & Layout:
- `Geist` font via `next/font/google`, `tracking-[-0.02em]` on headings.
- `tabular-nums lining-nums` on every money figure, percentage, date, axis tick, and right-aligned numeric table column.
- `rounded-lg` (8px) panels, `rounded-md` (6px) buttons/inputs. Flat `1px` borders only.
- Fixed left sidebar `w-[220px]`, content max-width `max-w-[1280px]`, compact table rows `h-11`.

BANNED (Never Use):
- `bg-gradient-*`, `purple-*`, `indigo-*`, `violet-*`, `cyan-*`, neon glows, `backdrop-blur-*`, `shadow-lg`, `shadow-xl`, `shadow-2xl`, `rounded-2xl`, `rounded-3xl`.
- `<PieChart>` or donut charts.
- 4 floating KPI cards with circular tinted icon badges.
- Emojis in UI labels, external logo URLs (use 2-letter monogram circles), fake motivational copy ("Welcome back!").

## Next.js 16 Specific Rules
- Read `AGENTS.md` and `next.config.ts` in the repo root first if present.
- Inspect installed `better-auth` exports in `node_modules` before coding auth adapters/handlers so imports match the installed version.
- Next.js 16.5.3 has `Cache Components` and `Partial Prefetching` enabled; follow installed Next.js 16 APIs (including `proxy.ts` instead of deprecated `middleware.ts` if routing guards are needed) so `npm run build` passes cleanly.

## Always Verify Before Stopping
Run `npx tsc --noEmit`, `npx vitest run`, and `npm run lint` (plus `npm run build` for UI phases). Fix all errors before finishing.
