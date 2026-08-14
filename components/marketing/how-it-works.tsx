import { UserCheck, Sparkles, MessagesSquare, CalendarHeart } from "lucide-react"

const steps = [
  {
    icon: UserCheck,
    title: "Apply & get verified",
    body: "Complete a considered application and pass our layered checks — identity, selfie, and professional background — so everyone in the network is exactly who they say they are.",
  },
  {
    icon: Sparkles,
    title: "Receive a curated match",
    body: "Our matchmaking blends your preferences with compatibility signals to introduce one considered person at a time. No infinite feed, no games.",
  },
  {
    icon: MessagesSquare,
    title: "Talk in a safe space",
    body: "When you both say yes, a private conversation opens. Message with confidence knowing there are no bots, catfish, or unverified strangers.",
  },
  {
    icon: CalendarHeart,
    title: "Meet in real life",
    body: "We help you agree on a date, suggest vetted venues near you both, and check in afterwards so every meeting feels effortless and safe.",
  },
]

export function HowItWorks() {
  return (
    <section id="how" className="scroll-mt-24 border-t border-border bg-card/40">
      <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8">
        <div className="max-w-2xl">
          <p className="text-sm font-medium uppercase tracking-wider text-primary">How it works</p>
          <h2 className="mt-3 text-balance font-serif text-3xl leading-tight text-foreground sm:text-4xl">
            A calmer, more deliberate way to meet someone.
          </h2>
          <p className="mt-4 text-pretty text-lg leading-relaxed text-muted-foreground">
            Four simple steps take you from application to a real first date — with people worth
            meeting and none of the noise.
          </p>
        </div>

        <ol className="mt-14 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((step, i) => (
            <li
              key={step.title}
              className="flex flex-col rounded-2xl border border-border bg-card p-6 shadow-sm"
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <step.icon className="size-5" />
                </span>
                <span className="font-serif text-2xl text-border">{`0${i + 1}`}</span>
              </div>
              <h3 className="mt-5 text-lg font-medium text-card-foreground">{step.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{step.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
