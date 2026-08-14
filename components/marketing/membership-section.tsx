import Link from "next/link"
import { Check } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

const tiers = [
  {
    name: "Essential",
    price: "Free",
    cadence: "",
    description: "Get verified and receive one curated introduction per week.",
    features: [
      "Full identity & profession verification",
      "One curated match each week",
      "Secure in-app messaging",
      "Safety tools & reporting",
    ],
    cta: "Apply for free",
    featured: false,
  },
  {
    name: "Premier",
    price: "$49",
    cadence: "/month",
    description: "For members who want more introductions and concierge date planning.",
    features: [
      "Everything in Essential",
      "Up to three matches each week",
      "Concierge date & venue planning",
      "Advanced compatibility insights",
      "Priority in the matching queue",
    ],
    cta: "Start with Premier",
    featured: true,
  },
  {
    name: "Signature",
    price: "$149",
    cadence: "/month",
    description: "A dedicated matchmaker and hand-selected introductions.",
    features: [
      "Everything in Premier",
      "Dedicated human matchmaker",
      "Hand-selected introductions",
      "Private, off-grid profile",
      "Post-date feedback & coaching",
    ],
    cta: "Speak to us",
    featured: false,
  },
]

export function MembershipSection() {
  return (
    <section id="membership" className="scroll-mt-24 border-t border-border bg-card/40">
      <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-sm font-medium uppercase tracking-wider text-primary">Membership</p>
          <h2 className="mt-3 text-balance font-serif text-3xl leading-tight text-foreground sm:text-4xl">
            Choose the level of introduction that suits you.
          </h2>
          <p className="mt-4 text-pretty text-lg leading-relaxed text-muted-foreground">
            Every tier includes full verification. Upgrade for more introductions and a more
            hands-on, concierge experience.
          </p>
        </div>

        <div className="mt-14 grid gap-6 lg:grid-cols-3">
          {tiers.map((tier) => (
            <div
              key={tier.name}
              className={cn(
                "flex flex-col rounded-2xl border p-7 shadow-sm",
                tier.featured
                  ? "border-primary/30 bg-card ring-1 ring-primary/20"
                  : "border-border bg-card",
              )}
            >
              {tier.featured ? (
                <span className="mb-4 inline-flex w-fit items-center rounded-full bg-primary px-3 py-1 text-xs font-medium text-primary-foreground">
                  Most popular
                </span>
              ) : null}
              <h3 className="font-serif text-xl text-card-foreground">{tier.name}</h3>
              <div className="mt-3 flex items-baseline gap-1">
                <span className="font-serif text-4xl text-foreground">{tier.price}</span>
                <span className="text-sm text-muted-foreground">{tier.cadence}</span>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{tier.description}</p>

              <ul className="mt-6 flex flex-1 flex-col gap-3">
                {tier.features.map((feature) => (
                  <li key={feature} className="flex items-start gap-2.5 text-sm text-card-foreground">
                    <Check className="mt-0.5 size-4 shrink-0 text-success" />
                    <span className="leading-relaxed">{feature}</span>
                  </li>
                ))}
              </ul>

              <Button
                className="mt-7 h-11"
                variant={tier.featured ? "default" : "outline"}
                render={<Link href="/apply" />}
              >
                {tier.cta}
              </Button>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
