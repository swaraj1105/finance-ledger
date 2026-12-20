"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function DemoDataButton() {
  const router = useRouter();
  const [errorMessage, setErrorMessage] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  async function loadDemo() {
    setIsLoading(true);
    setErrorMessage("");
    try {
      const response = await fetch("/api/onboarding/demo", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      });
      if (!response.ok) {
        const body: unknown = await response.json();
        const message =
          typeof body === "object" &&
          body !== null &&
          "error" in body &&
          typeof body.error === "string"
            ? body.error
            : "Demo data could not be loaded.";
        throw new Error(message);
      }
      router.refresh();
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Demo data could not be loaded.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <div>
      <button
        className="h-10 rounded-md bg-accent px-4 text-sm font-medium text-surface disabled:opacity-60"
        disabled={isLoading}
        onClick={() => void loadDemo()}
        type="button"
      >
        {isLoading ? "Loading demo data..." : "Load Demo Data"}
      </button>
      {errorMessage ? (
        <p aria-live="polite" className="mt-2 text-sm text-negative" role="alert">
          {errorMessage}
        </p>
      ) : null}
    </div>
  );
}
