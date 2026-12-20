import { describe, expect, it } from "vitest";
import { buildTrustedOrigins } from "./trusted-origins";

describe("buildTrustedOrigins", () => {
  it("normalizes and deduplicates deployment origins", () => {
    expect(
      buildTrustedOrigins({
        NODE_ENV: "production",
        BETTER_AUTH_URL: "https://ledger.example.com///",
        VERCEL_URL: "preview.example.vercel.app/",
        VERCEL_BRANCH_URL: "preview.example.vercel.app",
        VERCEL_PROJECT_PRODUCTION_URL: "ledger.vercel.app",
        BETTER_AUTH_TRUSTED_ORIGINS:
          " https://ledger.example.com/ , https://extra.example.com/ ",
      }),
    ).toEqual([
      "https://ledger.example.com",
      "https://preview.example.vercel.app",
      "https://ledger.vercel.app",
      "https://extra.example.com",
    ]);
  });

  it("rejects malformed entries and wildcard trust, and gates localhost in production", () => {
    expect(
      buildTrustedOrigins({
        NODE_ENV: "production",
        BETTER_AUTH_URL: "https://ledger.example.com",
        BETTER_AUTH_TRUSTED_ORIGINS:
          " ,not-a-url, https://*.vercel.app, http://localhost:3000, ftp://bad.example",
      }),
    ).toEqual(["https://ledger.example.com"]);
    expect(
      buildTrustedOrigins({
        NODE_ENV: "production",
        BETTER_AUTH_URL: "http://localhost:3000",
      }),
    ).toEqual(["http://localhost:3000"]);
  });
});
