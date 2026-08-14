"use client"

import * as React from "react"
import { usePathname, useRouter } from "next/navigation"
import { useSession } from "@/lib/session"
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
        <main className="flex-1 px-5 pb-24 pt-6 lg:px-8 lg:pb-10">{children}</main>
        <MobileNav />
      </div>
    </div>
  )
}
