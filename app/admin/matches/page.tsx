"use client"

import * as React from "react"
import { Sparkles, MessageCircle } from "lucide-react"
import { useAdminMetrics } from "@/lib/hooks"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { DataTable, THead, TRow, TCell, EmptyRow } from "@/components/admin/data-table"

const MOCK_ADMIN_MATCHES = [
  {
    id: "m001",
    memberA: "Anesu",
    memberB: "Tariro",
    status: "new",
    compatibility: 87,
    introducedAt: "2026-08-13",
    conversationStarted: false,
  },
  {
    id: "m002",
    memberA: "Anesu",
    memberB: "Chiedza",
    status: "mutual",
    compatibility: 90,
    introducedAt: "2026-07-28",
    conversationStarted: true,
  },
  {
    id: "m003",
    memberA: "Farai",
    memberB: "Rutendo",
    status: "awaiting_them",
    compatibility: 81,
    introducedAt: "2026-08-09",
    conversationStarted: false,
  },
  {
    id: "m004",
    memberA: "Tinashe",
    memberB: "Kuda",
    status: "declined",
    compatibility: 62,
    introducedAt: "2026-08-01",
    conversationStarted: false,
  },
]

const STATUS_VARIANT: Record<string, "success" | "gold" | "muted" | "destructive"> = {
  new: "gold",
  awaiting_them: "gold",
  mutual: "success",
  connection: "success",
  declined: "muted",
  expired: "muted",
}

const STATUS_LABEL: Record<string, string> = {
  new: "New",
  awaiting_them: "Pending",
  mutual: "Mutual",
  connection: "Connected",
  declined: "Declined",
  expired: "Expired",
}

export default function AdminMatchesPage() {
  const { data: metrics } = useAdminMetrics()
  const introductions = metrics?.find((m) => m.key === "introductions")
  const mutual = metrics?.find((m) => m.key === "mutual")
  const dates = metrics?.find((m) => m.key === "dates")

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <MetricCard label="Total introductions" value={introductions?.value ?? 0} />
        <MetricCard label="Mutual matches" value={mutual?.value ?? 0} />
        <MetricCard label="Dates planned" value={dates?.value ?? 0} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Sparkles className="size-4.5 text-muted-foreground" />
            Recent introductions
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <DataTable>
            <THead columns={["Members", "Status", "Compatibility", "Introduced", "Conversation"]} />
            <tbody>
              {MOCK_ADMIN_MATCHES.length === 0 ? (
                <EmptyRow colSpan={5} label="No matches yet." />
              ) : (
                MOCK_ADMIN_MATCHES.map((m) => (
                  <TRow key={m.id}>
                    <TCell>
                      <span className="font-medium text-foreground">
                        {m.memberA} &amp; {m.memberB}
                      </span>
                    </TCell>
                    <TCell>
                      <Badge variant={STATUS_VARIANT[m.status] ?? "muted"}>
                        {STATUS_LABEL[m.status] ?? m.status}
                      </Badge>
                    </TCell>
                    <TCell>
                      <span className="font-medium text-foreground">{m.compatibility}%</span>
                    </TCell>
                    <TCell className="text-muted-foreground">
                      {new Date(m.introducedAt).toLocaleDateString(undefined, {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}
                    </TCell>
                    <TCell>
                      {m.conversationStarted ? (
                        <MessageCircle className="size-4 text-success" />
                      ) : (
                        <span className="text-xs text-muted-foreground">Not started</span>
                      )}
                    </TCell>
                  </TRow>
                ))
              )}
            </tbody>
          </DataTable>
        </CardContent>
      </Card>
    </div>
  )
}

function MetricCard({ label, value }: { label: string; value: number }) {
  return (
    <Card>
      <CardContent className="p-5">
        <p className="text-sm text-muted-foreground">{label}</p>
        <p className="mt-2 font-serif text-3xl font-semibold text-foreground">
          {value.toLocaleString()}
        </p>
      </CardContent>
    </Card>
  )
}
