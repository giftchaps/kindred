export const metadata = {
  title: "Terms of Service — Kindred",
}

export default function TermsPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
      <h1 className="font-serif text-3xl font-medium text-foreground">Terms of Service</h1>
      <p className="mt-2 text-sm text-muted-foreground">Last updated: August 2026</p>

      <div className="prose prose-sm mt-10 text-foreground/80 space-y-8">
        <section>
          <h2 className="font-serif text-xl font-medium text-foreground">1. Acceptance</h2>
          <p className="mt-2">
            By creating a Kindred account or using our platform, you agree to these Terms of
            Service. If you do not agree, please do not use the service.
          </p>
        </section>

        <section>
          <h2 className="font-serif text-xl font-medium text-foreground">2. Eligibility</h2>
          <p className="mt-2">
            You must be at least 18 years of age to use Kindred. Membership is by application
            and approval only. We reserve the right to decline or revoke access at our
            discretion to maintain community standards.
          </p>
        </section>

        <section>
          <h2 className="font-serif text-xl font-medium text-foreground">3. Verification requirement</h2>
          <p className="mt-2">
            All members must complete identity and professional verification before receiving
            introductions. Providing false or misleading verification information is grounds for
            immediate and permanent removal.
          </p>
        </section>

        <section>
          <h2 className="font-serif text-xl font-medium text-foreground">4. Community standards</h2>
          <p className="mt-2">Members agree to:</p>
          <ul className="mt-2 list-disc pl-6 space-y-1">
            <li>Treat other members with respect and dignity</li>
            <li>Represent themselves honestly in their profiles and conversations</li>
            <li>Not share another member's information outside of Kindred</li>
            <li>Report any behaviour that makes them feel unsafe or uncomfortable</li>
            <li>Not use the platform for commercial solicitation, spam, or harassment</li>
          </ul>
        </section>

        <section>
          <h2 className="font-serif text-xl font-medium text-foreground">5. Introductions</h2>
          <p className="mt-2">
            Kindred facilitates introductions between members but is not responsible for
            the outcome of any meeting or relationship. We provide one thoughtfully curated
            introduction at a time and do not guarantee any particular number of introductions.
            The volume of introductions you receive depends on your membership tier and
            the availability of compatible matches.
          </p>
        </section>

        <section>
          <h2 className="font-serif text-xl font-medium text-foreground">6. Membership and billing</h2>
          <p className="mt-2">
            Membership tiers and pricing are displayed on the membership page. Prices are
            quoted in the currency of your selection and billed monthly unless otherwise stated.
            During the founding beta period, premium features may be provided free of charge —
            this is time-limited and does not constitute a permanent entitlement.
          </p>
        </section>

        <section>
          <h2 className="font-serif text-xl font-medium text-foreground">7. Account termination</h2>
          <p className="mt-2">
            You may delete your account at any time from the Settings page. Kindred may
            suspend or permanently ban accounts that violate these terms. Banned users may
            not re-register.
          </p>
        </section>

        <section>
          <h2 className="font-serif text-xl font-medium text-foreground">8. Limitation of liability</h2>
          <p className="mt-2">
            Kindred is provided "as is". We are not liable for any damages arising from your
            use of, or inability to use, the service, including any harm arising from meetings
            arranged through the platform. You are responsible for your own safety.
          </p>
        </section>

        <section>
          <h2 className="font-serif text-xl font-medium text-foreground">9. Changes to these terms</h2>
          <p className="mt-2">
            We may update these terms from time to time. Material changes will be notified
            by email and in-app. Continued use of Kindred after changes take effect constitutes
            your acceptance of the new terms.
          </p>
        </section>

        <section>
          <h2 className="font-serif text-xl font-medium text-foreground">10. Contact</h2>
          <p className="mt-2">
            Questions about these terms?{" "}
            <a href="mailto:legal@kindred.community" className="text-primary underline">
              legal@kindred.community
            </a>
          </p>
        </section>
      </div>
    </main>
  )
}
