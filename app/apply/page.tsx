import type { Metadata } from "next"
import { AuthShell } from "@/components/auth/auth-shell"
import { ApplyForm } from "@/components/auth/apply-form"

export const metadata: Metadata = {
  title: "Apply for membership — Kindred",
}

export default function ApplyPage() {
  return (
    <AuthShell
      title="Apply for membership"
      subtitle="Create your account to begin. Every member is verified before they can be matched."
    >
      <ApplyForm />
    </AuthShell>
  )
}
