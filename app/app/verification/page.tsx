"use client"

import * as React from "react"
import { ShieldCheck, Mail, Phone, BadgeCheck, Briefcase, Check, Clock, X, ChevronRight } from "lucide-react"
import { useVerification } from "@/lib/hooks"
import { services } from "@/services"
import { toast } from "@/components/ui/toast"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Dialog, DialogHeader, DialogTitle, DialogDescription, DialogBody, DialogFooter } from "@/components/ui/dialog"
import { ChoiceGroup } from "@/components/ui/choice"
import { OtpInput } from "@/components/auth/otp-input"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { createClient } from "@/lib/supabase/client"
import { apiFetch } from "@/lib/api/http"
import { endpoints } from "@/lib/api/config"
import type { VerificationLayer, VerificationStatus, ProfessionalVerificationMethod, VerificationItem } from "@/types"

const LAYERS: {
  layer: VerificationLayer
  icon: typeof Mail
  title: string
  body: string
}[] = [
  { layer: "email", icon: Mail, title: "Email address", body: "Confirm the email on your account. Takes a moment." },
  { layer: "phone", icon: Phone, title: "Phone number", body: "We send a one-time code by SMS to confirm your number." },
  {
    layer: "identity",
    icon: BadgeCheck,
    title: "Government identity",
    body: "A liveness check matched against a government ID. This is the core of Kindred's trust promise.",
  },
  {
    layer: "profession",
    icon: Briefcase,
    title: "Professional standing",
    body: "Verify your profession — work email, LinkedIn, a registration number, or a qualification document.",
  },
]

const STATUS_META: Record<VerificationStatus, { label: string; variant: "success" | "gold" | "muted" | "destructive" | "outline"; icon: typeof Check }> = {
  verified: { label: "Verified", variant: "success", icon: Check },
  pending: { label: "In review", variant: "gold", icon: Clock },
  started: { label: "In progress", variant: "gold", icon: Clock },
  needs_info: { label: "Needs info", variant: "destructive", icon: X },
  rejected: { label: "Rejected", variant: "destructive", icon: X },
  not_started: { label: "Not started", variant: "muted", icon: ChevronRight },
}

const PROFESSION_METHODS: { value: ProfessionalVerificationMethod; label: string; description: string }[] = [
  { value: "professional_email", label: "Work email", description: "Receive a code at your professional address." },
  { value: "linkedin", label: "LinkedIn", description: "Connect your professional profile." },
  { value: "registration", label: "Registration number", description: "e.g. medical, legal, or engineering body." },
  { value: "qualification_document", label: "Qualification document", description: "Upload a degree or certificate." },
]

// Email verification: step 1 = send OTP, step 2 = enter OTP
// Phone verification: step 1 = enter phone number, step 2 = enter OTP
// Identity / Profession: single step → submit for admin review
type DialogStep = "send" | "verify"

