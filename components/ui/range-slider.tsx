'use client'

import * as React from 'react'
import { cn } from '@/lib/utils'

/**
 * Dual-thumb range slider built on two native range inputs for accessibility.
 */
function RangeSlider({
  min,
  max,
  step = 1,
  value,
  onValueChange,
  className,
  label,
}: {
  min: number
  max: number
  step?: number
  value: [number, number]
  onValueChange: (value: [number, number]) => void
  className?: string
  label?: string
}) {
  const [low, high] = value
  const pct = (n: number) => ((n - min) / (max - min)) * 100

  return (
    <div className={cn('w-full', className)}>
      <div className="relative h-6">
        <div className="absolute top-1/2 h-1.5 w-full -translate-y-1/2 rounded-full bg-muted" />
        <div
          className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-primary"
          style={{ left: `${pct(low)}%`, right: `${100 - pct(high)}%` }}
        />
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={low}
          aria-label={label ? `${label} minimum` : 'Minimum'}
          onChange={(e) => onValueChange([Math.min(Number(e.target.value), high - step), high])}
          className="range-thumb pointer-events-none absolute h-6 w-full appearance-none bg-transparent"
        />
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={high}
          aria-label={label ? `${label} maximum` : 'Maximum'}
          onChange={(e) => onValueChange([low, Math.max(Number(e.target.value), low + step)])}
          className="range-thumb pointer-events-none absolute h-6 w-full appearance-none bg-transparent"
        />
      </div>
      <style jsx>{`
        .range-thumb::-webkit-slider-thumb {
          pointer-events: auto;
          appearance: none;
          height: 20px;
          width: 20px;
          border-radius: 9999px;
          background: var(--card);
          border: 2px solid var(--primary);
          box-shadow: 0 1px 3px rgba(0, 0, 0, 0.15);
          cursor: pointer;
        }
        .range-thumb::-moz-range-thumb {
          pointer-events: auto;
          height: 20px;
          width: 20px;
          border-radius: 9999px;
          background: var(--card);
          border: 2px solid var(--primary);
          box-shadow: 0 1px 3px rgba(0, 0, 0, 0.15);
          cursor: pointer;
        }
      `}</style>
    </div>
  )
}

export { RangeSlider }
