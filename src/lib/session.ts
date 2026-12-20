import { headers } from "next/headers";
import { auth } from "@/lib/auth";

export type AuthenticatedSession = NonNullable<
  Awaited<ReturnType<typeof auth.api.getSession>>
>;

export async function getSession(): Promise<AuthenticatedSession | null> {
  return auth.api.getSession({ headers: await headers() });
}

export async function requireSession(): Promise<AuthenticatedSession | Response> {
  const session = await getSession();
  if (!session) {
    return Response.json({ error: "Authentication required" }, { status: 401 });
  }
  return session;
}
