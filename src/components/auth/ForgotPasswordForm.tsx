"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { authClient } from "@/lib/auth-client";
import { AuthShell } from "@/components/auth/AuthShell";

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
    <AuthShell
      footer={
        <Link className="font-semibold text-primary underline decoration-signal decoration-2 underline-offset-4" href="/login">
          Back to sign in
        </Link>
      }
      intro="Enter your account email and we will send you a reset link."
      title="Reset your password"
    >
      <form className="space-y-5" onSubmit={(event) => void submit(event)}>
        <label className="block space-y-1.5 text-sm font-medium">
          Email
          <input autoComplete="email" className="field" onChange={(event) => setEmail(event.target.value)} required type="email" value={email} />
        </label>
        {!emailConfigured ? (
          <p className="rounded-lg border border-warning bg-warning-soft px-3 py-2 text-sm text-warning">
            Password reset is temporarily unavailable. Please contact support for help signing in.
          </p>
        ) : null}
        {errorMessage ? <p aria-live="polite" className="rounded-lg border border-negative bg-negative-soft px-3 py-2 text-sm text-negative" role="alert">{errorMessage}</p> : null}
        {message ? <p aria-live="polite" className="rounded-lg border border-positive bg-positive-soft px-3 py-2 text-sm text-positive" role="status">{message}</p> : null}
        <button className="btn btn-primary w-full" disabled={isSubmitting || !emailConfigured} type="submit">
          {isSubmitting ? "Sending..." : "Send reset link"}
        </button>
      </form>
    </AuthShell>
  );
}
