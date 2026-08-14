import Link from "next/link"
import { Logo } from "@/components/logo"

const columns = [
  {
    heading: "Platform",
    links: [
      { href: "/#how", label: "How it works" },
      { href: "/#verification", label: "Verification" },
      { href: "/#membership", label: "Membership" },
      { href: "/apply", label: "Apply" },
    ],
  },
  {
    heading: "Company",
    links: [
      { href: "/#stories", label: "Success stories" },
      { href: "/#", label: "About" },
      { href: "/#", label: "Careers" },
      { href: "/#", label: "Press" },
    ],
  },
  {
    heading: "Trust & safety",
    links: [
      { href: "/#", label: "Safety guidelines" },
      { href: "/#", label: "Community standards" },
      { href: "/#", label: "Report a concern" },
      { href: "/#", label: "Verification policy" },
    ],
  },
  {
    heading: "Legal",
    links: [
      { href: "/#", label: "Privacy policy" },
      { href: "/#", label: "Terms of service" },
      { href: "/#", label: "Cookie policy" },
      { href: "/#", label: "Data requests" },
    ],
  },
]

export function SiteFooter() {
  return (
    <footer className="border-t border-border bg-secondary/40">
      <div className="mx-auto max-w-6xl px-5 py-14 sm:px-8">
        <div className="grid gap-10 md:grid-cols-[1.4fr_repeat(4,1fr)]">
          <div className="max-w-xs">
            <Logo />
            <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
              A private matchmaking network for verified professionals seeking something serious.
              Introductions, not endless swiping.
            </p>
          </div>
          {columns.map((col) => (
            <div key={col.heading}>
              <h3 className="font-sans text-xs font-semibold uppercase tracking-wider text-foreground">
                {col.heading}
              </h3>
              <ul className="mt-4 flex flex-col gap-3">
                {col.links.map((link) => (
                  <li key={link.label}>
                    <Link
                      href={link.href}
                      className="text-sm text-muted-foreground transition-colors hover:text-foreground"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="mt-12 flex flex-col items-start justify-between gap-4 border-t border-border pt-6 text-sm text-muted-foreground sm:flex-row sm:items-center">
          <p>{"\u00A9"} {new Date().getFullYear()} Kindred Introductions Ltd. All rights reserved.</p>
          <p>Made for people who are serious about connection.</p>
        </div>
      </div>
    </footer>
  )
}
