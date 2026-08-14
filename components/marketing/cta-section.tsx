import Link from "next/link"
import { Button } from "@/components/ui/button"

export function CtaSection() {
  return (
    <section className="border-t border-border">
      <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8">
        <div className="overflow-hidden rounded-3xl bg-primary px-6 py-14 text-center text-primary-foreground sm:px-12 sm:py-20">
          <h2 className="mx-auto max-w-2xl text-balance font-serif text-3xl leading-tight sm:text-4xl">
            Your next relationship should start with certainty.
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-pretty text-lg leading-relaxed text-primary-foreground/80">
            Apply today, get verified, and receive your first curated introduction. Membership is
            selective — we keep the community genuine on purpose.
          </p>
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Button
              size="lg"
              variant="secondary"
              className="h-12 px-7 text-[0.95rem]"
              render={<Link href="/apply" />}
            >
              Apply for membership
            </Button>
            <Button
              size="lg"
              className="h-12 border border-primary-foreground/25 bg-transparent px-7 text-[0.95rem] text-primary-foreground hover:bg-primary-foreground/10"
              render={<Link href="/sign-in" />}
            >
              I&apos;m already a member
            </Button>
          </div>
        </div>
      </div>
    </section>
  )
}
