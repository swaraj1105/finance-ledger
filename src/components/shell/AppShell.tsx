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
import {
  ArrowLeftRight,
  ChartNoAxesColumn,
  Landmark,
  LayoutGrid,
  LogOut,
  Menu,
  RefreshCw,
  Repeat,
  Settings,
  SunMoon,
  Upload,
  X,
} from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { Mark } from "@/components/auth/AuthShell";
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
  { label: "Overview", href: "/", icon: LayoutGrid },
  { label: "Transactions", href: "/transactions", icon: ArrowLeftRight },
  { label: "Cash Flow", href: "/cash-flow", icon: ChartNoAxesColumn },
  { label: "Recurring", href: "/recurring", icon: Repeat },
  { label: "Accounts & Rules", href: "/accounts", icon: Landmark },
] as const;

/** One navigation row. The marigold tick on the left marks the page you are on. */
function NavLink({
  item,
  pathname,
  onNavigate,
}: {
  item: (typeof navigation)[number];
  pathname: string;
  onNavigate?: () => void;
}) {
  const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
  const Icon = item.icon;
  return (
    <Link
      aria-current={active ? "page" : undefined}
      className={`relative flex h-10 items-center gap-3 rounded-lg px-3 text-sm transition-colors ${
        active ? "bg-subtle font-semibold text-primary" : "text-secondary hover:bg-subtle hover:text-primary"
      }`}
      href={item.href}
      onClick={onNavigate}
    >
      {active ? <span aria-hidden="true" className="absolute inset-y-2 -left-3 w-1 rounded-r bg-signal" /> : null}
      <Icon aria-hidden="true" className="size-4 shrink-0" />
      {item.label}
    </Link>
  );
}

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
        <Link className="flex items-center gap-2.5 font-display text-lg font-semibold tracking-tight" href="/">
          <Mark className="size-7" />
          Ledger
        </Link>
        <button
          aria-expanded={mobileNavOpen}
          aria-label={mobileNavOpen ? "Close navigation" : "Open navigation"}
          className="btn btn-quiet h-10 w-10 px-0"
          onClick={() => setMobileNavOpen((open) => !open)}
          type="button"
        >
          {mobileNavOpen ? <X aria-hidden="true" className="size-5" /> : <Menu aria-hidden="true" className="size-5" />}
        </button>
      </header>
      {mobileNavOpen ? (
        <div className="border-b border-hairline bg-surface px-4 py-3 md:hidden">
          <nav aria-label="Mobile navigation" className="space-y-1">
            {navigation.map((item) => (
              <NavLink item={item} key={item.href} onNavigate={() => setMobileNavOpen(false)} pathname={pathname} />
            ))}
          </nav>
          <div className="mt-3 grid grid-cols-2 gap-2 border-t border-hairline pt-3">
            <button className="btn btn-quiet h-10" disabled={isWorking} onClick={() => void actions.syncAccounts()} type="button"><RefreshCw aria-hidden="true" className="size-4" />Sync</button>
            <button className="btn btn-quiet h-10" onClick={actions.openImport} type="button"><Upload aria-hidden="true" className="size-4" />Import CSV</button>
          </div>
          <div className="mt-3 flex items-center justify-between gap-3 border-t border-hairline pt-3 text-sm">
            <button aria-label="Toggle light or dark theme" className="inline-flex items-center gap-2 py-1.5 text-secondary hover:text-primary" onClick={toggleTheme} type="button"><SunMoon aria-hidden="true" className="size-4" />Theme</button>
            <Link className="inline-flex items-center gap-2 py-1.5 text-secondary hover:text-primary" href="/settings" onClick={() => setMobileNavOpen(false)}><Settings aria-hidden="true" className="size-4" />Settings</Link>
            <button className="inline-flex items-center gap-2 py-1.5 text-secondary hover:text-primary" onClick={() => void signOut()} type="button"><LogOut aria-hidden="true" className="size-4" />Sign out</button>
          </div>
          {feedback ? <p aria-live="polite" className="mt-3 text-sm leading-5 text-secondary" role="status">{feedback}</p> : null}
        </div>
      ) : null}
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-60 flex-col border-r border-hairline bg-surface md:flex">
        <div className="flex h-16 items-center px-5">
          <Link className="flex items-center gap-2.5 font-display text-xl font-semibold tracking-tight" href="/">
            <Mark />
            Ledger
          </Link>
        </div>
        <nav aria-label="Main navigation" className="flex-1 space-y-0.5 px-3 py-3">
          {navigation.map((item) => (
            <NavLink item={item} key={item.href} pathname={pathname} />
          ))}
        </nav>
        <div className="space-y-3 border-t border-hairline p-3">
          <button className="btn btn-primary h-9 w-full text-xs" onClick={actions.openImport} type="button"><Upload aria-hidden="true" className="size-3.5" />Import CSV</button>
          <div className="grid grid-cols-2 gap-2">
            <button className="btn btn-quiet h-9 px-2 text-xs whitespace-nowrap" disabled={isWorking} onClick={() => void actions.syncAccounts()} type="button"><RefreshCw aria-hidden="true" className="size-3.5" />Sync</button>
            <button className="btn btn-quiet h-9 px-2 text-xs whitespace-nowrap" onClick={() => void actions.connectBank()} type="button"><Landmark aria-hidden="true" className="size-3.5" />Connect</button>
          </div>
          {feedback ? <p aria-live="polite" className="text-xs leading-5 text-secondary" role="status">{feedback}</p> : null}
          <div className="flex items-center gap-3 border-t border-hairline pt-3">
            <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-full bg-subtle text-xs font-semibold uppercase">{userEmail.charAt(0)}</span>
            <span className="min-w-0 flex-1 truncate text-xs text-secondary" title={userEmail}>{userEmail}</span>
          </div>
          <div className="flex items-center justify-between">
            <button aria-label="Toggle light or dark theme" className="inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs whitespace-nowrap text-secondary hover:bg-subtle hover:text-primary" onClick={toggleTheme} title="Switch light or dark" type="button"><SunMoon aria-hidden="true" className="size-4" /></button>
            <Link className="inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs whitespace-nowrap text-secondary hover:bg-subtle hover:text-primary" href="/settings"><Settings aria-hidden="true" className="size-3.5" />Settings</Link>
            <button className="inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs whitespace-nowrap text-secondary hover:bg-subtle hover:text-primary" onClick={() => void signOut()} type="button"><LogOut aria-hidden="true" className="size-3.5" />Sign out</button>
          </div>
        </div>
      </aside>
      <main className="min-h-screen md:pl-60">{children}</main>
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
            className="w-full max-w-xl overflow-hidden rounded-xl border border-hairline bg-surface shadow-2xl"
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
