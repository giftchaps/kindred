"use client"

import { TrendingUp, TrendingDown, ShieldCheck, Flag, ArrowRight } from "lucide-react"
import Link from "next/link"
import { useAdminMetrics, useAdminVerifications, useAdminReports } from "@/lib/hooks"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"

export default function AdminOverview() {
  const { data: metrics } = useAdminMetrics()
  const { data: verifications } = useAdminVerifications()
  const { data: reports } = useAdminReports()

  const pendingVerifications = verifications?.filter((v) => v.status === "pending").length ?? 0
  const openReports = reports?.filter((r) => r.status === "open").length ?? 0

  return (
    <div className="space-y-8">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {metrics?.map((m) => {
          const positive = (m.deltaPct ?? 0) >= 0
          return (
            <Card key={m.label}>
              <CardContent className="p-5">
                <p className="text-sm text-muted-foreground">{m.label}</p>
                <p className="mt-2 font-serif text-3xl font-semibold text-foreground">
                  {m.value.toLocaleString()}
                </p>
                {m.deltaPct !== undefined ? (
                  <p
                    className={cn(
                      "mt-1.5 flex items-center gap-1 text-xs font-medium",
                      positive ? "text-success" : "text-destructive",
                    )}
                  >
                    {positive ? <TrendingUp className="size-3.5" /> : <TrendingDown className="size-3.5" />}
                    {Math.abs(m.deltaPct)}% vs last month
                  </p>
                ) : null}
              </CardContent>
            </Card>
          )
        })}
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <QueueCard
          href="/admin/verifications"
          icon={<ShieldCheck className="size-5" />}
          title="Verification queue"
          count={pendingVerifications}
          countLabel="awaiting review"
          tone="gold"
        />
        <QueueCard
          href="/admin/reports"
          icon={<Flag className="size-5" />}
          title="Open reports"
          count={openReports}
          countLabel="need attention"
          tone="destructive"
        />
      </div>

      <Card>
        <CardContent className="p-6">
          <h3 className="font-serif text-lg font-medium text-foreground">Recent verification submissions</h3>
          <ul className="mt-4 divide-y divide-border">
            {verifications?.slice(0, 5).map((v) => (
              <li key={v.id} className="flex items-center justify-between py-3">
                <div>
                  <p className="text-sm font-medium text-foreground">{v.firstName}</p>
                  <p className="text-xs capitalize text-muted-foreground">
                    {v.layer} {v.method ? `· ${v.method.replace(/_/g, " ")}` : ""}
                  </p>
                </div>
                <Badge
                  variant={v.status === "verified" ? "success" : v.status === "pending" ? "gold" : "muted"}
                >
                  {v.status === "pending" ? "In review" : v.status}
                </Badge>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  )
}

function QueueCard({
  href,
  icon,
  title,
  count,
  countLabel,
  tone,
}: {
  href: string
  icon: React.ReactNode
  title: string
  count: number
  countLabel: string
  tone: "gold" | "destructive"
}) {
  return (
    <Link href={href}>
      <Card className="transition-shadow hover:shadow-md">
        <CardContent className="flex items-center gap-4 p-6">
          <span
            className={cn(
              "flex size-12 shrink-0 items-center justify-center rounded-full",
              tone === "gold" ? "bg-gold/15 text-gold-foreground" : "bg-destructive/10 text-destructive",
            )}
          >
            {icon}
          </span>
          <div className="flex-1">
            <p className="font-medium text-foreground">{title}</p>
            <p className="text-sm text-muted-foreground">
              <span className="font-semibold text-foreground">{count}</span> {countLabel}
            </p>
          </div>
          <ArrowRight className="size-5 text-muted-foreground" />
        </CardContent>
      </Card>
    </Link>
  )
}
