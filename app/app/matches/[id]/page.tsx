"use client"

import * as React from "react"
import { use } from "react"
import Image from "next/image"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { mutate } from "swr"
import {
  ArrowLeft,
  MapPin,
  Sparkles,
  Heart,
  X,
  Clock,
  MessageCircle,
  CheckCircle2,
  ShieldCheck,
} from "lucide-react"
import { useMatch } from "@/lib/hooks"
import { services } from "@/services"
import { toast } from "@/components/ui/toast"
import { Button, buttonVariants } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent } from "@/components/ui/card"
import { CompatibilityRing } from "@/components/app/compatibility-ring"
import { VerificationSummaryBadge } from "@/components/verification-badge"
import { relationshipIntentionLabel } from "@/lib/options"
import type { CompatibilityFactor } from "@/types"

export default function MatchDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const router = useRouter()
  const { data: match, isLoading } = useMatch(id)
  const [pending, setPending] = React.useState(false)
  const [photoIndex, setPhotoIndex] = React.useState(0)

  async function handleDecision(decision: "interested" | "not_interested" | "maybe_later") {
    if (!match) return
    setPending(true)
    try {
      await services.matching.decide(match.id, { decision })
      await mutate("match-current")
      await mutate("match-history")
      await mutate(["match", id])
      if (decision === "interested") {
        toast({
          title: "Interest sent",
          description: "We'll notify you the moment they respond.",
          variant: "success",
        })
      } else {
        toast({ title: decision === "maybe_later" ? "Saved for later" : "Introduction passed" })
        router.push("/app/matches")
      }
    } catch {
      toast({ title: "Something went wrong", description: "Please try again.", variant: "error" })
    } finally {
      setPending(false)
    }
  }

  if (isLoading || !match) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <div className="h-8 w-24 animate-pulse rounded-lg bg-muted" />
        <div className="h-[480px] animate-pulse rounded-2xl bg-card border border-border" />
      </div>
    )
  }

  const { candidate, compatibility } = match
  const decided = match.myDecision !== null
  const isMutual = match.status === "mutual" || match.status === "connection"

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <button
        type="button"
        onClick={() => router.back()}
        className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
      >
        <ArrowLeft className="size-4" />
        Back to matches
      </button>

      {isMutual && (
        <div className="flex items-center gap-3 rounded-2xl border border-success/30 bg-success/8 p-4">
          <CheckCircle2 className="size-5 shrink-0 text-success" />
          <div>
            <p className="font-medium text-foreground">You both said yes.</p>
            <p className="text-sm text-muted-foreground">
              Looks like the interest is mutual. Start a conversation and see where it goes.
            </p>
          </div>
          {match.conversationId && (
            <Link
              href={`/app/messages?c=${match.conversationId}`}
              className={buttonVariants({ size: "sm", className: "ml-auto shrink-0" })}
            >
              <MessageCircle className="size-4" />
              Message
            </Link>
          )}
        </div>
      )}

      {/* Photo + header */}
      <Card className="overflow-hidden">
        <div className="grid md:grid-cols-[300px_1fr]">
          <div className="relative aspect-[3/4] md:aspect-auto">
            <Image
              src={candidate.photos[photoIndex] || "/images/member-tariro.png"}
              alt={`${candidate.firstName}'s photo`}
              fill
              sizes="(max-width: 768px) 100vw, 300px"
              className="object-cover"
            />
            {candidate.photos.length > 1 && (
              <div className="absolute inset-x-0 top-3 flex justify-center gap-1.5 px-4">
                {candidate.photos.map((_, i) => (
                  <button
                    key={i}
                    type="button"
                    aria-label={`Photo ${i + 1}`}
                    onClick={() => setPhotoIndex(i)}
                    className={`h-1 flex-1 rounded-full transition-colors ${
                      i === photoIndex ? "bg-card" : "bg-card/40"
                    }`}
                  />
                ))}
              </div>
            )}
            <div className="absolute bottom-3 left-3">
              <VerificationSummaryBadge summary={candidate.verification} />
            </div>
          </div>

          <CardContent className="flex flex-col gap-4 py-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h1 className="font-serif text-3xl font-medium text-foreground">
                  {candidate.firstName}, {candidate.age}
                </h1>
                <p className="mt-1 text-muted-foreground">{candidate.professionDisplay}</p>
                <p className="mt-0.5 flex items-center gap-1 text-sm text-muted-foreground">
                  <MapPin className="size-3.5" />
                  {candidate.generalLocation}
                </p>
              </div>
              <CompatibilityRing score={compatibility.overall} size={64} label="match" />
            </div>

            <Badge variant="secondary" className="w-fit">
              {relationshipIntentionLabel[candidate.relationshipIntention] ?? candidate.relationshipIntention}
            </Badge>

            {candidate.about && (
              <p className="text-pretty text-sm leading-relaxed text-card-foreground">{candidate.about}</p>
            )}

            <div>
              <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Interests
              </p>
              <div className="flex flex-wrap gap-1.5">
                {candidate.interests.map((interest) => (
                  <span
                    key={interest}
                    className="rounded-full border border-border px-2.5 py-1 text-xs text-muted-foreground"
                  >
                    {interest}
                  </span>
                ))}
              </div>
            </div>

            <div>
              <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Values
              </p>
              <div className="flex flex-wrap gap-1.5">
                {candidate.values.map((v) => (
                  <span
                    key={v}
                    className="rounded-full bg-secondary px-2.5 py-1 text-xs text-secondary-foreground"
                  >
                    {v}
                  </span>
                ))}
              </div>
            </div>

            <p className="text-sm text-muted-foreground">{candidate.lifestyleSummary}</p>

            {!isMutual && (
              <div className="mt-auto border-t border-border pt-4">
                {decided ? (
                  <p className="text-sm text-muted-foreground">
                    {match.myDecision === "interested"
                      ? "You expressed interest. We'll let you know when they respond."
                      : match.myDecision === "maybe_later"
                        ? "Saved for later."
                        : "You passed on this introduction."}
                  </p>
                ) : (
                  <div className="flex items-center gap-3">
                    <Button
                      variant="outline"
                      className="flex-1"
                      disabled={pending}
                      onClick={() => handleDecision("not_interested")}
                    >
                      <X className="size-4" />
                      Pass
                    </Button>
                    <Button
                      variant="ghost"
                      disabled={pending}
                      onClick={() => handleDecision("maybe_later")}
                      aria-label="Maybe later"
                    >
                      <Clock className="size-4" />
                    </Button>
                    <Button
                      className="flex-1"
                      disabled={pending}
                      onClick={() => handleDecision("interested")}
                    >
                      <Heart className="size-4" />
                      Interested
                    </Button>
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </div>
      </Card>

      {/* Compatibility breakdown */}
      <Card>
        <CardContent className="py-6 space-y-5">
          <div className="flex items-center gap-2">
            <Sparkles className="size-5 text-primary" />
            <h2 className="font-serif text-lg font-medium text-foreground">
              {compatibility.headline}
            </h2>
          </div>

          {compatibility.strengths.length > 0 && (
            <div>
              <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Strong alignment
              </p>
              <ul className="space-y-1.5">
                {compatibility.strengths.map((s) => (
                  <li key={s} className="flex items-center gap-2 text-sm text-foreground">
                    <span className="size-1.5 rounded-full bg-success" />
                    {s}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {compatibility.differences.length > 0 && (
            <div>
              <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Worth knowing
              </p>
              <ul className="space-y-1.5">
                {compatibility.differences.map((d) => (
                  <li key={d} className="flex items-center gap-2 text-sm text-muted-foreground">
                    <span className="size-1.5 rounded-full bg-gold" />
                    {d}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="space-y-2 border-t border-border pt-4">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Compatibility breakdown
            </p>
            {compatibility.factors.map((f: CompatibilityFactor) => (
              <div key={f.label} className="flex items-center gap-3">
                <span className="w-32 shrink-0 text-xs text-muted-foreground">{f.label}</span>
                <div className="flex-1 h-1.5 rounded-full bg-muted overflow-hidden">
                  <div
                    className={`h-full rounded-full ${f.aligned ? "bg-success" : "bg-gold"}`}
                    style={{ width: `${f.weight * 4}%` }}
                  />
                </div>
                <span className="w-8 text-right text-xs text-muted-foreground">{f.weight}%</span>
                <ShieldCheck
                  className={`size-3.5 ${f.aligned ? "text-success" : "text-gold"}`}
                />
              </div>
            ))}
          </div>

          <p className="text-xs leading-relaxed text-muted-foreground">
            Compatibility scores reflect shared values, goals and lifestyle — not a guarantee.
            They&apos;re a starting point for a real conversation.
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
