import { SiteHeader } from "@/components/marketing/site-header"
import { SiteFooter } from "@/components/marketing/site-footer"
import { Hero } from "@/components/marketing/hero"
import { HowItWorks } from "@/components/marketing/how-it-works"
import { VerificationSection } from "@/components/marketing/verification-section"
import { MembershipSection } from "@/components/marketing/membership-section"
import { StoriesSection } from "@/components/marketing/stories-section"
import { CtaSection } from "@/components/marketing/cta-section"

export default function HomePage() {
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <main className="flex-1">
        <Hero />
        <HowItWorks />
        <VerificationSection />
        <MembershipSection />
        <StoriesSection />
        <CtaSection />
      </main>
      <SiteFooter />
    </div>
  )
}
