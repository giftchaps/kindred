"use client"

import * as React from "react"
import { Check, Sparkles, ChevronDown } from "lucide-react"
import useSWR from "swr"
import { services } from "@/services"
import { toast } from "@/components/ui/toast"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"

const CURRENCIES = [
  { code: "USD", symbol: "$", label: "USD" },
  { code: "ZAR", symbol: "R", label: "ZAR" },
  { code: "GBP", symbol: "£", label: "GBP" },
  { code: "EUR", symbol: "€", label: "EUR" },
] as const

type CurrencyCode = (typeof CURRENCIES)[number]["code"]

function formatPrice(amountMinor: number, currency: CurrencyCode): string {
  const symbol = CURRENCIES.find((c) => c.code === currency)?.symbol ?? currency
  if (amountMinor === 0) return "Free"
  const major = (amountMinor / 100).toFixed(0)
  return `${symbol}${major}`
}

function getPriceLabel(prices: Array<{ currency: string; amount_minor: number; billing_interval: string }>, currency: CurrencyCode): { label: string; interval: string } {
  const match = prices.find((p) => p.currency === currency) ?? prices.find((p) => p.currency === "USD")
  if (!match) return { label: "Free", interval: "month" }
  return {
    label: formatPrice(match.amount_minor, currency),
    interval: match.billing_interval,
  }
}

export default function MembershipPage() {
  const [currency, setCurrency] = React.useState<CurrencyCode>("USD")
  const [currencyOpen, setCurrencyOpen] = React.useState(false)

  const { data: plans } = useSWR(
    ["plans", currency],
    () => (services.billing as any).getPlans(currency),
  )
  const { data: membership } = useSWR("membership/me", () =>
    (services.billing as any).getSubscription(),
  )

  const isBetaActive = (membership as any)?.beta_active === true
  const currentPlanCode = (membership as any)?.plan_code ?? (membership as any)?.planId

  return (
    <div className="space-y-8">
      {/* Founding beta banner */}
      {isBetaActive && (
        <div className="rounded-2xl border border-gold/40 bg-gold/5 px-5 py-4">
          <p className="text-sm font-medium text-foreground">
            <Sparkles className="mb-0.5 mr-1.5 inline size-4 text-gold" />
            Founding Beta — Premier access is included free during the beta period. Thank you for helping us shape Kindred.
          </p>
        </div>
      )}

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <h2 className="text-balance font-serif text-2xl font-medium text-foreground">
            Choose how seriously you want to be matched
          </h2>
          <p className="mt-2 leading-relaxed text-muted-foreground">
            Every tier includes full verification and human oversight. Higher tiers unlock more frequent,
            more hand-curated introductions and concierge date planning.
          </p>
        </div>

        {/* Currency selector */}
        <div className="relative">
          <button
            className="flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-2 text-sm font-medium text-foreground hover:bg-muted"
            onClick={() => setCurrencyOpen((o) => !o)}
            aria-label="Select currency"
          >
            {currency}
            <ChevronDown className="size-3.5 text-muted-foreground" />
          </button>
          {currencyOpen && (
            <div className="absolute right-0 top-full z-10 mt-1 min-w-[6rem] overflow-hidden rounded-lg border border-border bg-card shadow-md">
              {CURRENCIES.map((c) => (
                <button
                  key={c.code}
                  className={cn(
                    "w-full px-4 py-2 text-left text-sm hover:bg-muted",
                    currency === c.code && "font-semibold text-foreground",
                  )}
                  onClick={() => { setCurrency(c.code); setCurrencyOpen(false) }}
                >
                  {c.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        {plans?.map((plan: any) => {
          const { label: priceLabel, interval } = getPriceLabel(plan.prices ?? [], currency)
          const current = currentPlanCode === plan.code && !isBetaActive
          const isSignature = plan.code === "signature"

          return (
            <Card
              key={plan.id ?? plan.code}
              className={cn(
                "relative flex flex-col",
                plan.highlighted && "border-gold shadow-[0_8px_40px_-12px_rgba(150,113,49,0.35)]",
              )}
            >
              {plan.badge_text ? (
                <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                  <Badge variant="gold">
                    <Sparkles className="size-3" />
                    {plan.badge_text}
                  </Badge>
                </div>
              ) : null}
              <CardContent className="flex flex-1 flex-col p-6">
                <h3 className="font-serif text-xl font-medium text-foreground">{plan.name}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{plan.tagline}</p>
                <div className="mt-4 flex items-baseline gap-1">
                  <span className="font-serif text-3xl font-semibold text-foreground">{priceLabel}</span>
                  {priceLabel !== "Free" && (
                    <span className="text-sm text-muted-foreground">/ {interval}</span>
                  )}
                </div>
                <ul className="mt-6 flex-1 space-y-3">
                  {(plan.features ?? []).map((f: string) => (
                    <li key={f} className="flex items-start gap-2.5 text-sm text-card-foreground">
                      <Check className="mt-0.5 size-4 shrink-0 text-success" />
                      <span className="leading-relaxed">{f}</span>
                    </li>
                  ))}
                </ul>
                <Button
                  className="mt-6 w-full"
                  variant={plan.highlighted ? "default" : "outline"}
                  disabled={current || isSignature || isBetaActive}
                  onClick={() =>
                    toast({
                      title: "Beta period",
                      description: "Billing opens after the founding beta. Your access is already included.",
                      variant: "info",
                    })
                  }
                >
                  {isSignature
                    ? "Coming soon"
                    : isBetaActive
                    ? "Included in beta"
                    : current
                    ? "Current plan"
                    : `Choose ${plan.name}`}
                </Button>
              </CardContent>
            </Card>
          )
        })}
      </div>

      {isBetaActive && (
        <Card>
          <CardContent className="py-4">
            <p className="text-sm text-muted-foreground">
              You have <span className="font-medium text-foreground">Founding Beta</span> access — Premier entitlements are active at no charge for the duration of the beta period.
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
