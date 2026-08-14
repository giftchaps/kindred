import { ScanFace, IdCard, Briefcase, ShieldCheck } from "lucide-react"

const layers = [
  {
    icon: IdCard,
    title: "Government ID",
    body: "Every applicant confirms a valid government-issued identity document before joining.",
  },
  {
    icon: ScanFace,
    title: "Liveness selfie",
    body: "A real-time selfie check matches the face to the ID, so photos always belong to the person.",
  },
  {
    icon: Briefcase,
    title: "Professional standing",
    body: "We confirm profession through work email, LinkedIn, or documentation for a network of genuine professionals.",
  },
]

export function VerificationSection() {
  return (
    <section id="verification" className="scroll-mt-24">
      <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8">
        <div className="grid items-center gap-12 lg:grid-cols-2 lg:gap-16">
          <div>
            <p className="text-sm font-medium uppercase tracking-wider text-primary">Trust by design</p>
            <h2 className="mt-3 text-balance font-serif text-3xl leading-tight text-foreground sm:text-4xl">
              Three layers of verification stand behind every profile.
            </h2>
            <p className="mt-4 text-pretty text-lg leading-relaxed text-muted-foreground">
              Safety isn&apos;t a feature we bolt on — it&apos;s the foundation. Before anyone can be
              matched, they clear checks that make impersonation and fraud extraordinarily difficult.
            </p>

            <div className="mt-8 flex flex-col gap-4">
              {layers.map((layer) => (
                <div
                  key={layer.title}
                  className="flex gap-4 rounded-2xl border border-border bg-card p-5 shadow-sm"
                >
                  <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl bg-gold/15 text-gold">
                    <layer.icon className="size-5" />
                  </span>
                  <div>
                    <h3 className="font-medium text-card-foreground">{layer.title}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{layer.body}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="relative rounded-3xl border border-border bg-primary p-8 text-primary-foreground shadow-xl sm:p-10">
            <ShieldCheck className="size-10 text-gold" />
            <blockquote className="mt-6 text-pretty font-serif text-2xl leading-snug">
              &ldquo;I finally stopped second-guessing whether people were real. Everyone I met was
              exactly who their profile said — that changes everything.&rdquo;
            </blockquote>
            <div className="mt-6 flex items-center gap-3">
              <div className="size-10 rounded-full bg-gold/30" />
              <div>
                <p className="text-sm font-medium">Rutendo, 29</p>
                <p className="text-sm text-primary-foreground/70">Verified member since 2024</p>
              </div>
            </div>
            <dl className="mt-8 grid grid-cols-3 gap-4 border-t border-primary-foreground/15 pt-6">
              <div>
                <dt className="text-sm text-primary-foreground/70">Fake profiles</dt>
                <dd className="mt-1 font-serif text-2xl">0%</dd>
              </div>
              <div>
                <dt className="text-sm text-primary-foreground/70">Checks per member</dt>
                <dd className="mt-1 font-serif text-2xl">3</dd>
              </div>
              <div>
                <dt className="text-sm text-primary-foreground/70">Report response</dt>
                <dd className="mt-1 font-serif text-2xl">&lt;24h</dd>
              </div>
            </dl>
          </div>
        </div>
      </div>
    </section>
  )
}
