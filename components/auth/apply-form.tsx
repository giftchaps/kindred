"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Loader2, Mail, ArrowLeft, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Checkbox } from "@/components/ui/checkbox"
import { services } from "@/services"
import { useSession } from "@/lib/session"
import { toast } from "@/components/ui/toast"

type Step = "account" | "verify"

export function ApplyForm() {
  const router = useRouter()
  const { setSession, refresh } = useSession()
  const [step, setStep] = React.useState<Step>("account")

  const [email, setEmail] = React.useState("")
  const [phone, setPhone] = React.useState("")
  const [password, setPassword] = React.useState("")
  const [agree, setAgree] = React.useState(false)
  const [loading, setLoading] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [checking, setChecking] = React.useState(false)

  async function submitAccount(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    if (!email.includes("@")) return setError("Please enter a valid email address.")
    if (password.length < 8) return setError("Password must be at least 8 characters.")
    if (!agree) return setError("Please accept the community standards to continue.")

    setLoading(true)
    try {
      const session = await services.auth.register({ email, password, phone: phone || undefined })
      setSession(session)
      // If Supabase returned a live token, email confirmation is disabled — go straight to onboarding.
      // If token is empty, confirmation email was sent — show the check-inbox step.
      if (session.token) {
        toast({ title: "Account created", description: "Let's set up your profile.", variant: "success" })
        router.push("/onboarding")
      } else {
        setStep("verify")
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : ""
      if (msg.toLowerCase().includes("rate limit") || msg.toLowerCase().includes("email rate")) {
        setError("Too many signup attempts. Please wait a few minutes and try again, or use a different email address.")
      } else if (msg.toLowerCase().includes("already registered") || msg.toLowerCase().includes("user already")) {
        setError("An account with this email already exists. Try signing in instead.")
      } else {
        setError(msg || "Something went wrong creating your account. Please try again.")
      }
    } finally {
      setLoading(false)
    }
  }

  // Poll Supabase for a confirmed session after the user clicks the email link.
  async function checkConfirmed() {
    setChecking(true)
    setError(null)
    try {
      await refresh()
      const s = await services.auth.getSession()
      if (s?.user.emailVerified) {
        toast({ title: "Email verified", description: "Let's set up your profile.", variant: "success" })
        router.push("/onboarding")
      } else {
        setError("Email not confirmed yet — please click the link in your inbox, then try again.")
      }
    } catch {
      setError("Could not check confirmation status. Please try again.")
    } finally {
      setChecking(false)
    }
  }

  if (step === "verify") {
    return (
      <div className="flex flex-col gap-6">
        <div className="flex items-start gap-3 rounded-xl border border-border bg-card p-4">
          <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Mail className="size-5" />
          </span>
          <div className="text-sm">
            <p className="font-medium text-card-foreground">Check your inbox</p>
            <p className="text-muted-foreground">
              We sent a confirmation link to{" "}
              <span className="font-medium text-foreground">{email}</span>.
              Click the link in that email to verify your account.
            </p>
          </div>
        </div>

        <p className="text-sm text-muted-foreground">
          After clicking the link in your email, come back here and press the button below.
        </p>

        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}

        <Button type="button" className="h-11" onClick={checkConfirmed} disabled={checking}>
          {checking ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
          I&apos;ve confirmed my email
        </Button>

        <div className="flex items-center justify-between text-sm">
          <button
            type="button"
            onClick={() => setStep("account")}
            className="inline-flex items-center gap-1 text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" /> Back
          </button>
          <p className="text-xs text-muted-foreground">Didn&apos;t receive it? Check your spam folder.</p>
        </div>
      </div>
    )
  }

  return (
    <form onSubmit={submitAccount} className="flex flex-col gap-5" noValidate>
      <div className="flex flex-col gap-2">
        <Label htmlFor="email">Work or personal email</Label>
        <Input
          id="email"
          type="email"
          autoComplete="email"
          placeholder="you@company.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="phone">
          Phone number <span className="text-muted-foreground">(optional)</span>
        </Label>
        <Input
          id="phone"
          type="tel"
          autoComplete="tel"
          placeholder="+263 77 000 0000"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
        />
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="password">Create a password</Label>
        <Input
          id="password"
          type="password"
          autoComplete="new-password"
          placeholder="At least 8 characters"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </div>

      <label className="flex items-start gap-3 text-sm leading-relaxed text-muted-foreground">
        <Checkbox checked={agree} onCheckedChange={(v) => setAgree(Boolean(v))} className="mt-0.5" aria-label="I agree to community standards and verification requirement" />
        <span>
          I agree to Kindred&apos;s community standards and understand that membership requires
          identity and professional verification.
        </span>
      </label>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <Button type="submit" className="h-11" disabled={loading}>
        {loading ? <Loader2 className="size-4 animate-spin" /> : null}
        Create account
      </Button>

      <p className="text-center text-sm text-muted-foreground">
        Already a member?{" "}
        <Link href="/sign-in" className="text-primary underline-offset-4 hover:underline">
          Sign in
        </Link>
      </p>
    </form>
  )
}
