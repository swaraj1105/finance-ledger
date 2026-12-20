import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { SettingsView } from "@/components/settings/SettingsView";
import { AppShell } from "@/components/shell/AppShell";
import { db } from "@/db";
import { bankConnections } from "@/db/schema";
import { getSession } from "@/lib/session";
import { getDefaultCurrencyForUser } from "@/lib/finance/preferences";

export default function SettingsPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-[960px] space-y-5 px-5 py-6 lg:px-8" aria-label="Loading settings">
          <div className="h-14 animate-pulse rounded-lg border border-hairline bg-surface" />
          <div className="h-40 animate-pulse rounded-lg border border-hairline bg-surface" />
        </div>
      }
    >
      <SettingsContent />
    </Suspense>
  );
}

async function SettingsContent() {
  const session = await getSession();
  if (!session) redirect("/login");
  const userId = session.user.id;

  const [connections, defaultCurrency] = await Promise.all([
    db
      .select({
        id: bankConnections.id,
        provider: bankConnections.provider,
      })
      .from(bankConnections)
      .where(eq(bankConnections.userId, userId)),
    getDefaultCurrencyForUser(userId),
  ]);
  const plaidConfigured = Boolean(
    process.env.PLAID_CLIENT_ID?.trim() && process.env.PLAID_SECRET?.trim(),
  );

  return (
    <AppShell
      connections={connections}
      defaultCurrency={defaultCurrency}
      plaidConfigured={plaidConfigured}
      userEmail={session.user.email}
    >
      <SettingsView initialCurrency={defaultCurrency} />
    </AppShell>
  );
}
