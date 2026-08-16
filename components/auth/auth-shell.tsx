import Link from "next/link"
import { ShieldCheck, Sparkles, Users } from "lucide-react"
import { Logo } from "@/components/logo"

const points = [
  { icon: ShieldCheck, text: "Identity & profession verified members only" },
  { icon: Sparkles, text: "One thoughtful introduction at a time" },
  { icon: Users, text: "A private community built on trust" },
]

export function AuthShell({
  children,
  title,
  subtitle,
}: {
  children: React.ReactNode
  title: string
  subtitle: string
}) {
  return (
    <div className="flex min-h-dvh flex-col lg:grid lg:grid-cols-2">
      {/* Brand panel */}
      <div className="relative hidden flex-col justify-between overflow-hidden bg-primary p-12 text-primary-foreground lg:flex">
        <Link href="/" aria-label="Kindred home">
          <Logo variant="light" />
        </Link>
        <div>
          <h2 className="max-w-md text-balance font-serif text-4xl leading-tight">
            Meaningful connection, minus the noise.
          </h2>
          <ul className="mt-10 flex flex-col gap-5">
            {points.map((p) => (
              <li key={p.text} className="flex items-center gap-3">
                <span className="inline-flex size-10 items-center justify-center rounded-xl bg-primary-foreground/10 text-gold">
                  <p.icon className="size-5" />
                </span>
                <span className="text-primary-foreground/90">{p.text}</span>
              </li>
            ))}
          </ul>
        </div>
        <p className="text-sm text-primary-foreground/60">
          Trusted by thousands of verified professionals.
        </p>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-24 size-80 rounded-full bg-gold/10 blur-3xl"
        />
      </div>

      {/* Form panel */}
      <div className="flex flex-1 flex-col">
        <header className="flex items-center justify-between p-5 sm:p-8 lg:hidden">
          <Link href="/" aria-label="Kindred home">
            <Logo />
          </Link>
        </header>
        <div className="flex flex-1 items-center justify-center px-5 pb-12 sm:px-8">
          <div className="w-full max-w-md">
            <h1 className="text-balance font-serif text-3xl tracking-tight text-foreground">{title}</h1>
            <p className="mt-2 text-pretty leading-relaxed text-muted-foreground">{subtitle}</p>
            <div className="mt-8">{children}</div>
          </div>
        </div>
        <footer className="px-5 pb-6 text-center text-xs text-muted-foreground sm:px-8">
          <Link href="/privacy" className="hover:text-foreground underline-offset-2 hover:underline">Privacy</Link>
          {" · "}
          <Link href="/terms" className="hover:text-foreground underline-offset-2 hover:underline">Terms</Link>
        </footer>
      </div>
    </div>
  )
}
