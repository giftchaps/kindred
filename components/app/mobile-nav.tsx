"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { LayoutDashboard, Heart, MessageCircle, CalendarDays, UserCircle } from "lucide-react"
import { cn } from "@/lib/utils"

const nav = [
  { href: "/app", label: "Today", icon: LayoutDashboard },
  { href: "/app/matches", label: "Matches", icon: Heart },
  { href: "/app/messages", label: "Messages", icon: MessageCircle },
  { href: "/app/dates", label: "Dates", icon: CalendarDays },
  { href: "/app/profile", label: "Profile", icon: UserCircle },
]

export function MobileNav() {
  const pathname = usePathname()

  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-around border-t border-border bg-card/95 backdrop-blur lg:hidden"
      aria-label="Main navigation"
    >
      {nav.map((item) => {
        const active = item.href === "/app" ? pathname === "/app" : pathname.startsWith(item.href)
        const Icon = item.icon
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex flex-1 flex-col items-center gap-1 py-2.5 text-[0.65rem] font-medium transition-colors",
              active ? "text-primary" : "text-muted-foreground",
            )}
          >
            <Icon className="size-5" />
            {item.label}
          </Link>
        )
      })}
    </nav>
  )
}
