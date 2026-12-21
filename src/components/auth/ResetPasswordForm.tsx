"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { authClient } from "@/lib/auth-client";
import { AuthShell } from "@/components/auth/AuthShell";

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
      <AuthShell
        footer={
          <Link className="font-semibold text-primary underline decoration-signal decoration-2 underline-offset-4" href="/forgot-password">
            Request another link
          </Link>
        }
        intro="This reset link is missing or has expired."
        title="Reset your password"
      >
        <span />
      </AuthShell>
    );
  }

  return (
    <AuthShell intro="Choose a new password of at least 8 characters." title="Set a new password">
      <form className="space-y-5" onSubmit={(event) => void submit(event)}>
        <label className="block space-y-1.5 text-sm font-medium">
          New password
          <input autoComplete="new-password" className="field" minLength={8} onChange={(event) => setPassword(event.target.value)} required type="password" value={password} />
        </label>
        <label className="block space-y-1.5 text-sm font-medium">
          Confirm new password
          <input autoComplete="new-password" className="field" minLength={8} onChange={(event) => setConfirmPassword(event.target.value)} required type="password" value={confirmPassword} />
        </label>
        {errorMessage ? <p aria-live="polite" className="rounded-lg border border-negative bg-negative-soft px-3 py-2 text-sm text-negative" role="alert">{errorMessage}</p> : null}
        <button className="btn btn-primary w-full" disabled={isSubmitting} type="submit">
          {isSubmitting ? "Saving..." : "Save new password"}
        </button>
      </form>
    </AuthShell>
  );
}
