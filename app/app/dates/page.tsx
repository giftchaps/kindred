"use client"

import * as React from "react"
import { Suspense } from "react"
import Image from "next/image"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import useSWR, { mutate } from "swr"
import { CalendarHeart, MapPin, Star, Check, Sparkles, Clock } from "lucide-react"
import { services } from "@/services"
import { useMatchHistory } from "@/lib/hooks"
import { toast } from "@/components/ui/toast"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { ChipGroup } from "@/components/ui/choice"
import { Label } from "@/components/ui/label"
import { Select } from "@/components/ui/select"
import type { DatePlan, DatePreference, VenueRecommendation } from "@/types"

const ACTIVITY_OPTIONS = [
  { value: "coffee", label: "Coffee" },
  { value: "dinner", label: "Dinner" },
  { value: "drinks", label: "Drinks" },
  { value: "brunch", label: "Brunch" },
  { value: "outdoor", label: "Outdoors" },
  { value: "games", label: "Games" },
  { value: "live_music", label: "Live music" },
  { value: "adventure", label: "Adventure" },
]
const ATMOSPHERE_OPTIONS = [
  { value: "relaxed", label: "Relaxed" },
  { value: "romantic", label: "Romantic" },
  { value: "upscale", label: "Upscale" },
  { value: "casual", label: "Casual" },
  { value: "quiet", label: "Quiet" },
  { value: "lively", label: "Lively" },
]
const DAY_OPTIONS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
const TIME_OPTIONS = ["Morning", "Afternoon", "Evening", "Late evening"]

function DatesInner() {
  const params = useSearchParams()
  const matchParam = params.get("match")
  const { data: history } = useMatchHistory()

  // Find an active date plan via the connections that have conversations.
  const connections = (history ?? []).filter((m) => m.status === "mutual" || m.status === "connection")
  const activeMatchId = matchParam ?? connections[0]?.id ?? null

  const { data: plan, isLoading } = useSWR(
    activeMatchId ? ["date-plan-for-match", activeMatchId] : null,
    async () => {
      // Try to get an existing plan first; create one only if none exists.
      try {
        return await services.dates.get(activeMatchId as string)
      } catch {
        return services.dates.create(activeMatchId as string)
      }
    },
  )

  if (!activeMatchId) {
    return (
      <div className="mx-auto max-w-2xl">
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-16 text-center">
            <CalendarHeart className="size-8 text-muted-foreground" />
            <p className="font-serif text-lg text-foreground">No dates to plan yet</p>
            <p className="max-w-sm text-pretty text-sm leading-relaxed text-muted-foreground">
              Once you connect with a match, you can plan a date together here. We&apos;ll suggest venues you&apos;ll
              both love.
            </p>
          </CardContent>
        </Card>
      </div>
    )
  }

  if (isLoading || !plan) {
    return <div className="mx-auto h-96 max-w-2xl animate-pulse rounded-2xl border border-border bg-card" />
  }

  return (
    <div className="mx-auto max-w-2xl">
      <DatePlanner plan={plan} planKey={["date-plan-for-match", activeMatchId]} />
    </div>
  )
}

function DatePlanner({ plan, planKey }: { plan: DatePlan; planKey: [string, string] }) {
  if (plan.status === "confirmed" || plan.status === "completed") {
    return <ConfirmedView plan={plan} />
  }
  if (plan.status === "proposed" || plan.status === "awaiting_confirmation") {
    return <VenueSelection plan={plan} planKey={planKey} />
  }
  return <PreferenceForm plan={plan} planKey={planKey} />
}

