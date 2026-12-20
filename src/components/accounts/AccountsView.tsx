"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { useShellActions } from "@/components/shell/AppShell";
import { Money } from "@/components/ui/Money";

export interface AccountRow {
  id: string;
  name: string;
  type: "checking" | "savings" | "credit" | "cash";
  currentBalanceMinor: string;
  availableBalanceMinor: string;
  currency: string;
  isHidden: boolean;
}

export interface ConnectionRow {
  id: string;
  provider: "plaid" | "csv" | "demo";
  status: "healthy" | "reauth_required" | "error";
  lastSyncedAt: string | null;
  institutionName: string;
}

interface RuleRow {
  id: string;
  matchPattern: string;
  matchType: "contains" | "exact" | "regex";
  assignCategoryId: string | null;
  assignMerchantName: string | null;
  excludeFromCashflow: boolean;
  priority: number;
}

interface CategoryOption {
  id: string;
  name: string;
}

function matchTypeFrom(value: string): RuleRow["matchType"] {
  if (value === "exact" || value === "regex") return value;
  return "contains";
}

function isRule(value: unknown): value is RuleRow {
  return (
    typeof value === "object" &&
    value !== null &&
    "id" in value &&
    typeof value.id === "string" &&
    "matchPattern" in value &&
    typeof value.matchPattern === "string" &&
    "matchType" in value &&
    (value.matchType === "contains" || value.matchType === "exact" || value.matchType === "regex") &&
    "assignCategoryId" in value &&
    (typeof value.assignCategoryId === "string" || value.assignCategoryId === null) &&
    "assignMerchantName" in value &&
    (typeof value.assignMerchantName === "string" || value.assignMerchantName === null) &&
    "excludeFromCashflow" in value &&
    typeof value.excludeFromCashflow === "boolean" &&
    "priority" in value &&
    typeof value.priority === "number"
  );
}

function errorFrom(value: unknown, fallback: string): string {
  return typeof value === "object" &&
    value !== null &&
    "error" in value &&
    typeof value.error === "string"
    ? value.error
    : fallback;
}

function statusLabel(status: ConnectionRow["status"]): string {
  if (status === "reauth_required") return "Reauthorization required";
  if (status === "error") return "Connection error";
  return "Connected";
}

