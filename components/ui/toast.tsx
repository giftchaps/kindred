"use client"

import * as React from "react"
import { createPortal } from "react-dom"
import { CheckCircle2, AlertCircle, Info, X } from "lucide-react"
import { cn } from "@/lib/utils"

type ToastVariant = "success" | "error" | "info"

interface ToastItem {
  id: number
  title: string
  description?: string
  variant: ToastVariant
}

type Listener = (toasts: ToastItem[]) => void

let toasts: ToastItem[] = []
let listeners: Listener[] = []
let counter = 0

function emit() {
  for (const l of listeners) l(toasts)
}

export function toast(input: { title: string; description?: string; variant?: ToastVariant }) {
  const item: ToastItem = {
    id: ++counter,
    title: input.title,
    description: input.description,
    variant: input.variant ?? "info",
  }
  toasts = [...toasts, item]
  emit()
  setTimeout(() => {
    toasts = toasts.filter((t) => t.id !== item.id)
    emit()
  }, 4200)
}

const icons = {
  success: CheckCircle2,
  error: AlertCircle,
  info: Info,
}

export function Toaster() {
  const [items, setItems] = React.useState<ToastItem[]>([])
  const [mounted, setMounted] = React.useState(false)

  React.useEffect(() => {
    setMounted(true)
    const listener: Listener = (t) => setItems([...t])
    listeners.push(listener)
    return () => {
      listeners = listeners.filter((l) => l !== listener)
    }
  }, [])

  if (!mounted) return null

  return createPortal(
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-[100] flex flex-col items-center gap-2 p-4 sm:items-end sm:p-6">
      {items.map((item) => {
        const Icon = icons[item.variant]
        return (
          <div
            key={item.id}
            role="status"
            className={cn(
              "pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl border border-border bg-popover p-4 shadow-lg",
              "animate-in slide-in-from-bottom-2 fade-in duration-300",
            )}
          >
            <Icon
              className={cn(
                "mt-0.5 size-5 shrink-0",
                item.variant === "success" && "text-success",
                item.variant === "error" && "text-destructive",
                item.variant === "info" && "text-primary",
              )}
              aria-hidden="true"
            />
            <div className="flex-1">
              <p className="text-sm font-medium text-popover-foreground">{item.title}</p>
              {item.description ? (
                <p className="mt-0.5 text-sm leading-relaxed text-muted-foreground">{item.description}</p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => {
                toasts = toasts.filter((t) => t.id !== item.id)
                emit()
              }}
              className="text-muted-foreground transition-colors hover:text-foreground"
              aria-label="Dismiss notification"
            >
              <X className="size-4" />
            </button>
          </div>
        )
      })}
    </div>,
    document.body,
  )
}
