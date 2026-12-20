import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { seedDefaultCategoriesForUser } from "@/db/seed-helpers";
import { buildTrustedOrigins } from "@/lib/auth/trusted-origins";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export const auth = betterAuth({
  trustedOrigins: buildTrustedOrigins(process.env),
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: {
      user: schema.user,
      session: schema.session,
      account: schema.account,
      verification: schema.verification,
    },
    transaction: false,
  }),
  emailAndPassword: {
    enabled: true,
    sendResetPassword: async ({ user, url }) => {
      const apiKey = process.env.RESEND_API_KEY?.trim();
      const from = process.env.EMAIL_FROM?.trim();
      if (!apiKey || !from) {
        throw new Error(
          "Password reset email is not configured. Set RESEND_API_KEY and EMAIL_FROM.",
        );
      }

      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from,
          to: [user.email],
          subject: "Reset your Ledger password",
          html: `<p>Use the link below to reset your Ledger password.</p><p><a href="${escapeHtml(url)}">Reset password</a></p>`,
        }),
      });
      if (!response.ok) {
        throw new Error("Password reset email could not be sent.");
      }
    },
  },
  user: {
    deleteUser: { enabled: true },
  },
  databaseHooks: {
    user: {
      create: {
        after: async (createdUser) => {
          await seedDefaultCategoriesForUser(createdUser.id);
        },
      },
    },
  },
  plugins: [nextCookies()],
});
