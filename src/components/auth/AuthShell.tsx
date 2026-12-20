import Link from "next/link";
import type { ReactNode } from "react";

/** The Ledger mark: a page with a marigold margin tick. */
export function Mark({ className = "size-8" }: { className?: string }) {
  return (
    <svg aria-hidden="true" className={className} fill="none" viewBox="0 0 32 32">
      <rect fill="var(--accent-primary)" height="32" rx="8" width="32" />
      <path d="M10 9v14" stroke="var(--signal)" strokeLinecap="round" strokeWidth="2.5" />
      <path d="M15 12h8M15 16h8M15 20h5" stroke="var(--bg-surface)" strokeLinecap="round" strokeWidth="2" />
    </svg>
  );
}

const sample = [
  { day: "02", name: "Salary, Northwind", amount: "+₹1,85,000.00", tone: "in" },
  { day: "03", name: "Rent", amount: "−₹32,000.00", tone: "out" },
  { day: "05", name: "BigBasket", amount: "−₹3,418.50", tone: "out" },
  { day: "08", name: "Metro card top-up", amount: "−₹1,000.00", tone: "out" },
  { day: "09", name: "Refund, Myntra", amount: "+₹2,199.00", tone: "in" },
] as const;

/** A typeset ledger page: shows what the app is for using the same figures the app uses. */
function LedgerPage() {
  return (
    <figure aria-label="Example ledger entries" className="w-full max-w-md">
      <div className="rounded-xl bg-[#F8F9FB] p-6 text-[#0F1A2E] shadow-[0_1px_0_rgba(255,255,255,0.4)_inset]">
        <div className="flex items-baseline justify-between border-b-2 border-[#0F1A2E] pb-3">
          <span className="font-display text-lg font-semibold tracking-tight">September</span>
          <span className="text-xs text-[#4F5D75]">Example</span>
        </div>
        <ul className="divide-y divide-[#DCE1EA]">
          {sample.map((row) => (
            <li className="flex items-center gap-4 py-3 text-sm" key={row.name}>
              <span className="w-6 text-[#6B788E] tabular-nums">{row.day}</span>
              <span className="min-w-0 flex-1 truncate">{row.name}</span>
              <span className={`tabular-nums ${row.tone === "in" ? "text-[#0E7A4B]" : ""}`}>{row.amount}</span>
            </li>
          ))}
        </ul>
        <div className="mt-1 flex items-baseline justify-between border-t-2 border-[#0F1A2E] pt-3">
          <span className="text-sm text-[#4F5D75]">Left this month</span>
          <span className="font-display text-2xl font-semibold tracking-tight tabular-nums">₹1,46,781.50</span>
        </div>
      </div>
    </figure>
  );
}

interface AuthShellProps {
  title: string;
  intro?: string;
  children: ReactNode;
  footer?: ReactNode;
}

/** Split screen on large displays (pitch and ledger page on the left), form only on phones. */
export function AuthShell({ title, intro, children, footer }: AuthShellProps) {
  return (
    <main className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      <aside className="hidden flex-col justify-between bg-[#0F1A2E] p-12 text-[#EEF2F9] lg:flex">
        <Link className="flex items-center gap-3 font-display text-xl font-semibold tracking-tight" href="/">
          <Mark /> Ledger
        </Link>
        <div className="space-y-10">
          <h2 className="max-w-md font-display text-5xl leading-[1.05] font-semibold tracking-tight">
            Know where the month went.
          </h2>
          <LedgerPage />
        </div>
        <p className="max-w-sm text-sm leading-6 text-[#A3AFC5]">
          Import your statements or connect a bank. Review, categorize and budget in one private ledger.
        </p>
      </aside>
      <section className="flex items-center justify-center px-5 py-12">
        <div className="w-full max-w-sm">
          <Link className="mb-10 flex items-center gap-2.5 font-display text-lg font-semibold tracking-tight lg:hidden" href="/">
            <Mark className="size-7" /> Ledger
          </Link>
          <h1 className="font-display text-3xl font-semibold tracking-tight">{title}</h1>
          {intro ? <p className="mt-2 text-sm leading-6 text-secondary">{intro}</p> : null}
          <div className="mt-8">{children}</div>
          {footer ? <div className="mt-6 text-sm text-secondary">{footer}</div> : null}
        </div>
      </section>
    </main>
  );
}
