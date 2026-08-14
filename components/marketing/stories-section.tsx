import Image from "next/image"

const stories = [
  {
    quote:
      "We were introduced on a Tuesday and had dinner that Friday. Two years later we're engaged. Kindred did the hard part — it put someone real in front of me.",
    name: "Tariro & Farai",
    detail: "Matched in Harare",
    image: "/images/member-tariro.png",
  },
  {
    quote:
      "As a doctor with almost no time, I loved that I didn't have to swipe through hundreds of profiles. One good match a week was exactly right.",
    name: "Chiedza",
    detail: "Premier member",
    image: "/images/member-chiedza.png",
  },
  {
    quote:
      "The verification meant I could relax. I knew the person across the table was exactly who they said — job, name, photos, all of it.",
    name: "Tinashe",
    detail: "Signature member",
    image: "/images/member-tinashe.png",
  },
]

export function StoriesSection() {
  return (
    <section id="stories" className="scroll-mt-24">
      <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8">
        <div className="max-w-2xl">
          <p className="text-sm font-medium uppercase tracking-wider text-primary">Member stories</p>
          <h2 className="mt-3 text-balance font-serif text-3xl leading-tight text-foreground sm:text-4xl">
            Real people. Real introductions. Real relationships.
          </h2>
        </div>

        <div className="mt-14 grid gap-6 md:grid-cols-3">
          {stories.map((story) => (
            <figure
              key={story.name}
              className="flex flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-sm"
            >
              <div className="relative aspect-[3/2]">
                <Image
                  src={story.image || "/placeholder.svg"}
                  alt={`Portrait of ${story.name}`}
                  fill
                  sizes="(max-width: 768px) 100vw, 33vw"
                  className="object-cover"
                />
              </div>
              <figcaption className="flex flex-1 flex-col p-6">
                <blockquote className="flex-1 text-pretty text-[0.95rem] leading-relaxed text-card-foreground">
                  {`\u201C${story.quote}\u201D`}
                </blockquote>
                <div className="mt-5">
                  <p className="font-medium text-card-foreground">{story.name}</p>
                  <p className="text-sm text-muted-foreground">{story.detail}</p>
                </div>
              </figcaption>
            </figure>
          ))}
        </div>
      </div>
    </section>
  )
}
