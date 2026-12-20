"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { authClient } from "@/lib/auth-client";

export function ResetPasswordForm({ token }: { token: string }) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage("");
    if (password !== confirmPassword) {
      setErrorMessage("The passwords do not match.");
      return;
    }
    setIsSubmitting(true);
    try {
      const result = await authClient.resetPassword({ newPassword: password, token });
      if (result.error) {
        setErrorMessage(result.error.message ?? "Password reset failed.");
        return;
      }
      router.replace("/login?passwordReset=1");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Password reset failed.");
    } finally {
      setIsSubmitting(false);
    }
  }

  if (!token) {
    return (
      <main className="flex min-h-screen items-center justify-center px-5 py-12">
        <section className="w-full max-w-sm rounded-lg border border-hairline bg-surface p-7">
          <h1 className="text-xl font-semibold tracking-[-0.02em]">Reset password</h1>
          <p className="mt-3 text-sm text-secondary">This reset link is missing or invalid.</p>
          <Link className="mt-5 inline-block text-sm text-accent underline underline-offset-2" href="/forgot-password">
            Request another link
          </Link>
        </section>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-5 py-12">
      <section className="w-full max-w-sm rounded-lg border border-hairline bg-surface p-7">
        <h1 className="text-xl font-semibold tracking-[-0.02em]">Reset password</h1>
        <form className="mt-6 space-y-4" onSubmit={(event) => void submit(event)}>
          <label className="block space-y-1.5 text-sm text-secondary">
            New password
            <input
              autoComplete="new-password"
              className="h-10 w-full rounded-md border border-hairline bg-canvas px-3 text-primary outline-none"
              minLength={8}
              onChange={(event) => setPassword(event.target.value)}
              required
              type="password"
              value={password}
            />
          </label>
          <label className="block space-y-1.5 text-sm text-secondary">
            Confirm new password
            <input
              autoComplete="new-password"
              className="h-10 w-full rounded-md border border-hairline bg-canvas px-3 text-primary outline-none"
              minLength={8}
              onChange={(event) => setConfirmPassword(event.target.value)}
              required
              type="password"
              value={confirmPassword}
            />
          </label>
          {errorMessage ? <p aria-live="polite" className="text-sm text-negative" role="alert">{errorMessage}</p> : null}
          <button
            className="h-10 w-full rounded-md bg-accent px-4 text-sm font-medium text-surface disabled:opacity-50"
            disabled={isSubmitting}
            type="submit"
          >
            {isSubmitting ? "Saving..." : "Reset password"}
          </button>
        </form>
      </section>
    </main>
  );
}
