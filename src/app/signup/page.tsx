import { Suspense } from "react";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth/AuthForm";
import { getSession } from "@/lib/session";

export default function SignupPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-canvas" />}>
      <SignupContent />
    </Suspense>
  );
}

async function SignupContent() {
  const session = await getSession();
  if (session) redirect("/");
  return <AuthForm mode="signup" />;
}
