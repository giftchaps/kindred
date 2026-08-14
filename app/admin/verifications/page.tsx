"use client"

import * as React from "react"
import { Check, X } from "lucide-react"
import { useAdminVerifications } from "@/lib/hooks"
import { services } from "@/services"
import { toast } from "@/components/ui/toast"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Tabs } from "@/components/ui/tabs"
import { DataTable, THead, TRow, TCell, EmptyRow } from "@/components/admin/data-table"
import type { VerificationStatus } from "@/types"

const STATUS_VARIANT: Record<VerificationStatus, "success" | "gold" | "muted" | "destructive"> = {
  verified: "success",
  pending: "gold",
  started: "gold",
  needs_info: "destructive",
  rejected: "destructive",
  not_started: "muted",
}

export default function AdminVerificationsPage() {
  const { data = [], mutate } = useAdminVerifications()
  const [tab, setTab] = React.useState("pending")

  const filtered = data.filter((r) =>
    tab === "all" ? true : tab === "pending" ? r.status === "pending" : r.status === tab,
  )

  async function decide(id: string, action: "approve" | "reject") {
    const nextStatus: VerificationStatus = action === "approve" ? "verified" : "rejected"

    // Optimistic update
    await mutate(
      async () => {
        await (action === "approve"
          ? services.admin.approveVerification(id)
          : services.admin.rejectVerification(id))
        return data.map((r) => (r.id === id ? { ...r, status: nextStatus } : r))
      },
      { optimisticData: data.map((r) => (r.id === id ? { ...r, status: nextStatus } : r)), rollbackOnError: true },
    )

    toast({
      title: action === "approve" ? "Approved" : "Rejected",
      description: action === "approve" ? "Member has been verified." : "Submission was rejected.",
      variant: action === "approve" ? "success" : "error",
    })
  }

  return (
    <div className="space-y-5">
      <Tabs
        value={tab}
        onValueChange={setTab}
        tabs={[
          { value: "pending", label: "Pending" },
          { value: "verified", label: "Approved" },
          { value: "rejected", label: "Rejected" },
          { value: "all", label: "All" },
        ]}
      />

      <DataTable>
        <THead columns={["Member", "Layer", "Method", "Submitted", "Status", "Action"]} />
        <tbody>
          {filtered.length === 0 ? (
            <EmptyRow colSpan={6} label="Nothing in this queue." />
          ) : (
            filtered.map((r) => (
              <TRow key={r.id}>
                <TCell className="font-medium text-foreground">{r.firstName}</TCell>
                <TCell className="capitalize text-muted-foreground">{r.layer}</TCell>
                <TCell className="capitalize text-muted-foreground">{r.method?.replace(/_/g, " ") ?? "—"}</TCell>
                <TCell className="text-muted-foreground">
                  {new Date(r.submittedAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}
                </TCell>
                <TCell>
                  <Badge variant={STATUS_VARIANT[r.status]}>
                    {r.status === "pending" ? "In review" : r.status}
                  </Badge>
                </TCell>
                <TCell>
                  {r.status === "pending" ? (
                    <div className="flex gap-2">
                      <Button size="sm" variant="outline" className="bg-transparent" onClick={() => decide(r.id, "approve")}>
                        <Check className="size-3.5" />
                        Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-destructive hover:bg-destructive/5"
                        onClick={() => decide(r.id, "reject")}
                      >
                        <X className="size-3.5" />
                        Reject
                      </Button>
                    </div>
                  ) : (
                    <span className="text-xs text-muted-foreground">Reviewed</span>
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
