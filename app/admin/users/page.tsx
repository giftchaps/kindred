"use client"

import * as React from "react"
import { Search, BadgeCheck } from "lucide-react"
import { useAdminUsers } from "@/lib/hooks"
import { Input } from "@/components/ui/input"
import { Select } from "@/components/ui/select"
import { Badge } from "@/components/ui/badge"
import { DataTable, THead, TRow, TCell, EmptyRow } from "@/components/admin/data-table"
import type { AdminUserRow } from "@/types"

const STATUS_VARIANT: Record<string, "success" | "gold" | "muted" | "destructive"> = {
  active: "success",
  pending: "gold",
  paused: "muted",
  deactivated: "muted",
  suspended: "destructive",
  banned: "destructive",
}

export default function AdminUsersPage() {
  const { data: users } = useAdminUsers()
  const [query, setQuery] = React.useState("")
  const [status, setStatus] = React.useState("all")

  const filtered = (users ?? []).filter((u) => {
    const matchesQuery =
      !query ||
      `${u.firstName} ${u.email} ${u.profession} ${u.city}`.toLowerCase().includes(query.toLowerCase())
    const matchesStatus = status === "all" || u.status === status
    return matchesQuery && matchesStatus
  })

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name, email, profession, or city"
            className="pl-9"
          />
        </div>
        <Select value={status} onChange={(e) => setStatus(e.target.value)} className="sm:w-48">
          <option value="all">All statuses</option>
          <option value="active">Active</option>
          <option value="pending">Pending</option>
          <option value="paused">Paused</option>
          <option value="suspended">Suspended</option>
          <option value="banned">Banned</option>
        </Select>
      </div>

      <DataTable>
        <THead columns={["Member", "Profession", "City", "Status", "Joined"]} />
        <tbody>
          {filtered.length === 0 ? (
            <EmptyRow colSpan={5} label="No members match your filters." />
          ) : (
            filtered.map((u: AdminUserRow) => (
              <TRow key={u.id}>
                <TCell>
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-foreground">{u.firstName}</span>
                    {u.verified ? <BadgeCheck className="size-4 text-gold" /> : null}
                  </div>
                  <span className="text-xs text-muted-foreground">{u.email}</span>
                </TCell>
                <TCell className="text-muted-foreground">{u.profession}</TCell>
                <TCell className="text-muted-foreground">{u.city}</TCell>
                <TCell>
                  <Badge variant={STATUS_VARIANT[u.status] ?? "muted"} className="capitalize">
                    {u.status}
                  </Badge>
                </TCell>
                <TCell className="text-muted-foreground">
                  {new Date(u.joinedAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}
                </TCell>
              </TRow>
            ))
          )}
        </tbody>
      </DataTable>

      <p className="text-xs text-muted-foreground">
        Showing {filtered.length} of {users?.length ?? 0} members
      </p>
    </div>
  )
}
