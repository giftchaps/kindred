"use client"

import * as React from "react"
import Link from "next/link"
import { Loader2, MailCheck, ArrowLeft } from "lucide-react"
import { Button, buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { services } from "@/services"

export function ForgotPasswordForm() {
  const [email, setEmail] = React.useState("")
  const [loading, setLoading] = React.useState(false)
  const [sent, setSent] = React.useState(false)

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!email.includes("@")) return
    setLoading(true)
    try {
      await services.auth.forgotPassword(email)
      setSent(true)
    } finally {
      setLoading(false)
    }
  }

  if (sent) {
    return (
      <div className="flex flex-col gap-6">
        <div className="flex items-center gap-3 rounded-xl border border-border bg-card p-4">
          <span className="inline-flex size-10 items-center justify-center rounded-lg bg-success/12 text-success">
            <MailCheck className="size-5" />
          </span>
          <div className="text-sm">
            <p className="font-medium text-card-foreground">Check your email</p>
            <p className="text-muted-foreground">
              If an account exists for <span className="text-foreground">{email}</span>, we&apos;ve
              sent reset instructions.
            </p>
          </div>
        </div>
        <Link href="/sign-in" className={cn(buttonVariants({ variant: "outline" }), "h-11")}>
          Back to sign in
        </Link>
      </div>
    )
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5" noValidate>
      <div className="flex flex-col gap-2">
        <Label htmlFor="email">Email</Label>
        <Input
          id="email"
          type="email"
          autoComplete="email"
          placeholder="you@company.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </div>
      <Button type="submit" className="h-11" disabled={loading}>
        {loading ? <Loader2 className="size-4 animate-spin" /> : null}
        Send reset link
      </Button>
      <Link
        href="/sign-in"
        className="inline-flex items-center justify-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-3.5" /> Back to sign in
      </Link>
    </form>
  )
}