export function AccountsView({
  accounts: initialAccounts,
  categories: initialCategories,
  connections,
  plaidConfigured,
}: {
  accounts: AccountRow[];
  categories: CategoryOption[];
  connections: ConnectionRow[];
  plaidConfigured: boolean;
}) {
  const router = useRouter();
  const actions = useShellActions();
  const [accounts, setAccounts] = useState(initialAccounts);
  const categories = initialCategories;
  const [rules, setRules] = useState<RuleRow[]>([]);
  const [rulePattern, setRulePattern] = useState("");
  const [ruleCategoryId, setRuleCategoryId] = useState("");
  const [ruleType, setRuleType] = useState<RuleRow["matchType"]>("contains");
  const [syncingId, setSyncingId] = useState("");
  const [isLoadingRules, setIsLoadingRules] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [backfillCount, setBackfillCount] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const rulesResponse = await fetch("/api/rules");
        if (!rulesResponse.ok) throw new Error("Merchant rules could not be loaded.");
        const ruleData: unknown = await rulesResponse.json();
        if (!Array.isArray(ruleData)) throw new Error("Merchant rule data was invalid.");
        if (!active) return;
        setRules(ruleData.filter(isRule));
      } catch (error) {
        if (active) setErrorMessage(error instanceof Error ? error.message : "Merchant rules could not be loaded.");
      } finally {
        if (active) setIsLoadingRules(false);
      }
    }
    void load();
    return () => { active = false; };
  }, []);

  async function sync(connection: ConnectionRow) {
    setSyncingId(connection.id);
    setErrorMessage("");
    setStatusMessage("");
    try {
      const response = await fetch("/api/plaid/sync", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ connectionId: connection.id }),
      });
      const body: unknown = await response.json();
      if (!response.ok) throw new Error(errorFrom(body, "Account sync failed."));
      setStatusMessage(`${connection.institutionName} synchronized.`);
      router.refresh();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Account sync failed.");
    } finally {
      setSyncingId("");
    }
  }

  async function toggleHidden(account: AccountRow) {
    setErrorMessage("");
    try {
      const response = await fetch(`/api/accounts/${encodeURIComponent(account.id)}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ isHidden: !account.isHidden }),
      });
      const body: unknown = await response.json();
      if (!response.ok) throw new Error(errorFrom(body, "Account visibility could not be changed."));
      setAccounts(accounts.map((item) => item.id === account.id ? { ...item, isHidden: !item.isHidden } : item));
      router.refresh();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Account visibility could not be changed.");
    }
  }

  async function saveRule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage("");
    try {
      const response = await fetch("/api/rules", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          matchPattern: rulePattern.trim(),
          matchType: ruleType,
          assignCategoryId: ruleCategoryId || null,
        }),
      });
      const body: unknown = await response.json();
      if (!response.ok) throw new Error(errorFrom(body, "Merchant rule could not be created."));
      const refresh = await fetch("/api/rules");
      const value: unknown = await refresh.json();
      if (!refresh.ok || !Array.isArray(value)) throw new Error("The new rule was saved but the list could not be refreshed.");
      setRules(value.filter(isRule));
      setRulePattern("");
      setStatusMessage("Merchant rule created.");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Merchant rule could not be created.");
    }
  }

  async function updateRule(rule: RuleRow) {
    setErrorMessage("");
    try {
      const response = await fetch(`/api/rules/${encodeURIComponent(rule.id)}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          matchPattern: rule.matchPattern,
          matchType: rule.matchType,
          assignCategoryId: rule.assignCategoryId,
          assignMerchantName: rule.assignMerchantName,
          excludeFromCashflow: rule.excludeFromCashflow,
          priority: rule.priority,
        }),
      });
      const body: unknown = await response.json();
      if (!response.ok) throw new Error(errorFrom(body, "Merchant rule could not be updated."));
      setStatusMessage("Merchant rule updated.");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Merchant rule could not be updated.");
    }
  }

  async function deleteRule(id: string) {
    setErrorMessage("");
    try {
      const response = await fetch(`/api/rules/${encodeURIComponent(id)}`, { method: "DELETE" });
      const body: unknown = await response.json();
      if (!response.ok) throw new Error(errorFrom(body, "Merchant rule could not be deleted."));
      setRules(rules.filter((rule) => rule.id !== id));
      setStatusMessage("Merchant rule deleted.");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Merchant rule could not be deleted.");
    }
  }

  async function runBackfill() {
    setErrorMessage("");
    setStatusMessage("");
    setBackfillCount(null);
    try {
      const response = await fetch("/api/rules/backfill", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      });
      const body: unknown = await response.json();
      if (!response.ok) throw new Error(errorFrom(body, "Rule backfill failed."));
      if (typeof body !== "object" || body === null || !("matchedCount" in body) || typeof body.matchedCount !== "number") {
        throw new Error("The rule backfill response was invalid.");
      }
      setBackfillCount(body.matchedCount);
      router.refresh();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Rule backfill failed.");
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.02em]">Accounts &amp; Rules</h1>
          <p className="mt-1 text-sm text-secondary">Manage connections, account visibility, and merchant automation.</p>
        </div>
        <div className="flex gap-2">
          <button className="h-9 rounded-md border border-hairline px-3 text-sm text-secondary hover:bg-subtle" onClick={actions.openImport} type="button">Import CSV</button>
          <a className="inline-flex h-9 items-center rounded-md border border-hairline px-3 text-sm text-secondary hover:bg-subtle" href="/api/export/csv">Export CSV</a>
          <button className="h-9 rounded-md bg-accent px-3 text-sm font-medium text-surface" onClick={() => void actions.connectBank()} type="button">Connect Bank</button>
        </div>
      </div>

      <section className="overflow-hidden rounded-lg border border-hairline bg-surface">
        <div className="flex h-12 items-center justify-between border-b border-hairline px-4">
          <h2 className="text-sm font-semibold tracking-[-0.02em]">Bank connections</h2>
          <span className="text-xs text-muted">{connections.length} connection{connections.length === 1 ? "" : "s"}</span>
        </div>
        {!plaidConfigured ? (
          <p className="border-b border-hairline bg-subtle px-4 py-3 text-xs text-secondary">
            Plaid sandbox keys are not configured. Bank linking and sync are unavailable; CSV import remains available.
          </p>
        ) : null}
        {connections.length === 0 ? (
          <p className="px-4 py-6 text-sm text-muted">No bank connections yet. Connect a bank or import a CSV.</p>
        ) : (
          <ul className="divide-y divide-hairline">
            {connections.map((connection) => (
              <li className="flex flex-wrap items-center gap-3 px-4 py-3" key={connection.id}>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{connection.institutionName}</p>
                  <p className="mt-1 text-xs text-muted">
                    {connection.provider.toUpperCase()} · Last synced{" "}
                    <span className="tabular-nums lining-nums">
                      {connection.lastSyncedAt ? new Date(connection.lastSyncedAt).toLocaleString() : "Never"}
                    </span>
                  </p>
                </div>
                <span className={`rounded-md border px-2 py-1 text-[11px] ${
                  connection.status === "healthy"
                    ? "border-hairline text-secondary"
                    : "border-warning bg-warning-soft text-warning"
                }`}>
                  {statusLabel(connection.status)}
                </span>
                {connection.provider === "plaid" ? (
                  <button
                    className="h-8 rounded-md border border-hairline px-3 text-xs text-secondary hover:bg-subtle disabled:opacity-50"
                    disabled={!plaidConfigured || syncingId === connection.id}
                    onClick={() => void sync(connection)}
                    type="button"
                  >
                    {syncingId === connection.id ? "Syncing..." : "Sync"}
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="overflow-hidden rounded-lg border border-hairline bg-surface">
        <div className="flex h-12 items-center justify-between border-b border-hairline px-4">
          <h2 className="text-sm font-semibold tracking-[-0.02em]">Financial accounts</h2>
          <span className="text-xs text-muted">{accounts.length} account{accounts.length === 1 ? "" : "s"}</span>
        </div>
        {accounts.length === 0 ? (
          <p className="px-4 py-6 text-sm text-muted">Accounts appear here after importing or connecting financial data.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px]">
              <thead>
                <tr className="h-10 border-b border-hairline text-left text-[11px] font-medium uppercase tracking-wide text-muted">
                  <th className="px-4">Account</th><th className="px-3">Type</th>
                  <th className="px-3 text-right">Balance</th><th className="px-3 text-right">Available</th>
                  <th className="px-4 text-right">Hidden</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {accounts.map((account) => (
                  <tr className={`h-11 text-sm ${account.isHidden ? "text-muted" : ""}`} key={account.id}>
                    <td className="px-4 font-medium">{account.name}</td>
                    <td className="px-3 capitalize text-secondary">{account.type}</td>
                    <td className="px-3 text-right"><Money amountMinor={BigInt(account.currentBalanceMinor)} currency={account.currency} className="text-secondary" /></td>
                    <td className="px-3 text-right"><Money amountMinor={BigInt(account.availableBalanceMinor)} currency={account.currency} className="text-secondary" /></td>
                    <td className="px-4 text-right">
                      <input aria-label={`${account.name} hidden`} checked={account.isHidden} onChange={() => void toggleHidden(account)} type="checkbox" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="overflow-hidden rounded-lg border border-hairline bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold tracking-[-0.02em]">Merchant rules</h2>
            <p className="mt-1 text-xs text-muted">Match descriptions to categories and clean names automatically.</p>
          </div>
          <button className="h-8 rounded-md border border-hairline px-3 text-xs text-secondary hover:bg-subtle" onClick={() => void runBackfill()} type="button">Run backfill now</button>
        </div>
        {backfillCount !== null ? <p className="border-b border-hairline px-4 py-2 text-xs text-secondary" role="status">{backfillCount} transaction{backfillCount === 1 ? "" : "s"} updated.</p> : null}
        {isLoadingRules ? (
          <p className="px-4 py-6 text-sm text-muted">Loading merchant rules...</p>
        ) : rules.length === 0 ? (
          <p className="px-4 py-6 text-sm text-muted">No merchant rules yet.</p>
        ) : (
          <div className="divide-y divide-hairline">
            {rules.map((rule) => (
              <div className="grid gap-3 px-4 py-3 lg:grid-cols-[minmax(160px,1fr)_120px_minmax(160px,1fr)_auto]" key={rule.id}>
                <input aria-label="Match pattern" className="h-9 rounded-md border border-hairline bg-canvas px-2 text-sm" onChange={(event) => setRules(rules.map((item) => item.id === rule.id ? { ...item, matchPattern: event.target.value } : item))} value={rule.matchPattern} />
                <select aria-label="Match type" className="h-9 rounded-md border border-hairline bg-canvas px-2 text-xs" onChange={(event) => setRules(rules.map((item) => item.id === rule.id ? { ...item, matchType: matchTypeFrom(event.target.value) } : item))} value={rule.matchType}>
                  <option value="contains">Contains</option><option value="exact">Exact</option><option value="regex">Regex</option>
                </select>
                <select aria-label="Assigned category" className="h-9 rounded-md border border-hairline bg-canvas px-2 text-xs" onChange={(event) => setRules(rules.map((item) => item.id === rule.id ? { ...item, assignCategoryId: event.target.value || null } : item))} value={rule.assignCategoryId ?? ""}>
                  <option value="">No category</option>
                  {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                </select>
                <div className="flex items-center justify-end gap-3">
                  <label className="flex items-center gap-1 text-[11px] text-secondary">
                    <input checked={rule.excludeFromCashflow} onChange={(event) => setRules(rules.map((item) => item.id === rule.id ? { ...item, excludeFromCashflow: event.target.checked } : item))} type="checkbox" />
                    Exclude
                  </label>
                  <button className="text-xs text-accent underline underline-offset-2" onClick={() => void updateRule(rule)} type="button">Save</button>
                  <button className="text-xs text-negative underline underline-offset-2" onClick={() => void deleteRule(rule.id)} type="button">Delete</button>
                </div>
              </div>
            ))}
          </div>
        )}
        <form className="grid gap-3 border-t border-hairline bg-canvas p-4 md:grid-cols-[minmax(150px,1fr)_120px_minmax(160px,1fr)_auto]" onSubmit={(event) => void saveRule(event)}>
          <input aria-label="New rule match pattern" className="h-9 rounded-md border border-hairline bg-surface px-2 text-sm" onChange={(event) => setRulePattern(event.target.value)} placeholder="Merchant contains..." required value={rulePattern} />
          <select aria-label="New rule match type" className="h-9 rounded-md border border-hairline bg-surface px-2 text-xs" onChange={(event) => setRuleType(matchTypeFrom(event.target.value))} value={ruleType}>
            <option value="contains">Contains</option><option value="exact">Exact</option><option value="regex">Regex</option>
          </select>
          <select aria-label="New rule category" className="h-9 rounded-md border border-hairline bg-surface px-2 text-xs" onChange={(event) => setRuleCategoryId(event.target.value)} value={ruleCategoryId}>
            <option value="">No category</option>
            {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
          </select>
          <button className="h-9 rounded-md bg-accent px-3 text-xs font-medium text-surface" type="submit">Add rule</button>
        </form>
      </section>

      {errorMessage ? <p aria-live="polite" className="text-sm text-negative" role="alert">{errorMessage}</p> : null}
      {statusMessage ? <p aria-live="polite" className="text-sm text-secondary" role="status">{statusMessage}</p> : null}
    </div>
  );
}
