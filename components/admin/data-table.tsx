"use client"

import * as React from "react"
import { cn } from "@/lib/utils"

export function DataTable({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("overflow-hidden rounded-xl border border-border bg-card", className)}>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">{children}</table>
      </div>
    </div>
  )
}

export function THead({ columns }: { columns: string[] }) {
  return (
    <thead>
      <tr className="border-b border-border bg-muted/50 text-left">
        {columns.map((c) => (
          <th key={c} className="whitespace-nowrap px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {c}
          </th>
        ))}
      </tr>
    </thead>
  )
}

export function TRow({ children }: { children: React.ReactNode }) {
  return <tr className="border-b border-border last:border-0 transition-colors hover:bg-muted/30">{children}</tr>
}

export function TCell({ children, className }: { children: React.ReactNode; className?: string }) {
  return <td className={cn("whitespace-nowrap px-4 py-3 text-card-foreground", className)}>{children}</td>
}

export function EmptyRow({ colSpan, label }: { colSpan: number; label: string }) {
  return (
    <tr>
      <td colSpan={colSpan} className="px-4 py-12 text-center text-sm text-muted-foreground">
        {label}
      </td>
    </tr>
  )
}
