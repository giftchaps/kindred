"use client"

import * as React from "react"
import Image from "next/image"
import { MapPin, Sparkles, X, Heart, Clock } from "lucide-react"
import type { Match } from "@/types"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { VerificationSummaryBadge } from "@/components/verification-badge"
import { CompatibilityRing } from "./compatibility-ring"
import { relationshipIntentionLabel } from "@/lib/options"

export function MatchCard({
  match,
  onDecision,
  pending,
}: {
  match: Match
  onDecision?: (decision: "interested" | "not_interested" | "maybe_later") => void
  pending?: boolean
}) {
  const { candidate, compatibility } = match
  const [photoIndex, setPhotoIndex] = React.useState(0)
  const decided = match.myDecision !== null

  return (
    <article className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
      <div className="grid md:grid-cols-2">
        {/* Photo */}
        <div className="relative aspect-[4/5] md:aspect-auto">
          <Image
            src={candidate.photos[photoIndex] || "/images/member-tariro.png"}
            alt={`${candidate.firstName}'s photo`}
            fill
            sizes="(max-width: 768px) 100vw, 50vw"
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
                  className={`h-1 flex-1 rounded-full transition-colors ${i === photoIndex ? "bg-card" : "bg-card/40"}`}
                />
              ))}
            </div>
          )}
          <div className="absolute bottom-3 left-3">
            <VerificationSummaryBadge summary={candidate.verification} />
          </div>
        </div>

        {/* Details */}
        <div className="flex flex-col p-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="font-serif text-2xl font-medium text-foreground">
                {candidate.firstName}, {candidate.age}
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">{candidate.professionDisplay}</p>
              <p className="mt-0.5 flex items-center gap-1 text-sm text-muted-foreground">
                <MapPin className="size-3.5" />
                {candidate.generalLocation}
              </p>
            </div>
            <CompatibilityRing score={compatibility.overall} label="match" />
          </div>

          <Badge variant="secondary" className="mt-4 w-fit">
            {relationshipIntentionLabel[candidate.relationshipIntention] ?? candidate.relationshipIntention}
          </Badge>

          <div className="mt-4 flex items-start gap-2 rounded-lg bg-secondary/60 p-3">
            <Sparkles className="mt-0.5 size-4 shrink-0 text-primary" />
            <div>
              <p className="text-sm font-medium text-foreground">{compatibility.headline}</p>
              <p className="text-pretty text-xs leading-relaxed text-muted-foreground">
                {compatibility.strengths.slice(0, 2).join(" · ")}
              </p>
            </div>
          </div>

          {candidate.about && (
            <p className="mt-4 text-pretty text-sm leading-relaxed text-card-foreground">{candidate.about}</p>
          )}

          <div className="mt-4 flex flex-wrap gap-1.5">
            {candidate.interests.slice(0, 5).map((interest) => (
              <span
                key={interest}
                className="rounded-full border border-border px-2.5 py-1 text-xs text-muted-foreground"
              >
                {interest}
              </span>
            ))}
          </div>

          {onDecision && (
            <div className="mt-6 flex items-center gap-3 border-t border-border pt-5">
              {decided ? (
                <p className="text-sm text-muted-foreground">
                  {match.myDecision === "interested"
                    ? "You expressed interest. We'll let you know when they respond."
                    : match.myDecision === "maybe_later"
                      ? "Saved for later."
                      : "You passed on this introduction."}
                </p>
              ) : (
                <>
                  <Button
                    variant="outline"
                    className="flex-1"
                    disabled={pending}
                    onClick={() => onDecision("not_interested")}
                  >
                    <X className="size-4" />
                    Pass
                  </Button>
                  <Button
                    variant="ghost"
                    disabled={pending}
                    onClick={() => onDecision("maybe_later")}
                    aria-label="Maybe later"
                  >
                    <Clock className="size-4" />
                  </Button>
                  <Button className="flex-1" disabled={pending} onClick={() => onDecision("interested")}>
                    <Heart className="size-4" />
                    Interested
                  </Button>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </article>
  )
}
