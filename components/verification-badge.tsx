import { BadgeCheck, ShieldCheck, Briefcase, Phone, Mail } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { VerificationSummary } from '@/types'

export type VerificationKind = 'identity' | 'profession' | 'phone' | 'email'

const config: Record<VerificationKind, { label: string; icon: typeof BadgeCheck }> = {
  identity: { label: 'Identity verified', icon: ShieldCheck },
  profession: { label: 'Profession verified', icon: Briefcase },
  phone: { label: 'Phone verified', icon: Phone },
  email: { label: 'Email verified', icon: Mail },
}

function VerificationBadge({
  kind,
  className,
  showLabel = true,
}: {
  kind: VerificationKind
  className?: string
  showLabel?: boolean
}) {
  const { label, icon: Icon } = config[kind]
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border border-gold/40 bg-gold/12 px-2 py-0.5 text-xs font-medium text-gold-foreground',
        className,
      )}
      title={label}
    >
      <Icon className="size-3" />
      {showLabel ? label : <span className="sr-only">{label}</span>}
    </span>
  )
}

/**
 * Renders a compact "Verified" pill from a VerificationSummary. When identity
 * and profession are both verified we show a single trust pill; otherwise we
 * surface the strongest verified layer.
 */
function VerificationBadge2({ summary, className }: { summary: VerificationSummary; className?: string }) {
  const verified: VerificationKind[] = (['identity', 'profession', 'phone', 'email'] as const).filter(
    (k) => summary[k] === 'verified',
  )
  if (verified.length === 0) return null
  const primary = verified[0]
  const { icon: Icon } = config[primary]
  const label = summary.identity === 'verified' && summary.profession === 'verified' ? 'Fully verified' : config[primary].label
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border border-gold/40 bg-card/90 px-2.5 py-1 text-xs font-medium text-gold-foreground backdrop-blur',
        className,
      )}
      title={label}
    >
      <Icon className="size-3.5" />
      {label}
    </span>
  )
}

export { VerificationBadge, VerificationBadge2 as VerificationSummaryBadge }
