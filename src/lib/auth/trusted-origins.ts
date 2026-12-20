export interface TrustedOriginEnvironment {
  BETTER_AUTH_URL?: string;
  VERCEL_URL?: string;
  VERCEL_BRANCH_URL?: string;
  VERCEL_PROJECT_PRODUCTION_URL?: string;
  BETTER_AUTH_TRUSTED_ORIGINS?: string;
  NODE_ENV?: string;
}

export function buildTrustedOrigins(
  environment: TrustedOriginEnvironment,
): string[] {
  const authUrl = normalizeOrigin(environment.BETTER_AUTH_URL);
  const localhostAuthUrl = authUrl === "http://localhost:3000";
  const allowLocalhost =
    environment.NODE_ENV !== "production" || localhostAuthUrl;
  const candidates = [
    authUrl,
    vercelOrigin(environment.VERCEL_URL),
    vercelOrigin(environment.VERCEL_BRANCH_URL),
    vercelOrigin(environment.VERCEL_PROJECT_PRODUCTION_URL),
    ...(environment.BETTER_AUTH_TRUSTED_ORIGINS ?? "").split(","),
  ];
  if (allowLocalhost) candidates.push("http://localhost:3000");

  const origins = new Set<string>();
  for (const candidate of candidates) {
    const origin = normalizeOrigin(candidate);
    if (!origin) continue;
    if (origin === "http://localhost:3000" && !allowLocalhost) continue;
    origins.add(origin);
  }
  return [...origins];
}

function vercelOrigin(value: string | undefined): string | undefined {
  const hostname = value?.trim().replace(/^https?:\/\//i, "").replace(/\/+$/, "");
  if (!hostname || /[/?#@]/.test(hostname)) return undefined;
  return `https://${hostname}`;
}

function normalizeOrigin(value: string | undefined): string | undefined {
  const trimmed = value?.trim().replace(/\/+$/, "");
  if (!trimmed || trimmed.includes("*")) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (
      (parsed.protocol !== "https:" && parsed.protocol !== "http:") ||
      parsed.username ||
      parsed.password ||
      parsed.origin === "null"
    ) {
      return undefined;
    }
    if (
      parsed.hostname === "localhost" &&
      parsed.origin !== "http://localhost:3000"
    ) {
      return undefined;
    }
    return parsed.origin;
  } catch {
    return undefined;
  }
}
