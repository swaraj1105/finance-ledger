"use client";

import { useShellActions } from "@/components/shell/AppShell";

export function EmptyStateActions({
  plaidConfigured,
}: {
  plaidConfigured: boolean;
}) {
  const actions = useShellActions();

  return (
    <div className="flex flex-wrap items-start gap-3">
      <button
        className="h-10 rounded-md border border-hairline px-4 text-sm text-secondary hover:bg-subtle"
        onClick={actions.openImport}
        type="button"
      >
        Import CSV
      </button>
      <div>
        <button
          className="h-10 rounded-md border border-hairline px-4 text-sm text-secondary hover:bg-subtle"
          onClick={() => void actions.connectBank()}
          type="button"
        >
          Connect Bank
        </button>
        {!plaidConfigured ? (
          <p className="mt-2 max-w-56 text-xs leading-5 text-muted">
            Plaid keys are empty. Bank linking needs PLAID_CLIENT_ID and
            PLAID_SECRET.
          </p>
        ) : null}
      </div>
    </div>
  );
}
