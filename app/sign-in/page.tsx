import type { Metadata } from "next"
import { AuthShell } from "@/components/auth/auth-shell"
import { SignInForm } from "@/components/auth/sign-in-form"

export const metadata: Metadata = {
  title: "Sign in — Kindred",
}

export default function SignInPage() {
  return (
    <AuthShell title="Welcome back" subtitle="Sign in to see your introductions and messages.">
      <SignInForm />
    </AuthShell>
  )
}