export default function VerificationPage() {
  const { data: items, mutate } = useVerification()
  const [active, setActive] = React.useState<VerificationLayer | null>(null)
  const [step, setStep] = React.useState<DialogStep>("send")
  const [otp, setOtp] = React.useState("")
  const [phone, setPhone] = React.useState("")
  const [method, setMethod] = React.useState<ProfessionalVerificationMethod>("professional_email")
  const [pending, setPending] = React.useState(false)

  const byLayer = React.useMemo(() => {
    const map = new Map<VerificationLayer, VerificationItem>()
    items?.forEach((i) => map.set(i.layer, i))
    return map
  }, [items])

  const verifiedCount = items?.filter((i) => i.status === "verified").length ?? 0

  function openLayer(layer: VerificationLayer) {
    setActive(layer)
    setStep("send")
    setOtp("")
    setPhone("")
  }

  // Step 1 for email: send OTP via Supabase Auth
  async function sendEmailOtp() {
    setPending(true)
    try {
      const supabase = createClient()
      const { data: { user } } = await supabase.auth.getUser()
      if (!user?.email) throw new Error("No email on account")
      // shouldCreateUser: false — we only want to verify, not create a new account
      const { error } = await supabase.auth.signInWithOtp({
        email: user.email,
        options: { shouldCreateUser: false },
      })
      if (error) throw new Error(error.message)
      toast({ title: "Code sent", description: `Check ${user.email} for your 6-digit code.`, variant: "success" })
      setStep("verify")
    } catch (err: unknown) {
      toast({ title: "Couldn't send code", description: err instanceof Error ? err.message : "Please try again.", variant: "error" })
    } finally {
      setPending(false)
    }
  }

  // Step 2 for email: verify OTP via Supabase Auth, then backend confirms against Supabase Auth record
  async function verifyEmailOtp() {
    setPending(true)
    try {
      const supabase = createClient()
      const { data: { user } } = await supabase.auth.getUser()
      if (!user?.email) throw new Error("No email on account")
      const { error } = await supabase.auth.verifyOtp({ email: user.email, token: otp, type: "email" })
      if (error) throw new Error(error.message)
      // Backend independently checks Supabase Auth email_confirmed_at before writing "verified"
      await apiFetch(`${endpoints.verification.confirmOtp}?layer=email`, { method: "POST" })
      await mutate()
      toast({ title: "Email verified", variant: "success" })
      setActive(null)
    } catch (err: unknown) {
      toast({ title: "Incorrect code", description: err instanceof Error ? err.message : "Please check the code and try again.", variant: "error" })
    } finally {
      setPending(false)
    }
  }

  // Step 1 for phone: send SMS OTP via Supabase Auth
  async function sendPhoneOtp() {
    setPending(true)
    try {
      const supabase = createClient()
      const normalized = phone.trim().startsWith("+") ? phone.trim() : `+${phone.trim()}`
      const { error } = await supabase.auth.signInWithOtp({ phone: normalized })
      if (error) throw new Error(error.message)
      toast({ title: "Code sent", description: `Check your messages at ${normalized}.`, variant: "success" })
      setStep("verify")
    } catch (err: unknown) {
      toast({ title: "Couldn't send code", description: err instanceof Error ? err.message : "Please try again.", variant: "error" })
    } finally {
      setPending(false)
    }
  }

  // Step 2 for phone: verify OTP, then backend confirms against Supabase Auth record
  async function verifyPhoneOtp() {
    setPending(true)
    try {
      const supabase = createClient()
      const normalized = phone.trim().startsWith("+") ? phone.trim() : `+${phone.trim()}`
      const { error } = await supabase.auth.verifyOtp({ phone: normalized, token: otp, type: "sms" })
      if (error) throw new Error(error.message)
      // Backend independently checks Supabase Auth phone_confirmed_at before writing "verified"
      await apiFetch(`${endpoints.verification.confirmOtp}?layer=phone`, { method: "POST" })
      await mutate()
      toast({ title: "Phone verified", variant: "success" })
      setActive(null)
    } catch (err: unknown) {
      toast({ title: "Incorrect code", description: err instanceof Error ? err.message : "Please check the code and try again.", variant: "error" })
    } finally {
      setPending(false)
    }
  }

  // Identity and Profession: submit for admin review
  async function submitForReview() {
    if (!active) return
    setPending(true)
    try {
      await services.verification.start(active, active === "profession" ? method : undefined)
      await mutate()
      toast({
        title: "Submitted for review",
        description: "We'll notify you once our team confirms this — usually within a day.",
        variant: "success",
      })
      setActive(null)
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Card className="overflow-hidden">
        <div className="flex items-center gap-4 bg-primary px-6 py-5 text-primary-foreground">
          <ShieldCheck className="size-8 shrink-0" />
          <div>
            <h2 className="font-serif text-xl font-medium">Your trust profile</h2>
            <p className="text-sm text-primary-foreground/80">
              {verifiedCount} of 4 layers verified. Verified members are seen first and trusted most.
            </p>
          </div>
        </div>
        <CardContent className="grid grid-cols-4 gap-px bg-border p-0">
          {LAYERS.map(({ layer, icon: Icon }) => {
            const status = byLayer.get(layer)?.status ?? "not_started"
            const done = status === "verified"
            return (
              <div key={layer} className="flex flex-col items-center gap-2 bg-card px-2 py-4 text-center">
                <span
                  className={`flex size-9 items-center justify-center rounded-full ${
                    done ? "bg-success/15 text-success" : "bg-muted text-muted-foreground"
                  }`}
                >
                  <Icon className="size-4.5" />
                </span>
                <span className="text-xs font-medium capitalize text-foreground">{layer}</span>
              </div>
            )
          })}
        </CardContent>
      </Card>

      <div className="space-y-3">
        {LAYERS.map(({ layer, icon: Icon, title, body }) => {
          const status = byLayer.get(layer)?.status ?? "not_started"
          const meta = STATUS_META[status]
          const StatusIcon = meta.icon
          const actionable = status === "not_started" || status === "needs_info" || status === "rejected"
          return (
            <Card key={layer}>
              <CardContent className="flex items-start gap-4 py-5">
                <span className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-full bg-secondary text-secondary-foreground">
                  <Icon className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-medium text-foreground">{title}</h3>
                    <Badge variant={meta.variant}>
                      <StatusIcon className="size-3" />
                      {meta.label}
                    </Badge>
                  </div>
                  <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{body}</p>
                </div>
                {actionable ? (
                  <Button variant="outline" className="shrink-0 bg-transparent" onClick={() => openLayer(layer)}>
                    {status === "not_started" ? "Verify" : "Retry"}
                  </Button>
                ) : null}
              </CardContent>
            </Card>
          )
        })}
      </div>

      {/* Email dialog */}
      <Dialog open={active === "email"} onOpenChange={(o) => !o && setActive(null)}>
        <DialogHeader>
          <DialogTitle>Verify your email</DialogTitle>
          <DialogDescription>
            {step === "send"
              ? "We'll send a 6-digit code to the email on your account."
              : "Enter the code we emailed you. It expires in 10 minutes."}
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          {step === "verify" && (
            <div className="py-2">
              <OtpInput value={otp} onChange={setOtp} />
            </div>
          )}
        </DialogBody>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setActive(null)}>Cancel</Button>
          {step === "send" ? (
            <Button onClick={sendEmailOtp} disabled={pending}>
              {pending ? "Sending…" : "Send code"}
            </Button>
          ) : (
            <Button onClick={verifyEmailOtp} disabled={pending || otp.length !== 6}>
              {pending ? "Verifying…" : "Confirm"}
            </Button>
          )}
        </DialogFooter>
      </Dialog>

      {/* Phone dialog */}
      <Dialog open={active === "phone"} onOpenChange={(o) => !o && setActive(null)}>
        <DialogHeader>
          <DialogTitle>Verify your phone</DialogTitle>
          <DialogDescription>
            {step === "send"
              ? "Enter your mobile number with country code (e.g. +263771234567)."
              : "Enter the 6-digit code we sent by SMS."}
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          {step === "send" ? (
            <div className="space-y-2 py-2">
              <Label htmlFor="phone-input">Phone number</Label>
              <Input
                id="phone-input"
                type="tel"
                placeholder="+263771234567"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                autoFocus
              />
            </div>
          ) : (
            <div className="py-2">
              <OtpInput value={otp} onChange={setOtp} />
            </div>
          )}
        </DialogBody>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setActive(null)}>Cancel</Button>
          {step === "send" ? (
            <Button onClick={sendPhoneOtp} disabled={pending || phone.trim().length < 7}>
              {pending ? "Sending…" : "Send code"}
            </Button>
          ) : (
            <Button onClick={verifyPhoneOtp} disabled={pending || otp.length !== 6}>
              {pending ? "Verifying…" : "Confirm"}
            </Button>
          )}
        </DialogFooter>
      </Dialog>

      {/* Identity dialog */}
      <Dialog open={active === "identity"} onOpenChange={(o) => !o && setActive(null)}>
        <DialogHeader>
          <DialogTitle>Government identity</DialogTitle>
          <DialogDescription>
            Your submission goes to our review team. We verify it manually — your ID is never shown to other members.
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border bg-secondary/50 py-8 text-center">
            <BadgeCheck className="size-10 text-gold" />
            <p className="max-w-xs text-sm text-muted-foreground">
              Secure capture provided by our identity partner. Submit to begin — our team will review within 24 hours.
            </p>
          </div>
        </DialogBody>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setActive(null)}>Cancel</Button>
          <Button onClick={submitForReview} disabled={pending}>
            {pending ? "Submitting…" : "Submit for review"}
          </Button>
        </DialogFooter>
      </Dialog>

      {/* Profession dialog */}
      <Dialog open={active === "profession"} onOpenChange={(o) => !o && setActive(null)}>
        <DialogHeader>
          <DialogTitle>Professional standing</DialogTitle>
          <DialogDescription>Choose how you'd like to confirm your professional standing.</DialogDescription>
        </DialogHeader>
        <DialogBody>
          <ChoiceGroup
            options={PROFESSION_METHODS}
            value={[method]}
            onChange={(v) => setMethod((v[0] ?? "professional_email") as ProfessionalVerificationMethod)}
          />
        </DialogBody>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setActive(null)}>Cancel</Button>
          <Button onClick={submitForReview} disabled={pending}>
            {pending ? "Submitting…" : "Submit for review"}
          </Button>
        </DialogFooter>
      </Dialog>
    </div>
  )
}
