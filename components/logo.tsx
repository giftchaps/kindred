import Link from "next/link"
import { cn } from "@/lib/utils"

function LogoMark({ className, tone = "brand" }: { className?: string; tone?: "brand" | "light" }) {
  return (
    <span
      className={cn(
        "flex size-8 items-center justify-center rounded-lg",
        tone === "light"
          ? "bg-primary-foreground/12 text-gold"
          : "bg-primary text-primary-foreground",
        className,
      )}
      aria-hidden="true"
    >
      <svg viewBox="0 0 24 24" fill="none" className="size-5">
        <path
          d="M12 20.5c5-3.2 8-6.4 8-10a4.2 4.2 0 0 0-8-1.7A4.2 4.2 0 0 0 4 10.5c0 3.6 3 6.8 8 10Z"
          fill="currentColor"
          fillOpacity="0.9"
        />
      </svg>
    </span>
  )
}

function Logo({
  className,
  showText = true,
  variant = "brand",
  href,
}: {
  className?: string
  showText?: boolean
  variant?: "brand" | "light"
  href?: string
}) {
  const content = (
    <>
      <LogoMark tone={variant} />
      {showText ? (
        <span className="font-serif text-xl font-semibold tracking-tight">Kindred</span>
      ) : null}
    </>
  )
  const classes = cn(
    "flex items-center gap-2.5",
    variant === "light" ? "text-primary-foreground" : "text-foreground",
    className,
  )
  if (href) {
    return (
      <Link href={href} className={classes} aria-label="Kindred home">
        {content}
      </Link>
    )
  }
  return <span className={classes}>{content}</span>
}

export { Logo, LogoMark }
