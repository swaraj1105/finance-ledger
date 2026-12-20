"use client";

import Script from "next/script";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { authClient } from "@/lib/auth-client";
import { ImportCsvDialog } from "@/components/shell/ImportCsvDialog";
import { DefaultCurrencyProvider } from "@/components/ui/Money";

interface Connection {
  id: string;
  provider: "plaid" | "csv" | "demo";
}

interface ShellActions {
  openImport: () => void;
  syncAccounts: () => Promise<void>;
  connectBank: () => Promise<void>;
}

interface AppShellProps {
  children: ReactNode;
  userEmail: string;
  connections: Connection[];
  plaidConfigured: boolean;
  defaultCurrency: string;
}

interface PlaidLinkOptions {
  token: string;
  onSuccess: (publicToken: string) => void;
  onExit: (error?: { error_message?: string } | null) => void;
}

declare global {
  interface Window {
    Plaid?: {
      create: (options: PlaidLinkOptions) => { open: () => void };
    };
  }
}

const ShellActionsContext = createContext<ShellActions | null>(null);

const navigation = [
  { label: "Overview", href: "/" },
  { label: "Transactions", href: "/transactions" },
  { label: "Cash Flow", href: "/cash-flow" },
  { label: "Recurring", href: "/recurring" },
  { label: "Accounts & Rules", href: "/accounts" },
] as const;

function errorFromBody(value: unknown): string {
  if (
    typeof value === "object" &&
    value !== null &&
    "error" in value &&
    typeof value.error === "string"
  ) {
    return value.error;
  }
  return "The request could not be completed.";
}

export function useShellActions() {
  const actions = useContext(ShellActionsContext);
  if (!actions) throw new Error("useShellActions must be used inside AppShell.");
  return actions;
}

