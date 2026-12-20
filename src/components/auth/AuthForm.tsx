"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { authClient } from "@/lib/auth-client";
import { AuthShell } from "@/components/auth/AuthShell";

interface AuthFormProps {
  mode: "login" | "signup";
}

export function AuthForm({ mode }: AuthFormProps) {
  const router = useRouter();
  const isSignup = mode === "signup";
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage("");
    setIsSubmitting(true);

    try {
      const result = isSignup
        ? await authClient.signUp.email({
            name: name.trim(),
            email: email.trim(),
            password,
            callbackURL: "/",
          })
        : await authClient.signIn.email({
            email: email.trim(),
            password,
            callbackURL: "/",
          });

      if (result.error) {
        setErrorMessage(result.error.message ?? "Authentication failed.");
        return;
      }

      router.replace("/");
      router.refresh();
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Authentication failed. Please try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  const inputClass = "field";
  return (
    <AuthShell
      footer={
        <>
          {isSignup ? "Already have an account? " : "No account? "}
          <Link
            className="font-semibold text-primary underline decoration-signal decoration-2 underline-offset-4"
            href={isSignup ? "/login" : "/signup"}
          >
            {isSignup ? "Sign in" : "Create one"}
          </Link>
        </>
      }
      intro={isSignup ? "It takes a minute. Your ledger stays private to you." : "Welcome back. Pick up where you left off."}
      title={isSignup ? "Create your account" : "Sign in"}
    >
      <form className="space-y-5" onSubmit={handleSubmit}>
        {isSignup ? (
          <label className="block space-y-1.5 text-sm font-medium">
            Name
            <input autoComplete="name" className={inputClass} maxLength={120} onChange={(event) => setName(event.target.value)} required value={name} />
          </label>
        ) : null}
        <label className="block space-y-1.5 text-sm font-medium">
          Email
          <input autoComplete="email" className={inputClass} onChange={(event) => setEmail(event.target.value)} required type="email" value={email} />
        </label>
        <label className="block space-y-1.5 text-sm font-medium">
          <span className="flex items-baseline justify-between">
            Password
            {!isSignup ? (
              <Link className="text-xs font-normal text-secondary underline underline-offset-4 hover:text-primary" href="/forgot-password">
                Forgot password?
              </Link>
            ) : null}
          </span>
          <input autoComplete={isSignup ? "new-password" : "current-password"} className={inputClass} minLength={8} onChange={(event) => setPassword(event.target.value)} required type="password" value={password} />
          {isSignup ? <span className="block text-xs font-normal text-muted">At least 8 characters.</span> : null}
        </label>
        {errorMessage ? (
          <p aria-live="polite" className="rounded-lg border border-negative bg-negative-soft px-3 py-2 text-sm text-negative" role="alert">
            {errorMessage}
          </p>
        ) : null}
        <button className="btn btn-primary w-full" disabled={isSubmitting} type="submit">
          {isSubmitting ? "Please wait..." : isSignup ? "Create account" : "Sign in"}
        </button>
      </form>
    </AuthShell>
  );
}
