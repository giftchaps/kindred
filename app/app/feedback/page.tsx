"use client"

import * as React from "react"
import { Suspense } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { ShieldAlert, CheckCircle2 } from "lucide-react"
import { services } from "@/services"
import { toast } from "@/components/ui/toast"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import type { Feedback } from "@/types"

const QUALITY_OPTIONS = [
  { id: "accurate", label: "Profile accurately represented them" },
  { id: "respectful", label: "Respectful throughout" },
  { id: "punctual", label: "Punctual" },
  { id: "comfortable", label: "Communication felt comfortable" },
  { id: "safe", label: "Made me feel safe" },
]

function FeedbackInner() {
  const router = useRouter()
  const params = useSearchParams()
  const matchId = params.get("match") ?? "unknown"
  const datePlanId = params.get("date") ?? "unknown"

  const [met, setMet] = React.useState<boolean | null>(null)
  const [seeAgain, setSeeAgain] = React.useState<"yes" | "maybe" | "no" | null>(null)
  const [qualities, setQualities] = React.useState<string[]>([])
  const [note, setNote] = React.useState("")
  const [submitted, setSubmitted] = React.useState(false)
  const [saving, setSaving] = React.useState(false)

  function toggleQuality(id: string) {
    setQualities((prev) =>
      prev.includes(id) ? prev.filter((q) => q !== id) : [...prev, id],
    )
  }

  async function submit() {
    if (met === null) return
    setSaving(true)
    try {
      const feedback: Feedback = {
        datePlanId,
        matchId,
        met,
        seeAgain: seeAgain ?? undefined,
        qualities: qualities.length > 0 ? qualities : undefined,
        privateNote: note.trim() || undefined,
      }
      await services.feedback.submit(feedback)
      setSubmitted(true)
    } catch {
      toast({ title: "Could not submit feedback", description: "Please try again.", variant: "error" })
    } finally {
      setSaving(false)
    }
  }

  if (submitted) {
    return (
      <div className="mx-auto max-w-lg">
        <Card>
          <CardContent className="flex flex-col items-center gap-4 py-16 text-center">
            <CheckCircle2 className="size-12 text-success" />
            <h2 className="font-serif text-2xl font-medium text-foreground">Thank you</h2>
            <p className="max-w-xs text-pretty text-sm leading-relaxed text-muted-foreground">
              Your feedback is private. We use it only to improve future introductions and keep
              our community safe — never shared with other members.
            </p>
            <Button className="mt-2" onClick={() => router.push("/app")}>
              Back to dashboard
            </Button>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-lg space-y-6">
      <div>
        <h1 className="font-serif text-2xl font-medium text-foreground">How did it go?</h1>
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
          Your answers are entirely private and help us improve every future introduction.
        </p>
      </div>

      {/* Did you meet? */}
      <Card>
        <CardHeader>
          <CardTitle>Did you meet?</CardTitle>
        </CardHeader>
        <CardContent className="flex gap-3">
          {(["yes", "no"] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => {
                setMet(v === "yes")
                if (v === "no") setSeeAgain(null)
              }}
              className={`flex-1 rounded-xl border py-3 text-sm font-medium capitalize transition-colors ${
                met === (v === "yes")
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card text-foreground hover:border-primary/50"
              }`}
            >
              {v}
            </button>
          ))}
        </CardContent>
      </Card>

      {met === true && (
        <>
          {/* See again */}
          <Card>
            <CardHeader>
              <CardTitle>Would you like to see this person again?</CardTitle>
            </CardHeader>
            <CardContent className="flex gap-3">
              {(["yes", "maybe", "no"] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setSeeAgain(v)}
                  className={`flex-1 rounded-xl border py-3 text-sm font-medium capitalize transition-colors ${
                    seeAgain === v
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card text-foreground hover:border-primary/50"
                  }`}
                >
                  {v}
                </button>
              ))}
            </CardContent>
          </Card>

          {/* Qualities */}
          <Card>
            <CardHeader>
              <CardTitle>Optional feedback</CardTitle>
              <CardDescription>Select anything that applied. This stays private.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {QUALITY_OPTIONS.map((opt) => (
                <div key={opt.id} className="flex items-center gap-3">
                  <Checkbox
                    id={opt.id}
                    aria-label={opt.label}
                    checked={qualities.includes(opt.id)}
                    onCheckedChange={() => toggleQuality(opt.id)}
                  />
                  <Label htmlFor={opt.id} className="cursor-pointer font-normal">
                    {opt.label}
                  </Label>
                </div>
              ))}
            </CardContent>
          </Card>

          {/* Private note */}
          <Card>
            <CardHeader>
              <CardTitle>Private note</CardTitle>
              <CardDescription>
                Anything else you'd like us to know? This is read only by our trust team.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Textarea
                rows={4}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Optional — write anything that would help improve future introductions."
              />
            </CardContent>
          </Card>
        </>
      )}

      <div className="flex items-center gap-2 rounded-xl bg-secondary/60 p-4 text-xs text-muted-foreground">
        <ShieldAlert className="size-4 shrink-0 text-muted-foreground" />
        Your feedback is private. It contributes only to trust, safety, and future recommendation
        quality. It is never shown to other members.
      </div>

      <Button
        className="w-full"
        disabled={met === null || saving}
        onClick={() => void submit()}
      >
        {saving ? "Submitting…" : "Submit feedback"}
      </Button>

      <button
        type="button"
        className="w-full text-sm text-muted-foreground hover:text-foreground transition-colors"
        onClick={() => router.push("/app")}
      >
        Skip for now
      </button>
    </div>
  )
}

export default function FeedbackPage() {
  return (
    <Suspense fallback={<div className="mx-auto h-96 max-w-lg animate-pulse rounded-2xl border border-border bg-card" />}>
      <FeedbackInner />
    </Suspense>
  )
}
