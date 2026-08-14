"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  LayoutDashboard,
  Heart,
  MessageCircle,
  CalendarDays,
  UserCircle,
  ShieldCheck,
  Crown,
  Settings,
} from "lucide-react"
import { Logo } from "@/components/logo"
import { cn } from "@/lib/utils"

const nav = [
  { href: "/app", label: "Today", icon: LayoutDashboard },
  { href: "/app/matches", label: "Matches", icon: Heart },
  { href: "/app/messages", label: "Messages", icon: MessageCircle },
  { href: "/app/dates", label: "Dates", icon: CalendarDays },
  { href: "/app/profile", label: "Profile", icon: UserCircle },
  { href: "/app/verification", label: "Verification", icon: ShieldCheck },
  { href: "/app/membership", label: "Membership", icon: Crown },
  { href: "/app/settings", label: "Settings", icon: Settings },
]

export function AppSidebar() {
  const pathname = usePathname()

  return (
    <aside className="hidden w-64 shrink-0 flex-col border-r border-border bg-card lg:flex">
      <div className="flex h-16 items-center border-b border-border px-6">
        <Logo href="/app" />
      </div>
      <nav className="flex-1 space-y-1 p-4" aria-label="Main navigation">
        {nav.map((item) => {
          const active = item.href === "/app" ? pathname === "/app" : pathname.startsWith(item.href)
          const Icon = item.icon
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                active
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-secondary hover:text-foreground",
              )}
            >
              <Icon className="size-[18px]" />
              {item.label}
            </Link>
          )
        })}
      </nav>
      <div className="border-t border-border p-4">
        <p className="text-pretty text-xs leading-relaxed text-muted-foreground">
          Introductions are curated. One meaningful match at a time.
        </p>
      </div>
    </aside>
  )
}
