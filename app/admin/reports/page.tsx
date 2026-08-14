"use client"

import { useAdminReports } from "@/lib/hooks"
import { services } from "@/services"
import { toast } from "@/components/ui/toast"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { DataTable, THead, TRow, TCell, EmptyRow } from "@/components/admin/data-table"
import type { AdminReportRow, ReportReason } from "@/types"

const REASON_LABELS: Record<ReportReason, string> = {
  harassment: "Harassment",
  fake_identity: "Fake identity",
  inappropriate_content: "Inappropriate content",
  dishonesty: "Dishonesty",
  scam: "Scam",
  safety_concern: "Safety concern",
  other: "Other",
}

const STATUS_VARIANT: Record<AdminReportRow["status"], "destructive" | "gold" | "success"> = {
  open: "destructive",
  reviewing: "gold",
  resolved: "success",
}

export default function AdminReportsPage() {
  const { data = [], mutate } = useAdminReports()

  async function resolve(id: string) {
    await mutate(
      async () => {
        await services.admin.resolveReport(id)
        return data.map((r) => (r.id === id ? { ...r, status: "resolved" as const } : r))
      },
      {
        optimisticData: data.map((r) => (r.id === id ? { ...r, status: "resolved" as const } : r)),
        rollbackOnError: true,
      },
    )
    toast({ title: "Report resolved", variant: "info" })
  }

  return (
    <div className="space-y-5">
      <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
        Every report is reviewed by a human. Serious safety concerns and fake-identity reports take priority and can
        trigger immediate suspension pending review.
      </p>

      <DataTable>
        <THead columns={["Reporter", "Reported member", "Reason", "Filed", "Status", "Action"]} />
        <tbody>
          {data.length === 0 ? (
            <EmptyRow colSpan={6} label="No reports filed." />
          ) : (
            data.map((r) => (
              <TRow key={r.id}>
                <TCell className="text-muted-foreground">{r.reporter}</TCell>
                <TCell className="font-medium text-foreground">{r.target}</TCell>
                <TCell className="text-muted-foreground">{REASON_LABELS[r.reason]}</TCell>
                <TCell className="text-muted-foreground">
                  {new Date(r.createdAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}
                </TCell>
                <TCell>
                  <Badge variant={STATUS_VARIANT[r.status]} className="capitalize">
                    {r.status}
                  </Badge>
                </TCell>
                <TCell>
                  {r.status !== "resolved" ? (
                    <Button size="sm" variant="ghost" onClick={() => resolve(r.id)}>
                      Resolve
                    </Button>
                  ) : (
                    <span className="text-xs text-muted-foreground">Closed</span>
                  )}
                </TCell>
              </TRow>
            ))
          )}
        </tbody>
      </DataTable>
    </div>
  )
}
