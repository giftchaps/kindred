import { cn } from "@/lib/utils"

export function CompatibilityRing({
  score,
  size = 64,
  label,
  className,
}: {
  score: number
  size?: number
  label?: string
  className?: string
}) {
  const stroke = size < 56 ? 4 : 6
  const radius = (size - stroke) / 2
  const circumference = 2 * Math.PI * radius
  const offset = circumference - (score / 100) * circumference

  return (
    <div className={cn("relative inline-flex items-center justify-center", className)} style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="var(--muted)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--primary)"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-serif font-medium leading-none text-foreground" style={{ fontSize: size * 0.28 }}>
          {score}
        </span>
        {label && <span className="mt-0.5 text-[0.6rem] uppercase tracking-wide text-muted-foreground">{label}</span>}
      </div>
    </div>
  )
}
