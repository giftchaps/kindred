export const metadata = {
  title: "Privacy Policy — Kindred",
}

export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
      <h1 className="font-serif text-3xl font-medium text-foreground">Privacy Policy</h1>
      <p className="mt-2 text-sm text-muted-foreground">Last updated: August 2026</p>

      <div className="prose prose-sm mt-10 text-foreground/80 space-y-8">
        <section>
          <h2 className="font-serif text-xl font-medium text-foreground">1. Who we are</h2>
          <p className="mt-2">
            Kindred is a professional matchmaking platform operated by Kindred Ltd. We connect
            verified professionals for meaningful, long-term relationships. References to "Kindred",
            "we", "our", or "us" in this policy refer to Kindred Ltd.
          </p>
        </section>

        <section>
          <h2 className="font-serif text-xl font-medium text-foreground">2. What data we collect</h2>
          <p className="mt-2">We collect only what is necessary to provide safe, high-quality introductions:</p>
          <ul className="mt-2 list-disc pl-6 space-y-1">
            <li>Account information: name, email address, date of birth</li>
            <li>Profile details: profession, city, relationship intentions, lifestyle preferences</li>
            <li>Verification data: government ID (processed by our trusted identity partner), professional credentials</li>
            <li>Usage data: messages, date-plan interactions, feedback on introductions</li>
            <li>Technical data: IP address, browser type, cookies</li>
          </ul>
        </section>

        <section>
          <h2 className="font-serif text-xl font-medium text-foreground">3. How we use your data</h2>
          <ul className="mt-2 list-disc pl-6 space-y-1">
            <li>To generate and deliver curated introductions</li>
            <li>To verify your identity and professional standing</li>
            <li>To keep the community safe (fraud prevention, safety reports)</li>
            <li>To send service notifications (we do not send marketing without consent)</li>
            <li>To improve our matching algorithm and platform experience</li>
          </ul>
        </section>

        <section>
          <h2 className="font-serif text-xl font-medium text-foreground">4. Data sharing</h2>
          <p className="mt-2">
            We never sell your data. We share it only with:
          </p>
          <ul className="mt-2 list-disc pl-6 space-y-1">
            <li>Our identity verification partner (for the government-ID check)</li>
            <li>Our infrastructure providers (database hosting, cloud storage) — under data-processing agreements</li>
            <li>Law enforcement when legally required</li>
          </ul>
          <p className="mt-2">
            Profile information shown to other members is limited to first name, age, profession
            category, and city. Exact residential address, full date of birth, and contact details
            are never shared.
          </p>
        </section>

        <section>
          <h2 className="font-serif text-xl font-medium text-foreground">5. Data retention</h2>
          <p className="mt-2">
            Your data is retained for as long as your account is active. When you delete your
            account, all personal data is erased within 30 days except where we are required by
            law to retain it (e.g., fraud-prevention records).
          </p>
        </section>

        <section>
          <h2 className="font-serif text-xl font-medium text-foreground">6. Your rights</h2>
          <p className="mt-2">Depending on your jurisdiction, you may have the right to:</p>
          <ul className="mt-2 list-disc pl-6 space-y-1">
            <li>Access the personal data we hold about you</li>
            <li>Correct inaccurate data</li>
            <li>Request deletion of your data (right to erasure)</li>
            <li>Object to or restrict certain processing</li>
            <li>Data portability</li>
          </ul>
          <p className="mt-2">
            To exercise any of these rights, email us at{" "}
            <a href="mailto:privacy@kindred.community" className="text-primary underline">
              privacy@kindred.community
            </a>.
          </p>
        </section>

        <section>
          <h2 className="font-serif text-xl font-medium text-foreground">7. Security</h2>
          <p className="mt-2">
            All data is encrypted in transit (TLS 1.3) and at rest. Passwords are never stored —
            authentication is handled by Supabase Auth with industry-standard PKCE flows. Access
            to production data is limited to authorised personnel.
          </p>
        </section>

        <section>
          <h2 className="font-serif text-xl font-medium text-foreground">8. Cookies</h2>
          <p className="mt-2">
            We use strictly necessary session cookies to keep you signed in. We do not use
            third-party tracking or advertising cookies.
          </p>
        </section>

        <section>
          <h2 className="font-serif text-xl font-medium text-foreground">9. Contact</h2>
          <p className="mt-2">
            Questions about this policy?{" "}
            <a href="mailto:privacy@kindred.community" className="text-primary underline">
              privacy@kindred.community
            </a>
          </p>
        </section>
      </div>
    </main>
  )
}
