import Link from "next/link"
import Image from "next/image"
import { ShieldCheck, Star } from "lucide-react"
import { buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export function Hero() {
  return (
    <section className="relative overflow-hidden">
      <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 pb-16 pt-12 sm:px-8 lg:grid-cols-[1.05fr_0.95fr] lg:gap-16 lg:pb-24 lg:pt-20">
        <div className="flex flex-col items-start">
          <span className="inline-flex items-center gap-2 rounded-full border border-gold/40 bg-gold/10 px-3 py-1 text-xs font-medium text-gold-foreground">
            <ShieldCheck className="size-3.5" />
            Every member identity &amp; profession verified
          </span>

          <h1 className="mt-6 text-balance font-serif text-4xl leading-[1.05] tracking-tight text-foreground sm:text-5xl lg:text-6xl">
            Serious introductions for people who are done with the swipe.
          </h1>

          <p className="mt-6 max-w-xl text-pretty text-lg leading-relaxed text-muted-foreground">
            Kindred is a private matchmaking network for verified professionals. We introduce you to
            one thoughtfully chosen match at a time, help you plan a real first date, and keep the
            experience safe from the very first message.
          </p>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Link
              href="/apply"
              className={cn(buttonVariants({ size: "lg" }), "h-12 px-7 text-[0.95rem]")}
            >
              Apply for membership
            </Link>
            <Link
              href="/#how"
              className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-12 px-7 text-[0.95rem]")}
            >
              See how it works
            </Link>
          </div>

          <div className="mt-10 flex flex-wrap items-center gap-x-8 gap-y-4">
            <div>
              <p className="font-serif text-2xl text-foreground">100%</p>
              <p className="text-sm text-muted-foreground">Verified members</p>
            </div>
            <div className="hidden h-10 w-px bg-border sm:block" />
            <div>
              <p className="font-serif text-2xl text-foreground">1 : 1</p>
              <p className="text-sm text-muted-foreground">Curated introductions</p>
            </div>
            <div className="hidden h-10 w-px bg-border sm:block" />
            <div>
              <div className="flex items-center gap-1 text-gold">
                {Array.from({ length: 5 }).map((_, i) => (
                  <Star key={i} className="size-4 fill-current" />
                ))}
              </div>
              <p className="mt-1 text-sm text-muted-foreground">4.9 average member rating</p>
            </div>
          </div>
        </div>

        <div className="relative">
          <div className="relative aspect-[4/5] overflow-hidden rounded-3xl border border-border shadow-xl">
            <Image
              src="/images/hero.png"
              alt="Two members enjoying a relaxed first date at a restaurant"
              fill
              priority
              sizes="(max-width: 1024px) 100vw, 45vw"
              className="object-cover"
            />
          </div>
          <div className="absolute -bottom-5 -left-5 hidden max-w-[15rem] rounded-2xl border border-border bg-card p-4 shadow-lg sm:block">
            <div className="flex items-center gap-2">
              <span className="inline-flex size-8 items-center justify-center rounded-full bg-success/12 text-success">
                <ShieldCheck className="size-4" />
              </span>
              <p className="text-sm font-medium text-card-foreground">Identity confirmed</p>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
              Every profile you see has passed government ID and professional checks.
            </p>
          </div>
        </div>
      </div>
    </section>
  )
}