function PreferenceForm({ plan, planKey }: { plan: DatePlan; planKey: [string, string] }) {
  const [activities, setActivities] = React.useState<string[]>(plan.myPreference?.activities ?? [])
  const [atmosphere, setAtmosphere] = React.useState<string[]>(plan.myPreference?.atmosphere ?? [])
  const [budget, setBudget] = React.useState(plan.myPreference?.budgetTier ?? "R300–R600")
  const [travel, setTravel] = React.useState(plan.myPreference?.travel ?? "midpoint")
  const [days, setDays] = React.useState<string[]>(plan.myPreference?.availableDays ?? [])
  const [times, setTimes] = React.useState<string[]>(plan.myPreference?.availableTimes ?? [])
  const [saving, setSaving] = React.useState(false)

  async function submit() {
    setSaving(true)
    try {
      const pref: DatePreference = {
        activities: activities as DatePreference["activities"],
        atmosphere: atmosphere as DatePreference["atmosphere"],
        budgetTier: budget,
        travel: travel as DatePreference["travel"],
        availableDays: days,
        availableTimes: times,
      }
      await services.dates.submitPreference(plan.id, pref)
      await mutate(planKey)
      toast({ title: "Preferences submitted", description: "We'll suggest venues you'll both enjoy.", variant: "success" })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Plan your date</CardTitle>
        <CardDescription>
          Tell us what you&apos;d enjoy. We combine both of your preferences to suggest a great spot — neither of you
          sees the other&apos;s exact answers.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="space-y-2">
          <Label>What sounds good?</Label>
          <ChipGroup options={ACTIVITY_OPTIONS} value={activities} onChange={setActivities} />
        </div>
        <div className="space-y-2">
          <Label>Atmosphere</Label>
          <ChipGroup options={ATMOSPHERE_OPTIONS} value={atmosphere} onChange={setAtmosphere} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="budget">Budget per person</Label>
            <Select id="budget" value={budget} onChange={(e) => setBudget(e.target.value)}>
              <option>Under R300</option>
              <option>R300–R600</option>
              <option>R600–R1,000</option>
              <option>R1,000+</option>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="travel">How far will you travel?</Label>
            <Select id="travel" value={travel} onChange={(e) => setTravel(e.target.value as typeof travel)}>
              <option value="close_to_me">Close to me</option>
              <option value="midpoint">Meet in the middle</option>
              <option value="willing_to_travel">Happy to travel</option>
            </Select>
          </div>
        </div>
        <div className="space-y-2">
          <Label>Available days</Label>
          <ChipGroup options={DAY_OPTIONS.map((d) => ({ value: d, label: d }))} value={days} onChange={setDays} />
        </div>
        <div className="space-y-2">
          <Label>Preferred times</Label>
          <ChipGroup
            options={TIME_OPTIONS.map((t) => ({ value: t, label: t }))}
            value={times}
            onChange={setTimes}
          />
        </div>
        <Button className="w-full" onClick={() => void submit()} disabled={saving || activities.length === 0}>
          {saving ? "Submitting…" : "Submit preferences"}
        </Button>
      </CardContent>
    </Card>
  )
}

function VenueSelection({ plan, planKey }: { plan: DatePlan; planKey: [string, string] }) {
  const { data: recs } = useSWR(["date-recs", plan.id], () => services.dates.getRecommendations(plan.id))
  const [selecting, setSelecting] = React.useState<string | null>(null)

  async function select(rec: VenueRecommendation) {
    setSelecting(rec.venue.id)
    try {
      const when = new Date(Date.now() + 1000 * 60 * 60 * 24 * 3).toISOString()
      await services.dates.selectVenue(plan.id, rec.venue.id, when)
      await mutate(planKey)
      toast({ title: "Venue proposed", description: "We'll confirm once your match agrees.", variant: "success" })
    } finally {
      setSelecting(null)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 rounded-xl bg-secondary/60 p-4">
        <Sparkles className="size-5 shrink-0 text-primary" />
        <p className="text-sm text-foreground">
          Based on both of your preferences, here are venues that fit the middle ground.
        </p>
      </div>
      {!recs ? (
        <div className="h-72 animate-pulse rounded-2xl border border-border bg-card" />
      ) : (
        recs.map((rec) => (
          <Card key={rec.id} className="overflow-hidden">
            <div className="grid sm:grid-cols-[200px_1fr]">
              <div className="relative aspect-video sm:aspect-auto">
                <Image
                  src={rec.venue.imageUrl || "/images/venue-restaurant.png"}
                  alt={rec.venue.name}
                  fill
                  sizes="200px"
                  className="object-cover"
                />
                {rec.venue.sponsored && (
                  <Badge variant="gold" className="absolute left-2 top-2">
                    Featured
                  </Badge>
                )}
              </div>
              <CardContent className="flex flex-col gap-2 py-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-serif text-lg font-medium text-foreground">{rec.venue.name}</p>
                    <p className="flex items-center gap-1 text-sm text-muted-foreground">
                      <MapPin className="size-3.5" />
                      {rec.venue.suburb} · {rec.venue.category}
                    </p>
                  </div>
                  {rec.venue.rating && (
                    <span className="flex items-center gap-1 text-sm font-medium text-foreground">
                      <Star className="size-3.5 fill-gold text-gold" />
                      {rec.venue.rating}
                    </span>
                  )}
                </div>
                <p className="text-sm text-muted-foreground">{rec.estimatedSpend}</p>
                <div className="flex flex-wrap gap-1.5">
                  {rec.reasons.slice(0, 3).map((r) => (
                    <span key={r} className="rounded-full border border-border px-2.5 py-0.5 text-xs text-muted-foreground">
                      {r}
                    </span>
                  ))}
                </div>
                <Button
                  className="mt-2 w-fit"
                  size="sm"
                  disabled={selecting !== null}
                  onClick={() => void select(rec)}
                >
                  {selecting === rec.venue.id ? "Proposing…" : "Propose this venue"}
                </Button>
              </CardContent>
            </div>
          </Card>
        ))
      )}
    </div>
  )
}

function ConfirmedView({ plan }: { plan: DatePlan }) {
  const venue = plan.selectedVenue
  return (
    <Card className="overflow-hidden">
      {venue?.imageUrl && (
        <div className="relative aspect-[2/1]">
          <Image src={venue.imageUrl || "/placeholder.svg"} alt={venue.name} fill sizes="640px" className="object-cover" />
        </div>
      )}
      <CardContent className="space-y-4 py-6">
        <Badge variant="success">
          <Check className="size-3" />
          Date confirmed
        </Badge>
        <div>
          <h2 className="font-serif text-2xl font-medium text-foreground">{venue?.name}</h2>
          <p className="flex items-center gap-1 text-sm text-muted-foreground">
            <MapPin className="size-3.5" />
            {venue?.suburb}
          </p>
        </div>
        {plan.scheduledFor && (
          <p className="flex items-center gap-2 text-sm text-foreground">
            <Clock className="size-4 text-primary" />
            {new Date(plan.scheduledFor).toLocaleString([], {
              weekday: "long",
              month: "long",
              day: "numeric",
              hour: "numeric",
              minute: "2-digit",
            })}
          </p>
        )}
        <div className="rounded-xl bg-secondary/60 p-4 text-sm leading-relaxed text-muted-foreground">
          Tell a friend where you&apos;re going, meet in a public place, and arrange your own transport. Have a
          wonderful time.
        </div>
        <div className="flex flex-wrap gap-3">
          {venue?.reservationUrl && (
            <Button variant="outline" render={<a href={venue.reservationUrl} target="_blank" rel="noreferrer" />}>
              View venue details
            </Button>
          )}
          <Button
            variant="ghost"
            render={
              <Link href={`/app/feedback?match=${plan.matchId}&date=${plan.id}`} />
            }
          >
            Submit post-date feedback
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

export default function DatesPage() {
  return (
    <Suspense fallback={<div className="mx-auto h-96 max-w-2xl animate-pulse rounded-2xl border border-border bg-card" />}>
      <DatesInner />
    </Suspense>
  )
}
