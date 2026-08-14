"use client"

import * as React from "react"
import { Check, Sparkles } from "lucide-react"
import useSWR from "swr"
import { services } from "@/services"
import { toast } from "@/components/ui/toast"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"

export default function MembershipPage() {
  const { data: plans } = useSWR("plans", () => services.billing.getPlans())
  const { data: subscription, mutate } = useSWR("subscription", () => services.billing.getSubscription())
  const [pendingPlan, setPendingPlan] = React.useState<string | null>(null)

  async function choose(planId: string) {
    setPendingPlan(planId)
    try {
      await services.billing.createCheckoutSession(planId)
      // In production this redirects to Stripe Checkout (session.url).
      await mutate({ planId, status: "active", renewsAt: new Date(Date.now() + 30 * 864e5).toISOString() }, false)
      toast({ title: "Membership updated", description: "Welcome to your new tier.", variant: "success" })
    } finally {
      setPendingPlan(null)
    }
  }

  return (
    <div className="space-y-8">
      <div className="max-w-2xl">
        <h2 className="text-balance font-serif text-2xl font-medium text-foreground">
          Choose how seriously you want to be matched
        </h2>
        <p className="mt-2 leading-relaxed text-muted-foreground">
          Every tier includes full verification and human oversight. Higher tiers unlock more frequent, more
          hand-curated introductions and concierge date planning.
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        {plans?.map((plan) => {
          const current = subscription?.planId === plan.id && subscription.status === "active"
          return (
            <Card
              key={plan.id}
              className={cn(
                "relative flex flex-col",
                plan.highlighted && "border-gold shadow-[0_8px_40px_-12px_rgba(150,113,49,0.35)]",
              )}
            >
              {plan.badge ? (
                <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                  <Badge variant="gold">
                    <Sparkles className="size-3" />
                    {plan.badge}
                  </Badge>
                </div>
              ) : null}
              <CardContent className="flex flex-1 flex-col p-6">
                <h3 className="font-serif text-xl font-medium text-foreground">{plan.name}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{plan.tagline}</p>
                <div className="mt-4 flex items-baseline gap-1">
                  <span className="font-serif text-3xl font-semibold text-foreground">{plan.priceLabel}</span>
                  <span className="text-sm text-muted-foreground">/ {plan.interval}</span>
                </div>
                <ul className="mt-6 flex-1 space-y-3">
                  {plan.features.map((f) => (
                    <li key={f} className="flex items-start gap-2.5 text-sm text-card-foreground">
                      <Check className="mt-0.5 size-4 shrink-0 text-success" />
                      <span className="leading-relaxed">{f}</span>
                    </li>
                  ))}
                </ul>
                <Button
                  className="mt-6 w-full"
                  variant={plan.highlighted ? "default" : "outline"}
                  disabled={current || pendingPlan === plan.id}
                  onClick={() => choose(plan.id)}
                >
                  {current ? "Current plan" : pendingPlan === plan.id ? "Processing…" : `Choose ${plan.name}`}
                </Button>
              </CardContent>
            </Card>
          )
        })}
      </div>

      {subscription?.status === "active" && subscription.renewsAt ? (
        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4">
            <p className="text-sm text-muted-foreground">
              Your membership renews on{" "}
              <span className="font-medium text-foreground">
                {new Date(subscription.renewsAt).toLocaleDateString(undefined, {
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                })}
              </span>
              .
            </p>
            <Button variant="ghost" className="text-muted-foreground">
              Manage billing
            </Button>
          </CardContent>
        </Card>
      ) : null}
    </div>
  )
}
