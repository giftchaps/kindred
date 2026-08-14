"use client"

import * as React from "react"
import { cn } from "@/lib/utils"

export function OtpInput({
  length = 6,
  value,
  onChange,
  disabled,
}: {
  length?: number
  value: string
  onChange: (value: string) => void
  disabled?: boolean
}) {
  const refs = React.useRef<Array<HTMLInputElement | null>>([])
  const digits = React.useMemo(() => {
    const arr = value.split("").slice(0, length)
    while (arr.length < length) arr.push("")
    return arr
  }, [value, length])

  function setDigit(index: number, char: string) {
    const next = digits.slice()
    next[index] = char
    onChange(next.join("").slice(0, length))
  }

  function handleChange(index: number, raw: string) {
    const char = raw.replace(/\D/g, "").slice(-1)
    setDigit(index, char)
    if (char && index < length - 1) refs.current[index + 1]?.focus()
  }

  function handleKeyDown(index: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Backspace" && !digits[index] && index > 0) {
      refs.current[index - 1]?.focus()
    }
    if (e.key === "ArrowLeft" && index > 0) refs.current[index - 1]?.focus()
    if (e.key === "ArrowRight" && index < length - 1) refs.current[index + 1]?.focus()
  }

  function handlePaste(e: React.ClipboardEvent) {
    e.preventDefault()
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, length)
    if (pasted) {
      onChange(pasted)
      refs.current[Math.min(pasted.length, length - 1)]?.focus()
    }
  }

  return (
    <div className="flex gap-2" role="group" aria-label="One-time passcode">
      {digits.map((digit, index) => (
        <input
          key={index}
          ref={(el) => {
            refs.current[index] = el
          }}
          type="text"
          inputMode="numeric"
          autoComplete={index === 0 ? "one-time-code" : "off"}
          maxLength={1}
          value={digit}
          disabled={disabled}
          aria-label={`Digit ${index + 1}`}
          onChange={(e) => handleChange(index, e.target.value)}
          onKeyDown={(e) => handleKeyDown(index, e)}
          onPaste={handlePaste}
          className={cn(
            "size-12 rounded-xl border border-input bg-card text-center font-serif text-xl text-foreground shadow-sm outline-none transition-colors",
            "focus:border-ring focus:ring-3 focus:ring-ring/30 disabled:opacity-50",
          )}
        />
      ))}
    </div>
  )
}
