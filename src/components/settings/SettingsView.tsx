"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { authClient } from "@/lib/auth-client";
import {
  isSupportedCurrency,
  SUPPORTED_CURRENCIES,
  type SupportedCurrency,
} from "@/lib/finance/currency";
import { useSetDefaultCurrency } from "@/components/ui/Money";

interface CsvPreset {
  id: string;
  name: string;
  dateColumn: string;
  descriptionColumn: string;
}

function errorFrom(value: unknown, fallback: string): string {
  return typeof value === "object" &&
    value !== null &&
    "error" in value &&
    typeof value.error === "string"
    ? value.error
    : fallback;
}

function parsePresets(value: unknown): CsvPreset[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) =>
    typeof item === "object" &&
    item !== null &&
    "id" in item &&
    typeof item.id === "string" &&
    "name" in item &&
    typeof item.name === "string" &&
    "dateColumn" in item &&
    typeof item.dateColumn === "string" &&
    "descriptionColumn" in item &&
    typeof item.descriptionColumn === "string"
      ? [{
          id: item.id,
          name: item.name,
          dateColumn: item.dateColumn,
          descriptionColumn: item.descriptionColumn,
        }]
      : [],
  );
}

export function SettingsView({
  initialCurrency,
}: {
  initialCurrency: string;
}) {
  const router = useRouter();
  const setDefaultCurrency = useSetDefaultCurrency();
  const [currency, setCurrency] = useState<SupportedCurrency>(
    isSupportedCurrency(initialCurrency) ? initialCurrency : "INR",
  );
  const [presets, setPresets] = useState<CsvPreset[]>([]);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [revokeOtherSessions, setRevokeOtherSessions] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState("");
  const [deletePassword, setDeletePassword] = useState("");
  const [message, setMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [isWorking, setIsWorking] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadPresets() {
      const response = await fetch("/api/imports/presets");
      const value: unknown = await response.json();
      if (!response.ok) throw new Error(errorFrom(value, "CSV presets could not be loaded."));
      if (active) setPresets(parsePresets(value));
    }
    void loadPresets().catch((error: unknown) => {
      if (active) {
        setErrorMessage(
          error instanceof Error ? error.message : "CSV presets could not be loaded.",
        );
      }
    });
    return () => {
      active = false;
    };
  }, []);

  async function saveCurrency(nextCurrency: string) {
    if (!isSupportedCurrency(nextCurrency)) return;
    setErrorMessage("");
    setMessage("");
    setIsWorking(true);
    try {
      const response = await fetch("/api/preferences", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ defaultCurrency: nextCurrency }),
      });
      const value: unknown = await response.json();
      if (!response.ok) throw new Error(errorFrom(value, "Currency preference could not be saved."));
      setCurrency(nextCurrency);
      setDefaultCurrency(nextCurrency);
      setMessage("Default currency saved.");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Currency preference could not be saved.");
    } finally {
      setIsWorking(false);
    }
  }

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage("");
    setMessage("");
    if (newPassword !== confirmPassword) {
      setErrorMessage("The new passwords do not match.");
      return;
    }
    setIsWorking(true);
    try {
      const result = await authClient.changePassword({
        currentPassword,
        newPassword,
        revokeOtherSessions,
      });
      if (result.error) throw new Error(result.error.message ?? "Password could not be changed.");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setMessage("Password changed.");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Password could not be changed.");
    } finally {
      setIsWorking(false);
    }
  }

  async function deletePreset(id: string) {
    setErrorMessage("");
    setMessage("");
    try {
      const response = await fetch(`/api/imports/presets/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const value: unknown = await response.json();
      if (!response.ok) throw new Error(errorFrom(value, "Preset could not be deleted."));
      setPresets(presets.filter((preset) => preset.id !== id));
      setMessage("CSV preset deleted.");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Preset could not be deleted.");
    }
  }

  async function deleteAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (deleteConfirmation !== "DELETE") {
      setErrorMessage("Type DELETE to confirm account deletion.");
      return;
    }
    setErrorMessage("");
    setIsWorking(true);
    try {
      const result = await authClient.deleteUser({ password: deletePassword });
      if (result.error) throw new Error(result.error.message ?? "Account could not be deleted.");
      router.replace("/login");
      router.refresh();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Account could not be deleted.");
    } finally {
      setIsWorking(false);
    }
  }

  return (
    <div className="mx-auto max-w-[960px] space-y-5 px-5 py-6 lg:px-8">
      <header>
        <h1 className="text-2xl font-semibold tracking-[-0.02em]">Settings</h1>
        <p className="mt-1 text-sm text-secondary">Preferences, backups, and account security.</p>
      </header>

      <section className="rounded-lg border border-hairline bg-surface p-5">
        <h2 className="text-sm font-semibold tracking-[-0.02em]">Preferences</h2>
        <label className="mt-4 block max-w-xs space-y-1.5 text-sm text-secondary">
          Default currency
          <select
            className="h-10 w-full rounded-md border border-hairline bg-canvas px-3 text-primary"
            disabled={isWorking}
            onChange={(event) => void saveCurrency(event.target.value)}
            value={currency}
          >
            {SUPPORTED_CURRENCIES.map((value) => (
              <option key={value} value={value}>{value}</option>
            ))}
          </select>
        </label>
      </section>

      <section className="rounded-lg border border-hairline bg-surface p-5">
        <h2 className="text-sm font-semibold tracking-[-0.02em]">Backups</h2>
        <p className="mt-1 text-sm text-secondary">Download a complete ledger export as RFC 4180 CSV.</p>
        <a
          className="mt-4 inline-flex h-9 items-center rounded-md border border-hairline px-3 text-sm text-secondary hover:bg-subtle"
          href="/api/export/csv"
        >
          Export Full Ledger (CSV)
        </a>
      </section>

      <section className="rounded-lg border border-hairline bg-surface p-5">
        <h2 className="text-sm font-semibold tracking-[-0.02em]">Saved CSV Presets</h2>
        {presets.length === 0 ? (
          <p className="mt-3 text-sm text-muted">No saved CSV presets.</p>
        ) : (
          <ul className="mt-3 divide-y divide-hairline">
            {presets.map((preset) => (
              <li className="flex items-center gap-3 py-3" key={preset.id}>
                <span className="min-w-0 flex-1 truncate text-sm">
                  {preset.name}
                  <span className="ml-2 text-xs text-muted">
                    {preset.dateColumn} · {preset.descriptionColumn}
                  </span>
                </span>
                <button
                  className="text-xs text-negative underline underline-offset-2"
                  onClick={() => void deletePreset(preset.id)}
                  type="button"
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-lg border border-hairline bg-surface p-5">
        <h2 className="text-sm font-semibold tracking-[-0.02em]">Change Password</h2>
        <form className="mt-4 grid max-w-md gap-3" onSubmit={(event) => void changePassword(event)}>
          <label className="space-y-1 text-xs text-secondary">
            Current password
            <input
              autoComplete="current-password"
              className="h-10 w-full rounded-md border border-hairline bg-canvas px-3 text-sm text-primary"
              onChange={(event) => setCurrentPassword(event.target.value)}
              required
              type="password"
              value={currentPassword}
            />
          </label>
          <label className="space-y-1 text-xs text-secondary">
            New password
            <input
              autoComplete="new-password"
              className="h-10 w-full rounded-md border border-hairline bg-canvas px-3 text-sm text-primary"
              minLength={8}
              onChange={(event) => setNewPassword(event.target.value)}
              required
              type="password"
              value={newPassword}
            />
          </label>
          <label className="space-y-1 text-xs text-secondary">
            Confirm new password
            <input
              autoComplete="new-password"
              className="h-10 w-full rounded-md border border-hairline bg-canvas px-3 text-sm text-primary"
              minLength={8}
              onChange={(event) => setConfirmPassword(event.target.value)}
              required
              type="password"
              value={confirmPassword}
            />
          </label>
          <label className="flex items-center gap-2 text-xs text-secondary">
            <input
              checked={revokeOtherSessions}
              onChange={(event) => setRevokeOtherSessions(event.target.checked)}
              type="checkbox"
            />
            Sign out other sessions
          </label>
          <button
            className="h-9 w-fit rounded-md bg-accent px-3 text-sm font-medium text-surface disabled:opacity-50"
            disabled={isWorking}
            type="submit"
          >
            Change password
          </button>
        </form>
      </section>

      <section className="rounded-lg border border-negative bg-surface p-5">
        <h2 className="text-sm font-semibold text-negative">Delete Account</h2>
        <p className="mt-1 text-sm text-secondary">
          This permanently removes your account and its finance data.
        </p>
        <form className="mt-4 grid max-w-md gap-3" onSubmit={(event) => void deleteAccount(event)}>
          <label className="space-y-1 text-xs text-secondary">
            Type DELETE to confirm
            <input
              autoComplete="off"
              className="h-10 w-full rounded-md border border-hairline bg-canvas px-3 text-sm text-primary"
              onChange={(event) => setDeleteConfirmation(event.target.value)}
              required
              value={deleteConfirmation}
            />
          </label>
          <label className="space-y-1 text-xs text-secondary">
            Current password
            <input
              autoComplete="current-password"
              className="h-10 w-full rounded-md border border-hairline bg-canvas px-3 text-sm text-primary"
              onChange={(event) => setDeletePassword(event.target.value)}
              required
              type="password"
              value={deletePassword}
            />
          </label>
          <button
            className="h-9 w-fit rounded-md border border-negative px-3 text-sm text-negative disabled:opacity-50"
            disabled={isWorking || deleteConfirmation !== "DELETE"}
            type="submit"
          >
            Delete account permanently
          </button>
        </form>
      </section>

      {errorMessage ? (
        <p aria-live="polite" className="rounded-md border border-negative bg-negative-soft px-3 py-2 text-sm text-negative" role="alert">
          {errorMessage}
        </p>
      ) : null}
      {message ? (
        <p aria-live="polite" className="text-sm text-secondary" role="status">{message}</p>
      ) : null}
    </div>
  );
}
