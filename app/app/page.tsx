"use client"

import * as React from "react"
import Link from "next/link"
import { mutate } from "swr"
import { ArrowRight, MessageCircle, ShieldCheck, Sparkles, CalendarDays } from "lucide-react"
import { useCurrentMatch, useVerificationSummary, useConversations, useProfile } from "@/lib/hooks"
import { services } from "@/services"
import { MatchCard } from "@/components/app/match-card"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { toast } from "@/components/ui/toast"

export default function DashboardPage() {
  const { data: profile } = useProfile()
  const { data: match, isLoading } = useCurrentMatch()
  const { data: summary } = useVerificationSummary()
  const { data: conversations } = useConversations()
  const [pending, setPending] = React.useState(false)

  const verifiedCount = summary
    ? Object.values(summary).filter((s) => s === "verified").length
    : 0
  const unread = conversations?.reduce((sum, c) => sum + c.unreadCount, 0) ?? 0

  async function handleDecision(decision: "interested" | "not_interested" | "maybe_later") {
    if (!match) return
    setPending(true)
    try {
      await services.matching.decide(match.id, { decision })
      await mutate("match-current")
      await mutate("matches")
      toast({
        title:
          decision === "interested"
            ? "Interest sent"
            : decision === "maybe_later"
              ? "Saved for later"
              : "Introduction passed",
        description:
          decision === "interested"
            ? "We'll notify you the moment they respond."
            : "We'll use this to refine future introductions.",
      })
    } catch {
      toast({ title: "Something went wrong", description: "Please try again.", variant: "error" })
    } finally {
      setPending(false)
    }
  }

  const hour = new Date().getHours()
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening"

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <div>
        <p className="text-sm text-muted-foreground">{greeting},</p>
        <h2 className="font-serif text-3xl font-medium text-foreground">{profile?.firstName ?? "there"}</h2>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard
          icon={ShieldCheck}
          label="Verification"
          value={`${verifiedCount}/4 layers`}
          href="/app/verification"
        />
        <StatCard icon={MessageCircle} label="Unread messages" value={String(unread)} href="/app/messages" />
        <StatCard icon={CalendarDays} label="Upcoming dates" value="View" href="/app/dates" />
      </div>

      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-2 font-serif text-xl font-medium text-foreground">
            <Sparkles className="size-5 text-primary" />
            This week&apos;s introduction
          </h3>
          <Link
            href="/app/matches"
            className="flex items-center gap-1 text-sm font-medium text-primary hover:underline"
          >
            All matches
            <ArrowRight className="size-4" />
          </Link>
        </div>

        {isLoading ? (
          <div className="h-96 animate-pulse rounded-2xl border border-border bg-card" />
        ) : match ? (
          <MatchCard match={match} onDecision={handleDecision} pending={pending} />
        ) : (
          <Card>
            <CardContent className="flex flex-col items-center gap-3 py-16 text-center">
              <Sparkles className="size-8 text-muted-foreground" />
              <p className="font-serif text-lg text-foreground">No new introduction right now</p>
              <p className="max-w-sm text-pretty text-sm leading-relaxed text-muted-foreground">
                Our matchmakers are curating your next introduction. We only send one when it&apos;s genuinely worth
                your time.
              </p>
            </CardContent>
          </Card>
        )}
      </section>
    </div>
  )
}

function StatCard({
  icon: Icon,
  label,
  value,
  href,
}: {
  icon: React.ComponentType<{ className?: string }>
  label: string
  value: string
  href: string
}) {
  return (
    <Link href={href}>
      <Card className="transition-colors hover:border-primary/40">
        <CardContent className="flex items-center gap-3 py-4">
          <span className="flex size-10 items-center justify-center rounded-full bg-secondary text-primary">
            <Icon className="size-5" />
          </span>
          <div>
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className="font-medium text-foreground">{value}</p>
          </div>
        </CardContent>
      </Card>
    </Link>
  )
}
