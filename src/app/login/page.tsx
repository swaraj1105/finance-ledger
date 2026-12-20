import { Suspense } from "react";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth/AuthForm";
import { getSession } from "@/lib/session";
import Link from "next/link";

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-canvas" />}>
      <LoginContent />
    </Suspense>
  );
}

async function LoginContent() {
  const session = await getSession();
  if (session) redirect("/");
  return (
    <>
      <AuthForm mode="login" />
      <div className="fixed bottom-7 left-1/2 -translate-x-1/2 text-xs text-secondary">
        <Link className="underline underline-offset-2" href="/forgot-password">
          Forgot password?
        </Link>
      </div>
    </>
  );
}
