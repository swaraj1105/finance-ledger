"use client";

import { useRouter } from "next/navigation";
import { useShellActions } from "@/components/shell/AppShell";

interface AccountOption {
  id: string;
  name: string;
}

interface OverviewToolbarProps {
  month: string;
  accountId: string | null;
  accounts: AccountOption[];
  reviewCount: number;
}

function monthOffset(month: string, offset: number): string {
  const [year, value] = month.split("-").map(Number);
  const date = new Date(Date.UTC(year, value - 1 + offset, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function OverviewToolbar({
  month,
  accountId,
  accounts,
  reviewCount,
}: OverviewToolbarProps) {
  const router = useRouter();
  const actions = useShellActions();
  const [year, monthNumber] = month.split("-").map(Number);
  const label = new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, monthNumber - 1, 1)));

  function navigate(nextMonth: string, nextAccount = accountId) {
    const params = new URLSearchParams({ month: nextMonth });
    if (nextAccount) params.set("account", nextAccount);
    router.push(`/?${params.toString()}`);
  }

  return (
    <header className="flex h-14 items-center justify-between gap-3 overflow-x-auto border-b border-hairline bg-surface px-5 lg:px-8">
      <div className="flex shrink-0 items-center gap-2">
        <button
          aria-label="Previous month"
          className="flex size-8 items-center justify-center rounded-md border border-hairline text-secondary hover:bg-subtle"
          onClick={() => navigate(monthOffset(month, -1))}
          type="button"
        >
          ‹
        </button>
        <span className="min-w-32 text-sm font-medium tabular-nums lining-nums">
          {label}
        </span>
        <button
          aria-label="Next month"
          className="flex size-8 items-center justify-center rounded-md border border-hairline text-secondary hover:bg-subtle"
          onClick={() => navigate(monthOffset(month, 1))}
          type="button"
        >
          ›
        </button>
        <select
          aria-label="Filter by account"
          className="ml-2 h-8 max-w-44 rounded-md border border-hairline bg-surface px-2 text-xs text-secondary"
          onChange={(event) => navigate(month, event.target.value || null)}
          value={accountId ?? ""}
        >
          <option value="">All accounts</option>
          {accounts.map((account) => (
            <option key={account.id} value={account.id}>
              {account.name}
            </option>
          ))}
        </select>
        {reviewCount > 0 ? (
          <span className="rounded-md border border-warning bg-warning-soft px-2 py-1 text-xs text-warning">
            {reviewCount} to review
          </span>
        ) : null}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <button
          className="h-8 rounded-md border border-hairline px-3 text-xs text-secondary hover:bg-subtle"
          onClick={actions.openImport}
          type="button"
        >
          Import CSV
        </button>
        <button
          className="h-8 rounded-md bg-accent px-3 text-xs font-medium text-surface disabled:opacity-60"
          onClick={() => void actions.syncAccounts()}
          type="button"
        >
          Sync
        </button>
      </div>
    </header>
  );
}
