"use client"

import * as React from "react"
import Link from "next/link"
import { Bell, LogOut, ChevronDown } from "lucide-react"
import { useSession } from "@/lib/session"
import { useNotifications, useProfile } from "@/lib/hooks"
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar"
import { cn } from "@/lib/utils"

export function AppTopbar({ title }: { title: string }) {
  const { user, signOut } = useSession()
  const { data: profile } = useProfile()
  const { data: notifications } = useNotifications()
  const displayName = profile?.firstName ?? "Member"
  const [menuOpen, setMenuOpen] = React.useState(false)
  const [notifOpen, setNotifOpen] = React.useState(false)
  const unread = notifications?.filter((n) => !n.read).length ?? 0

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-border bg-background/90 px-5 backdrop-blur lg:px-8">
      <h1 className="font-serif text-xl font-medium text-foreground">{title}</h1>

      <div className="flex items-center gap-2">
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setNotifOpen((v) => !v)
              setMenuOpen(false)
            }}
            className="relative flex size-10 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            aria-label="Notifications"
          >
            <Bell className="size-5" />
            {unread > 0 && (
              <span className="absolute right-1.5 top-1.5 flex size-4 items-center justify-center rounded-full bg-primary text-[0.6rem] font-semibold text-primary-foreground">
                {unread}
              </span>
            )}
          </button>
          {notifOpen && (
            <div className="absolute right-0 mt-2 w-80 overflow-hidden rounded-xl border border-border bg-popover shadow-lg">
              <div className="border-b border-border px-4 py-3 text-sm font-semibold text-popover-foreground">
                Notifications
              </div>
              <ul className="max-h-96 divide-y divide-border overflow-y-auto">
                {(notifications ?? []).slice(0, 6).map((n) => (
                  <li key={n.id} className={cn("px-4 py-3", !n.read && "bg-secondary/50")}>
                    <p className="text-sm font-medium text-popover-foreground">{n.title}</p>
                    <p className="text-pretty text-xs leading-relaxed text-muted-foreground">{n.body}</p>
                  </li>
                ))}
                {(notifications?.length ?? 0) === 0 && (
                  <li className="px-4 py-6 text-center text-sm text-muted-foreground">You&apos;re all caught up.</li>
                )}
              </ul>
            </div>
          )}
        </div>

        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setMenuOpen((v) => !v)
              setNotifOpen(false)
            }}
            className="flex items-center gap-2 rounded-full py-1 pl-1 pr-2 transition-colors hover:bg-secondary"
          >
            <Avatar className="size-9">
              {profile?.photos?.[0] ? (
                <AvatarImage src={profile.photos[0] || "/placeholder.svg"} alt={displayName} />
              ) : (
                <AvatarFallback>{displayName.charAt(0)}</AvatarFallback>
              )}
            </Avatar>
            <ChevronDown className="size-4 text-muted-foreground" />
          </button>
          {menuOpen && (
            <div className="absolute right-0 mt-2 w-56 overflow-hidden rounded-xl border border-border bg-popover shadow-lg">
              <div className="border-b border-border px-4 py-3">
                <p className="text-sm font-semibold text-popover-foreground">{displayName}</p>
                <p className="truncate text-xs text-muted-foreground">{user?.email}</p>
              </div>
              <Link
                href="/app/profile"
                onClick={() => setMenuOpen(false)}
                className="block px-4 py-2.5 text-sm text-popover-foreground transition-colors hover:bg-secondary"
              >
                View profile
              </Link>
              <Link
                href="/app/settings"
                onClick={() => setMenuOpen(false)}
                className="block px-4 py-2.5 text-sm text-popover-foreground transition-colors hover:bg-secondary"
              >
                Settings
              </Link>
              <button
                type="button"
                onClick={() => void signOut()}
                className="flex w-full items-center gap-2 border-t border-border px-4 py-2.5 text-left text-sm text-destructive transition-colors hover:bg-secondary"
              >
                <LogOut className="size-4" />
                Sign out
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}