export function AppShell({
  children,
  userEmail,
  connections,
  plaidConfigured,
  defaultCurrency: initialCurrency,
}: AppShellProps) {
  const router = useRouter();
  const pathname = usePathname();
  const paletteInput = useRef<HTMLInputElement>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState("");
  const [activeCommand, setActiveCommand] = useState(0);
  const [feedback, setFeedback] = useState("");
  const [isWorking, setIsWorking] = useState(false);
  const [defaultCurrency, setDefaultCurrency] = useState(initialCurrency);

  const actions = useMemo<ShellActions>(
    () => ({
      openImport: () => setImportOpen(true),
      syncAccounts: async () => {
        if (!plaidConfigured) {
          setFeedback(
            "Bank sync is temporarily unavailable. You can still import transactions by CSV.",
          );
          return;
        }
        const plaidConnections = connections.filter(
          (connection) => connection.provider === "plaid",
        );
        if (plaidConnections.length === 0) {
          setFeedback("No Plaid bank connections are linked yet.");
          return;
        }

        setIsWorking(true);
        setFeedback("Syncing bank accounts...");
        const results = await Promise.all(
          plaidConnections.map(async (connection) => {
            try {
              const response = await fetch("/api/plaid/sync", {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ connectionId: connection.id }),
              });
              const body: unknown = await response.json();
              if (!response.ok) throw new Error(errorFromBody(body));
              return { ok: true as const };
            } catch (error) {
              return {
                ok: false as const,
                message:
                  error instanceof Error ? error.message : "Bank sync failed.",
              };
            }
          }),
        );
        const failures = results.filter((result) => !result.ok);
        const succeeded = results.length - failures.length;
        setFeedback(
          failures.length === 0
            ? `Sync complete. ${succeeded} connection${succeeded === 1 ? "" : "s"} updated.`
            : `${succeeded} connection${succeeded === 1 ? "" : "s"} synced; ${failures
                .map((failure) => failure.message)
                .join(" ")}`,
        );
        setIsWorking(false);
        router.refresh();
      },
      connectBank: async () => {
        if (!plaidConfigured) {
          setFeedback(
            "Bank linking is temporarily unavailable. You can still import transactions by CSV.",
          );
          return;
        }
        if (!window.Plaid) {
          setFeedback("The secure bank-linking service is still loading.");
          return;
        }

        setIsWorking(true);
        setFeedback("");
        try {
          const response = await fetch("/api/plaid/link-token", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: "{}",
          });
          const body: unknown = await response.json();
          if (!response.ok) throw new Error(errorFromBody(body));
          if (
            typeof body !== "object" ||
            body === null ||
            !("linkToken" in body) ||
            typeof body.linkToken !== "string"
          ) {
            throw new Error("The bank-linking service returned an invalid token.");
          }
          const handler = window.Plaid.create({
            token: body.linkToken,
            onSuccess: async (publicToken) => {
              try {
                const exchangeResponse = await fetch("/api/plaid/exchange", {
                  method: "POST",
                  headers: { "content-type": "application/json" },
                  body: JSON.stringify({ publicToken }),
                });
                const exchangeBody: unknown = await exchangeResponse.json();
                if (!exchangeResponse.ok) {
                  throw new Error(errorFromBody(exchangeBody));
                }
                if (
                  typeof exchangeBody !== "object" ||
                  exchangeBody === null ||
                  !("connectionId" in exchangeBody) ||
                  typeof exchangeBody.connectionId !== "string"
                ) {
                  throw new Error("The bank connection response was invalid.");
                }
                setFeedback("Bank connected. Syncing transactions...");
                const syncResponse = await fetch("/api/plaid/sync", {
                  method: "POST",
                  headers: { "content-type": "application/json" },
                  body: JSON.stringify({
                    connectionId: exchangeBody.connectionId,
                  }),
                });
                const syncBody: unknown = await syncResponse.json();
                if (!syncResponse.ok) throw new Error(errorFromBody(syncBody));
                setFeedback("Bank connected and synchronized.");
                router.refresh();
              } catch (error) {
                setFeedback(
                  error instanceof Error
                    ? error.message
                    : "The bank connection could not be completed.",
                );
              }
            },
            onExit: (error) => {
              if (error?.error_message) setFeedback(error.error_message);
              setIsWorking(false);
            },
          });
          handler.open();
        } catch (error) {
          setFeedback(
            error instanceof Error ? error.message : "Bank connection failed.",
          );
        } finally {
          setIsWorking(false);
        }
      },
    }),
    [connections, plaidConfigured, router],
  );

  const commands = useMemo(
    () => [
      ...navigation.map((item) => ({
        label: item.label,
        detail: `Go to ${item.label}`,
        run: () => router.push(item.href),
      })),
      {
        label: "Import CSV",
        detail: "Import transactions from a file",
        run: () => actions.openImport(),
      },
      {
        label: "Sync accounts",
        detail: "Sync linked Plaid connections",
        run: () => void actions.syncAccounts(),
      },
      {
        label: "Connect bank",
        detail: "Link a new bank account",
        run: () => void actions.connectBank(),
      },
    ],
    [actions, router],
  );
  const filteredCommands = commands.filter((command) =>
    command.label.toLowerCase().includes(paletteQuery.trim().toLowerCase()),
  );

  useEffect(() => {
    function handleShortcut(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteQuery("");
        setActiveCommand(0);
        setPaletteOpen((current) => !current);
      } else if (event.key === "Escape") {
        setPaletteOpen(false);
      }
    }
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, []);

  useEffect(() => {
    if (paletteOpen) paletteInput.current?.focus();
  }, [paletteOpen]);

  function toggleTheme() {
    const root = document.documentElement;
    const isDark = root.classList.toggle("dark");
    window.localStorage.setItem("finance-ledger-theme", isDark ? "dark" : "light");
  }

  async function signOut() {
    setFeedback("");
    try {
      const result = await authClient.signOut();
      if (result.error) {
        setFeedback(result.error.message ?? "Sign out failed.");
        return;
      }
      router.replace("/login");
      router.refresh();
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : "Sign out failed.");
    }
  }

  function runCommand(index: number) {
    const command = filteredCommands[index];
    if (!command) return;
    setPaletteOpen(false);
    command.run();
  }

  return (
    <DefaultCurrencyProvider
      currency={defaultCurrency}
      onCurrencyChange={setDefaultCurrency}
    >
    <ShellActionsContext.Provider value={actions}>
      {plaidConfigured ? (
        <Script
          onLoad={() => setFeedback("")}
          src="https://cdn.plaid.com/link/v2/stable/link-initialize.js"
          strategy="lazyOnload"
        />
      ) : null}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-hairline bg-surface px-4 md:hidden">
        <Link className="flex items-center gap-2 text-sm font-semibold tracking-[-0.02em]" href="/">
          <span className="flex size-7 items-center justify-center rounded-md bg-accent text-xs text-surface">L</span>
          Ledger
        </Link>
        <button
          aria-expanded={mobileNavOpen}
          aria-label={mobileNavOpen ? "Close navigation" : "Open navigation"}
          className="rounded-md border border-hairline px-3 py-1.5 text-xs text-secondary hover:bg-subtle"
          onClick={() => setMobileNavOpen((open) => !open)}
          type="button"
        >
          {mobileNavOpen ? "Close" : "Menu"}
        </button>
      </header>
      {mobileNavOpen ? (
        <div className="border-b border-hairline bg-surface px-4 py-3 md:hidden">
          <nav aria-label="Mobile navigation" className="space-y-1">
            {navigation.map((item) => {
              const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
              return (
                <Link
                  aria-current={active ? "page" : undefined}
                  className={`block rounded-md px-3 py-2.5 text-sm ${active ? "bg-subtle font-medium text-primary" : "text-secondary hover:bg-subtle"}`}
                  href={item.href}
                  key={item.href}
                  onClick={() => setMobileNavOpen(false)}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
          <div className="mt-3 grid grid-cols-2 gap-2 border-t border-hairline pt-3">
            <button className="h-9 rounded-md border border-hairline text-xs text-secondary hover:bg-subtle disabled:opacity-60" disabled={isWorking} onClick={() => void actions.syncAccounts()} type="button">Sync</button>
            <button className="h-9 rounded-md border border-hairline text-xs text-secondary hover:bg-subtle" onClick={actions.openImport} type="button">Import CSV</button>
          </div>
          <div className="mt-3 flex items-center justify-between gap-3 border-t border-hairline pt-3">
            <button aria-label="Toggle light or dark theme" className="text-xs text-secondary hover:text-primary" onClick={toggleTheme} type="button">Theme</button>
            <Link className="text-xs text-secondary hover:text-primary" href="/settings" onClick={() => setMobileNavOpen(false)}>Settings</Link>
            <button className="text-xs text-secondary hover:text-primary" onClick={() => void signOut()} type="button">Sign out</button>
          </div>
          {feedback ? <p aria-live="polite" className="mt-3 text-xs leading-5 text-secondary" role="status">{feedback}</p> : null}
        </div>
      ) : null}
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-[220px] flex-col border-r border-hairline bg-surface md:flex">
        <div className="flex h-14 items-center border-b border-hairline px-5">
          <Link
            className="flex items-center gap-2 text-sm font-semibold tracking-[-0.02em]"
            href="/"
          >
            <span className="flex size-7 items-center justify-center rounded-md bg-accent text-xs text-surface">
              L
            </span>
            Ledger
          </Link>
        </div>
        <nav aria-label="Main navigation" className="flex-1 space-y-1 px-3 py-4">
          {navigation.map((item) => {
            const active =
              item.href === "/"
                ? pathname === "/"
                : pathname.startsWith(item.href);
            return (
              <Link
                aria-current={active ? "page" : undefined}
                className={`flex h-10 items-center rounded-md px-3 text-sm ${
                  active
                    ? "bg-subtle font-medium text-primary"
                    : "text-secondary hover:bg-subtle"
                }`}
                href={item.href}
                key={item.href}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="space-y-3 border-t border-hairline p-3">
          <div className="grid grid-cols-2 gap-2">
            <button
              className="h-9 rounded-md border border-hairline text-xs text-secondary hover:bg-subtle disabled:opacity-60"
              disabled={isWorking}
              onClick={() => void actions.syncAccounts()}
              type="button"
            >
              Sync
            </button>
            <button
              className="h-9 rounded-md border border-hairline text-xs text-secondary hover:bg-subtle"
              onClick={actions.openImport}
              type="button"
            >
              Import CSV
            </button>
          </div>
          <button
            className="w-full rounded-md border border-hairline px-3 py-2 text-left text-xs text-secondary hover:bg-subtle"
            onClick={() => void actions.connectBank()}
            type="button"
          >
            Connect bank
          </button>
          {feedback ? (
            <p
              aria-live="polite"
              className="text-xs leading-5 text-secondary"
              role="status"
            >
              {feedback}
            </p>
          ) : null}
          <div className="space-y-2">
            <span className="block truncate text-xs text-muted" title={userEmail}>
              {userEmail}
            </span>
            <div className="flex items-center justify-between gap-2">
              <button
                aria-label="Toggle light or dark theme"
                className="shrink-0 rounded-md px-2 py-1 text-xs text-secondary hover:bg-subtle"
                onClick={toggleTheme}
                type="button"
              >
                Theme
              </button>
              <Link
                className="whitespace-nowrap text-xs text-secondary hover:text-primary"
                href="/settings"
              >
                Settings
              </Link>
              <button
                className="whitespace-nowrap text-xs text-secondary hover:text-primary"
                onClick={() => void signOut()}
                type="button"
              >
                Sign Out
              </button>
            </div>
          </div>
        </div>
      </aside>
      <main className="min-h-screen md:pl-[220px]">{children}</main>
      <ImportCsvDialog
        onClose={() => setImportOpen(false)}
        onImported={(count) =>
          setFeedback(`${count} transaction${count === 1 ? "" : "s"} imported.`)
        }
        open={importOpen}
      />
      {paletteOpen ? (
        <div
          className="fixed inset-0 z-40 flex items-start justify-center bg-black/35 px-4 pt-[15vh]"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setPaletteOpen(false);
          }}
        >
          <section
            aria-label="Command palette"
            className="w-full max-w-xl overflow-hidden rounded-lg border border-hairline bg-surface"
            role="dialog"
            aria-modal="true"
          >
            <input
              aria-label="Search commands"
              className="h-12 w-full border-b border-hairline bg-surface px-4 text-sm outline-none"
              onChange={(event) => {
                setPaletteQuery(event.target.value);
                setActiveCommand(0);
              }}
              onKeyDown={(event) => {
                if (event.key === "ArrowDown") {
                  event.preventDefault();
                  setActiveCommand((index) =>
                    Math.min(index + 1, filteredCommands.length - 1),
                  );
                } else if (event.key === "ArrowUp") {
                  event.preventDefault();
                  setActiveCommand((index) => Math.max(index - 1, 0));
                } else if (event.key === "Enter") {
                  event.preventDefault();
                  runCommand(activeCommand);
                }
              }}
              placeholder="Search pages and actions..."
              ref={paletteInput}
              value={paletteQuery}
            />
            <ul className="max-h-80 overflow-y-auto p-2">
              {filteredCommands.map((command, index) => (
                <li key={command.label}>
                  <button
                    className={`flex w-full items-center justify-between rounded-md px-3 py-2 text-left ${
                      activeCommand === index ? "bg-subtle" : "hover:bg-subtle"
                    }`}
                    onClick={() => runCommand(index)}
                    onMouseEnter={() => setActiveCommand(index)}
                    type="button"
                  >
                    <span className="text-sm text-primary">
                      {command.label}
                    </span>
                    <span className="text-xs text-muted">{command.detail}</span>
                  </button>
                </li>
              ))}
              {filteredCommands.length === 0 ? (
                <li className="px-3 py-4 text-sm text-muted">
                  No matching commands.
                </li>
              ) : null}
            </ul>
            <div className="border-t border-hairline px-4 py-2 text-xs text-muted">
              Navigate with arrow keys · Enter to select · Esc to close
            </div>
          </section>
        </div>
      ) : null}
    </ShellActionsContext.Provider>
    </DefaultCurrencyProvider>
  );
}
