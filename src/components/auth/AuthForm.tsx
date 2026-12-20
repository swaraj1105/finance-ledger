"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { authClient } from "@/lib/auth-client";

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

  return (
    <main className="flex min-h-screen items-center justify-center px-5 py-12">
      <section className="w-full max-w-sm rounded-lg border border-hairline bg-surface p-7">
        <Link
          href="/"
          className="mb-9 inline-flex items-center gap-2 text-sm font-semibold tracking-[-0.02em] text-primary"
        >
          <span className="flex size-7 items-center justify-center rounded-md bg-accent text-xs text-surface">
            L
          </span>
          Ledger
        </Link>
        <h1 className="text-xl font-semibold tracking-[-0.02em]">
          {isSignup ? "Create your account" : "Sign in"}
        </h1>
        <form className="mt-6 space-y-4" onSubmit={handleSubmit}>
          {isSignup ? (
            <label className="block space-y-1.5 text-sm text-secondary">
              Name
              <input
                autoComplete="name"
                className="h-10 w-full rounded-md border border-hairline bg-canvas px-3 text-primary outline-none focus:border-accent"
                maxLength={120}
                onChange={(event) => setName(event.target.value)}
                required
                value={name}
              />
            </label>
          ) : null}
          <label className="block space-y-1.5 text-sm text-secondary">
            Email
            <input
              autoComplete="email"
              className="h-10 w-full rounded-md border border-hairline bg-canvas px-3 text-primary outline-none focus:border-accent"
              onChange={(event) => setEmail(event.target.value)}
              required
              type="email"
              value={email}
            />
          </label>
          <label className="block space-y-1.5 text-sm text-secondary">
            Password
            <input
              autoComplete={isSignup ? "new-password" : "current-password"}
              className="h-10 w-full rounded-md border border-hairline bg-canvas px-3 text-primary outline-none focus:border-accent"
              minLength={8}
              onChange={(event) => setPassword(event.target.value)}
              required
              type="password"
              value={password}
            />
          </label>
          {errorMessage ? (
            <p
              aria-live="polite"
              className="rounded-md border border-negative bg-negative-soft px-3 py-2 text-sm text-negative"
              role="alert"
            >
              {errorMessage}
            </p>
          ) : null}
          <button
            className="h-10 w-full rounded-md bg-accent px-4 text-sm font-medium text-surface disabled:cursor-not-allowed disabled:opacity-60"
            disabled={isSubmitting}
            type="submit"
          >
            {isSubmitting
              ? "Please wait..."
              : isSignup
                ? "Create account"
                : "Sign in"}
          </button>
        </form>
        <p className="mt-5 text-sm text-secondary">
          {isSignup ? "Already have an account? " : "No account? "}
          <Link
            className="font-medium text-accent underline-offset-4 hover:underline"
            href={isSignup ? "/login" : "/signup"}
          >
            {isSignup ? "Sign in" : "Create one"}
          </Link>
        </p>
      </section>
    </main>
  );
}
