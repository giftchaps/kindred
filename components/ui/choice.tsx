'use client'

import * as React from 'react'
import { Check } from 'lucide-react'
import { cn } from '@/lib/utils'

export type ChoiceOption = {
  value: string
  label: string
  description?: string
}

function ChoiceGroup({
  options,
  value,
  onChange,
  multi = false,
  columns = 1,
  className,
}: {
  options: ChoiceOption[]
  value: string[]
  onChange: (value: string[]) => void
  multi?: boolean
  columns?: 1 | 2 | 3
  className?: string
}) {
  const toggle = (v: string) => {
    if (multi) {
      onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v])
    } else {
      onChange([v])
    }
  }

  return (
    <div
      role={multi ? 'group' : 'radiogroup'}
      className={cn(
        'grid gap-2.5',
        columns === 2 && 'sm:grid-cols-2',
        columns === 3 && 'grid-cols-2 sm:grid-cols-3',
        className,
      )}
    >
      {options.map((opt) => {
        const selected = value.includes(opt.value)
        return (
          <button
            key={opt.value}
            type="button"
            role={multi ? 'checkbox' : 'radio'}
            aria-checked={selected}
            onClick={() => toggle(opt.value)}
            className={cn(
              'group flex items-start gap-3 rounded-xl border p-3.5 text-left transition-all outline-none',
              'focus-visible:ring-2 focus-visible:ring-ring/40',
              selected
                ? 'border-primary bg-primary/5 shadow-sm'
                : 'border-border bg-card hover:border-muted-foreground/30 hover:bg-muted/40',
            )}
          >
            <span
              className={cn(
                'mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors',
                selected ? 'border-primary bg-primary text-primary-foreground' : 'border-input',
                !multi && 'rounded-full',
                multi && 'rounded-md',
              )}
            >
              {selected ? <Check className="size-3" strokeWidth={3} /> : null}
            </span>
            <span className="flex flex-col gap-0.5">
              <span className="text-sm font-medium leading-tight text-foreground">{opt.label}</span>
              {opt.description ? (
                <span className="text-xs leading-relaxed text-muted-foreground">
                  {opt.description}
                </span>
              ) : null}
            </span>
          </button>
        )
      })}
    </div>
  )
}

/** Compact pill-style multi/single select for tags & interests. */
function ChipGroup({
  options,
  value,
  onChange,
  multi = true,
  className,
}: {
  options: ChoiceOption[]
  value: string[]
  onChange: (value: string[]) => void
  multi?: boolean
  className?: string
}) {
  const toggle = (v: string) => {
    if (multi) {
      onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v])
    } else {
      onChange(value.includes(v) ? [] : [v])
    }
  }
  return (
    <div className={cn('flex flex-wrap gap-2', className)}>
      {options.map((opt) => {
        const selected = value.includes(opt.value)
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={selected}
            onClick={() => toggle(opt.value)}
            className={cn(
              'rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/40',
              selected
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-border bg-card text-foreground hover:border-muted-foreground/30 hover:bg-muted/40',
            )}
          >
            {opt.label}
          </button>
        )
      })}
    </div>
  )
}

export { ChoiceGroup, ChipGroup }
