"use client"

import * as React from "react"
import { usePathname, useRouter } from "next/navigation"
import { MapPin, X } from "lucide-react"
import { useSession } from "@/lib/session"
import { useGeolocation } from "@/lib/hooks/use-geolocation"
import { AppSidebar } from "./app-sidebar"
import { AppTopbar } from "./app-topbar"
import { MobileNav } from "./mobile-nav"
import { Logo } from "@/components/logo"

const TITLES: Record<string, string> = {
  "/app": "Today",
  "/app/matches": "Your matches",
  "/app/messages": "Messages",
  "/app/dates": "Dates",
  "/app/profile": "Your profile",
  "/app/verification": "Verification",
  "/app/membership": "Membership",
  "/app/settings": "Settings",
}

function titleFor(pathname: string) {
  if (TITLES[pathname]) return TITLES[pathname]
  const match = Object.keys(TITLES)
    .filter((k) => k !== "/app")
    .find((k) => pathname.startsWith(k))
  return match ? TITLES[match] : "Kindred"
}

function LocationBanner() {
  const { state, requestLocation } = useGeolocation()
  const [dismissed, setDismissed] = React.useState(false)

  // Only show the banner when the browser is waiting for explicit user permission
  if (dismissed || state === "granted" || state === "requesting" || state === "unavailable") {
    return null
  }

  if (state === "denied") {
    return (
      <div className="flex items-center gap-3 bg-amber-50 px-5 py-2.5 text-sm text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
        <MapPin className="size-4 shrink-0" />
        <span className="flex-1">
          Location access was denied. Enable it in your browser settings to improve match quality and date venue suggestions.
        </span>
        <button
          onClick={() => setDismissed(true)}
          aria-label="Dismiss"
          className="shrink-0 rounded p-0.5 hover:bg-amber-100 dark:hover:bg-amber-900"
        >
          <X className="size-4" />
        </button>
      </div>
    )
  }

  // state === "idle" — permission not yet requested
  return (
    <div className="flex items-center gap-3 bg-primary/5 px-5 py-2.5 text-sm text-foreground">
      <MapPin className="size-4 shrink-0 text-primary" />
      <span className="flex-1">
        Share your location to improve match quality and get venue suggestions near you.
      </span>
      <button
        onClick={requestLocation}
        className="shrink-0 rounded-full bg-primary px-3 py-1 text-xs font-medium text-primary-foreground hover:bg-primary/90"
      >
        Allow
      </button>
      <button
        onClick={() => setDismissed(true)}
        aria-label="Dismiss"
        className="shrink-0 rounded p-0.5 hover:bg-secondary"
      >
        <X className="size-4" />
      </button>
    </div>
  )
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { loading, session } = useSession()
  const router = useRouter()
  const pathname = usePathname()

  React.useEffect(() => {
    if (!loading && !session) {
      router.replace("/sign-in")
    }
  }, [loading, session, router])

  if (loading || !session) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-4">
          <Logo href="/" />
          <div className="size-6 animate-spin rounded-full border-2 border-muted border-t-primary" aria-label="Loading" />
        </div>
      </div>
    )
  }

  return (
    <div className="flex min-h-screen bg-background">
      <AppSidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <AppTopbar title={titleFor(pathname)} />
        <LocationBanner />
        <main className="flex-1 px-5 pb-24 pt-6 lg:px-8 lg:pb-10">{children}</main>
        <MobileNav />
      </div>
    </div>
  )
}
