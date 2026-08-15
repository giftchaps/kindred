"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Loader2, Mail, ArrowLeft } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Checkbox } from "@/components/ui/checkbox"
import { OtpInput } from "@/components/auth/otp-input"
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

  const [code, setCode] = React.useState("")
  const [resent, setResent] = React.useState(false)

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
      await services.auth.requestOtp("email")
      setStep("verify")
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "Something went wrong creating your account. Please try again."
      console.error("[SignUp Error]", errorMessage, err)
      setError(errorMessage)
    } finally {
      setLoading(false)
    }
  }

  async function submitVerify(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    if (code.length !== 6) return setError("Enter the 6-digit code we emailed you.")
    setLoading(true)
    try {
      await services.auth.verifyOtp("email", code)
      await refresh()
      toast({ title: "Email verified", description: "Let's set up your profile.", variant: "success" })
      router.push("/onboarding")
    } catch {
      setError("That code doesn't look right. Please try again.")
    } finally {
      setLoading(false)
    }
  }

  async function resend() {
    await services.auth.requestOtp("email")
    setResent(true)
    toast({ title: "Code resent", description: `We sent a new code to ${email}.`, variant: "info" })
    setTimeout(() => setResent(false), 4000)
  }

  if (step === "verify") {
    return (
      <form onSubmit={submitVerify} className="flex flex-col gap-6" noValidate>
        <div className="flex items-center gap-3 rounded-xl border border-border bg-card p-4">
          <span className="inline-flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Mail className="size-5" />
          </span>
          <div className="text-sm">
            <p className="font-medium text-card-foreground">Check your inbox</p>
            <p className="text-muted-foreground">
              We sent a 6-digit code to <span className="text-foreground">{email}</span>
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <Label>Verification code</Label>
          <OtpInput value={code} onChange={setCode} disabled={loading} />
          <p className="text-xs text-muted-foreground">Demo: enter any 6 digits to continue.</p>
        </div>

        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}

        <Button type="submit" className="h-11" disabled={loading}>
          {loading ? <Loader2 className="size-4 animate-spin" /> : null}
          Verify &amp; continue
        </Button>

        <div className="flex items-center justify-between text-sm">
          <button
            type="button"
            onClick={() => setStep("account")}
            className="inline-flex items-center gap-1 text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" /> Back
          </button>
          <button
            type="button"
            onClick={resend}
            disabled={resent}
            className="text-primary underline-offset-4 hover:underline disabled:opacity-50"
          >
            {resent ? "Code sent" : "Resend code"}
          </button>
        </div>
      </form>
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
        <Checkbox checked={agree} onCheckedChange={(v) => setAgree(Boolean(v))} className="mt-0.5" />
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
