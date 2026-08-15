"use client"

import * as React from "react"
import Link from "next/link"
import Image from "next/image"
import { mutate } from "swr"
import { MessageCircle, Sparkles } from "lucide-react"
import { useCurrentMatch, useMatchHistory } from "@/lib/hooks"
import { services } from "@/services"
import { toast } from "@/components/ui/toast"
import { MatchCard } from "@/components/app/match-card"
import { CompatibilityRing } from "@/components/app/compatibility-ring"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import { Tabs } from "@/components/ui/tabs"
import type { Match } from "@/types"

export default function MatchesPage() {
  const { data: current, isLoading } = useCurrentMatch()
  const { data: history } = useMatchHistory()
  const [pending, setPending] = React.useState(false)

  const [tab, setTab] = React.useState("current")
  const connections = (history ?? []).filter((m) => m.status === "mutual" || m.status === "connection")
  const past = (history ?? []).filter((m) => m.status === "declined" || m.status === "expired")

  async function handleDecision(id: string, decision: "interested" | "not_interested" | "maybe_later") {
    setPending(true)
    try {
      await services.matching.decide(id, { decision })
      await mutate("match-current")
      await mutate("match-history")
      toast({ title: decision === "interested" ? "Interest sent" : "Noted", variant: "success" })
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="mx-auto max-w-5xl">
      <Tabs
        value={tab}
        onValueChange={setTab}
        tabs={[
          { value: "current", label: "Current" },
          { value: "connections", label: "Connections" },
          { value: "past", label: "Past" },
        ]}
      />

      {tab === "current" && (
        <div className="mt-6">
          {isLoading ? (
            <div className="h-96 animate-pulse rounded-2xl border border-border bg-card" />
          ) : current ? (
            <MatchCard match={current} onDecision={(d) => handleDecision(current.id, d)} pending={pending} />
          ) : (
            <EmptyState
              title="No current introduction"
              body="Your matchmaker is preparing your next introduction. We send one at a time, only when it's right."
            />
          )}
        </div>
      )}

      {tab === "connections" && (
        <div className="mt-6">
          {connections.length ? (
            <div className="grid gap-4 sm:grid-cols-2">
              {connections.map((m) => (
                <ConnectionCard key={m.id} match={m} />
              ))}
            </div>
          ) : (
            <EmptyState
              title="No connections yet"
              body="When you and an introduction both express interest, they'll appear here and a conversation opens."
            />
          )}
        </div>
      )}

      {tab === "past" && (
        <div className="mt-6">
          {past.length ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {past.map((m) => (
                <Card key={m.id} className="opacity-80">
                  <CardContent className="flex items-center gap-3 py-4">
                    <Image
                      src={m.candidate.photos[0] || "/images/member-farai.png"}
                      alt={m.candidate.firstName}
                      width={48}
                      height={48}
                      className="size-12 rounded-full object-cover"
                    />
                    <div className="min-w-0">
                      <p className="truncate font-medium text-foreground">
                        {m.candidate.firstName}, {m.candidate.age}
                      </p>
                      <Badge variant="muted" className="mt-1">
                        {m.status === "declined" ? "Not a match" : "Expired"}
                      </Badge>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : (
            <EmptyState title="Nothing here yet" body="Introductions you pass on will be listed here." />
          )}
        </div>
      )}
    </div>
  )
}

function ConnectionCard({ match }: { match: Match }) {
  const { candidate } = match
  return (
    <Card>
      <CardContent className="flex flex-col gap-4 py-5">
        <div className="flex items-center gap-3">
          <Image
            src={candidate.photos[0] || "/images/member-rutendo.png"}
            alt={candidate.firstName}
            width={56}
            height={56}
            className="size-14 rounded-full object-cover"
          />
          <div className="min-w-0 flex-1">
            <p className="font-serif text-lg font-medium text-foreground">
              {candidate.firstName}, {candidate.age}
            </p>
            <p className="truncate text-sm text-muted-foreground">{candidate.professionDisplay}</p>
          </div>
          <CompatibilityRing score={match.compatibility.overall} size={48} />
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="success">
            <Sparkles className="size-3" />
            Mutual interest
          </Badge>
        </div>
        <Link
          href={match.conversationId ? `/app/messages?c=${match.conversationId}` : "/app/messages"}
          className={buttonVariants({ className: "w-full" })}
        >
          <MessageCircle className="size-4" />
          Open conversation
        </Link>
      </CardContent>
    </Card>
  )
}

function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <Card>
      <CardContent className="flex flex-col items-center gap-3 py-16 text-center">
        <Sparkles className="size-8 text-muted-foreground" />
        <p className="font-serif text-lg text-foreground">{title}</p>
        <p className="max-w-sm text-pretty text-sm leading-relaxed text-muted-foreground">{body}</p>
      </CardContent>
    </Card>
  )
}
