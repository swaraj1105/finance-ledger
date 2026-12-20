"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { authClient } from "@/lib/auth-client";

export function ForgotPasswordForm({
  emailConfigured,
}: {
  emailConfigured: boolean;
}) {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setErrorMessage("");
    if (!emailConfigured) {
      setErrorMessage(
        "Password reset is temporarily unavailable. Please contact support for help signing in.",
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await authClient.requestPasswordReset({
        email: email.trim(),
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (result.error) {
        setErrorMessage(result.error.message ?? "Password reset request failed.");
        return;
      }
      setMessage("If this email exists, a password reset link has been sent.");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Password reset request failed.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-5 py-12">
      <section className="w-full max-w-sm rounded-lg border border-hairline bg-surface p-7">
        <Link className="text-sm text-secondary underline underline-offset-2" href="/login">Back to sign in</Link>
        <h1 className="mt-7 text-xl font-semibold tracking-[-0.02em]">Forgot password</h1>
        <p className="mt-2 text-sm text-secondary">Enter your account email to request a reset link.</p>
        <form className="mt-6 space-y-4" onSubmit={(event) => void submit(event)}>
          <label className="block space-y-1.5 text-sm text-secondary">
            Email
            <input
              autoComplete="email"
              className="h-10 w-full rounded-md border border-hairline bg-canvas px-3 text-primary outline-none"
              onChange={(event) => setEmail(event.target.value)}
              required
              type="email"
              value={email}
            />
          </label>
          {!emailConfigured ? (
            <p className="rounded-md border border-warning bg-warning-soft px-3 py-2 text-xs text-warning">
              Password reset is temporarily unavailable. Please contact support for help signing in.
            </p>
          ) : null}
          {errorMessage ? <p aria-live="polite" className="text-sm text-negative" role="alert">{errorMessage}</p> : null}
          {message ? <p aria-live="polite" className="text-sm text-secondary" role="status">{message}</p> : null}
          <button
            className="h-10 w-full rounded-md bg-accent px-4 text-sm font-medium text-surface disabled:opacity-50"
            disabled={isSubmitting || !emailConfigured}
            type="submit"
          >
            {isSubmitting ? "Sending..." : "Send reset link"}
          </button>
        </form>
      </section>
    </main>
  );
}
