"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { ArrowLeft, ArrowRight, Check, Loader2 } from "lucide-react"
import { Logo } from "@/components/logo"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { Progress } from "@/components/ui/progress"
import { ChoiceGroup, ChipGroup } from "@/components/ui/choice"
import { RangeSlider } from "@/components/ui/range-slider"
import {
  genderOptions,
  intentionOptions,
  geographicOptions,
  languageOptions,
  interestOptions,
  valueOptions,
  industryOptions,
  careerLevelOptions,
  educationOptions,
  childrenPlanOptions,
} from "@/lib/options"
import { services } from "@/services"
import { useSession } from "@/lib/session"
import { toast } from "@/components/ui/toast"
import type { Gender, RelationshipIntention, GeographicMode } from "@/types"
import { cn } from "@/lib/utils"

interface Draft {
  firstName: string
  dateOfBirth: string
  gender: Gender | null
  nationality: string
  city: string
  languages: string[]
  intention: RelationshipIntention | null
  profession: string
  industry: string
  careerLevel: string
  education: string
  employerPublic: boolean
  interests: string[]
  values: string[]
  about: string
  wantsChildren: "yes" | "no" | "open" | "unsure" | null
  genderPreference: Gender[]
  ageRange: [number, number]
  geographicMode: GeographicMode | null
}

const initialDraft: Draft = {
  firstName: "",
  dateOfBirth: "",
  gender: null,
  nationality: "",
  city: "",
  languages: [],
  intention: null,
  profession: "",
  industry: "",
  careerLevel: "",
  education: "",
  employerPublic: false,
  interests: [],
  values: [],
  about: "",
  wantsChildren: null,
  genderPreference: [],
  ageRange: [28, 42],
  geographicMode: null,
}

const steps = [
  { id: "basics", title: "The basics", subtitle: "Let's start with a few essentials about you." },
  { id: "intention", title: "What you're looking for", subtitle: "Being clear helps us introduce the right people." },
  { id: "profession", title: "Your profession", subtitle: "This is verified and shown thoughtfully — never your exact employer unless you choose." },
  { id: "personality", title: "Interests & values", subtitle: "What makes you, you — and what matters most." },
  { id: "story", title: "Your story", subtitle: "A short, genuine introduction goes a long way." },
  { id: "family", title: "Family & future", subtitle: "Where you stand on family and children." },
  { id: "preferences", title: "Who you'd like to meet", subtitle: "Your non-negotiables shape every introduction." },
] as const

export function OnboardingFlow() {
  const router = useRouter()
  const { refresh } = useSession()
  const [index, setIndex] = React.useState(0)
  const [draft, setDraft] = React.useState<Draft>(initialDraft)
  const [error, setError] = React.useState<string | null>(null)
  const [saving, setSaving] = React.useState(false)

  const step = steps[index]
  const progress = ((index + 1) / steps.length) * 100

  function set<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((d) => ({ ...d, [key]: value }))
    setError(null)
  }

  function validate(): string | null {
    switch (step.id) {
      case "basics":
        if (!draft.firstName.trim()) return "Please enter your first name."
        if (!draft.dateOfBirth) return "Please enter your date of birth."
        if (!draft.gender) return "Please select how you identify."
        if (!draft.city.trim()) return "Please enter your city."
        return null
      case "intention":
        if (!draft.intention) return "Please tell us what you're looking for."
        return null
      case "profession":
        if (!draft.profession.trim()) return "Please enter your profession."
        if (!draft.industry) return "Please select your industry."
        return null
      case "personality":
        if (draft.interests.length < 3) return "Pick at least 3 interests."
        if (draft.values.length < 3) return "Pick at least 3 values."
        return null
      case "story":
        if (draft.about.trim().length < 40) return "Please write at least a couple of sentences."
        return null
      case "family":
        if (!draft.wantsChildren) return "Please share your view on children."
        return null
      case "preferences":
        if (draft.genderPreference.length === 0) return "Select who you'd like to meet."
        if (!draft.geographicMode) return "Select your geographic preference."
        return null
      default:
        return null
    }
  }

  async function next() {
    const v = validate()
    if (v) {
      setError(v)
      return
    }
    if (index < steps.length - 1) {
      setIndex((i) => i + 1)
      window.scrollTo({ top: 0, behavior: "smooth" })
      return
    }
    await finish()
  }

  async function finish() {
    setSaving(true)
    try {
      await services.profile.update({
        firstName: draft.firstName,
        dateOfBirth: draft.dateOfBirth,
        gender: draft.gender ?? "woman",
        nationality: draft.nationality,
        languages: draft.languages,
        location: { country: draft.nationality || "Zimbabwe", city: draft.city },
        about: draft.about,
        relationshipIntention: draft.intention ?? "serious",
        interests: draft.interests,
        values: draft.values,
        professional: {
          profession: draft.profession,
          industry: draft.industry,
          careerLevel: draft.careerLevel,
          education: draft.education,
          employerPublic: draft.employerPublic,
        },
        family: { wantsChildren: draft.wantsChildren ?? "unsure" },
      })
      await services.preferences.update({
        genderPreference: draft.genderPreference,
        ageRange: draft.ageRange,
        geographicMode: draft.geographicMode ?? "local",
        relationshipIntention: draft.intention ? [draft.intention] : ["serious"],
      })
      await refresh()
      toast({ title: "Profile complete", description: "Now let's verify your identity.", variant: "success" })
      router.push("/app/verification")
    } catch {
      setError("We couldn't save your profile. Please try again.")
      setSaving(false)
    }
  }

  function back() {
    if (index > 0) {
      setIndex((i) => i - 1)
      setError(null)
    }
  }

  return (
    <div className="flex min-h-dvh flex-col bg-secondary/30">
      <header className="border-b border-border bg-background/80 backdrop-blur">
        <div className="mx-auto flex max-w-2xl items-center justify-between px-5 py-4 sm:px-8">
          <Logo />
          <span className="text-sm text-muted-foreground">
            Step {index + 1} of {steps.length}
          </span>
        </div>
        <Progress value={progress} className="rounded-none" />
      </header>

      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-5 py-10 sm:px-8">
        <div className="mb-8">
          <h1 className="text-balance font-serif text-3xl tracking-tight text-foreground">
            {step.title}
          </h1>
          <p className="mt-2 text-pretty leading-relaxed text-muted-foreground">{step.subtitle}</p>
        </div>

        <div className="flex-1">
          {step.id === "basics" && <BasicsStep draft={draft} set={set} />}
          {step.id === "intention" && <IntentionStep draft={draft} set={set} />}
          {step.id === "profession" && <ProfessionStep draft={draft} set={set} />}
          {step.id === "personality" && <PersonalityStep draft={draft} set={set} />}
          {step.id === "story" && <StoryStep draft={draft} set={set} />}
          {step.id === "family" && <FamilyStep draft={draft} set={set} />}
          {step.id === "preferences" && <PreferencesStep draft={draft} set={set} />}
        </div>

        {error ? (
          <p role="alert" className="mt-6 text-sm text-destructive">
            {error}
          </p>
        ) : null}

        <div className="mt-8 flex items-center justify-between gap-4 border-t border-border pt-6">
          <Button variant="ghost" className="h-11" onClick={back} disabled={index === 0 || saving}>
            <ArrowLeft className="size-4" /> Back
          </Button>
          <Button className="h-11 px-6" onClick={next} disabled={saving}>
            {saving ? <Loader2 className="size-4 animate-spin" /> : null}
            {index === steps.length - 1 ? "Complete profile" : "Continue"}
            {index === steps.length - 1 ? <Check className="size-4" /> : <ArrowRight className="size-4" />}
          </Button>
        </div>
      </main>
    </div>
  )
}

type StepProps = {
  draft: Draft
  set: <K extends keyof Draft>(key: K, value: Draft[K]) => void
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <Label>{label}</Label>
      {children}
    </div>
  )
}

function BasicsStep({ draft, set }: StepProps) {
  return (
    <div className="flex flex-col gap-6">
      <Field label="First name">
        <Input
          value={draft.firstName}
          onChange={(e) => set("firstName", e.target.value)}
          placeholder="This is what other members will see"
        />
      </Field>
      <div className="grid gap-6 sm:grid-cols-2">
        <Field label="Date of birth">
          <Input type="date" value={draft.dateOfBirth} onChange={(e) => set("dateOfBirth", e.target.value)} />
        </Field>
        <Field label="Nationality">
          <Input
            value={draft.nationality}
            onChange={(e) => set("nationality", e.target.value)}
            placeholder="e.g. Zimbabwean"
          />
        </Field>
      </div>
      <Field label="How do you identify?">
        <ChoiceGroup
          columns={3}
          options={genderOptions}
          value={draft.gender ? [draft.gender] : []}
          onChange={(v) => set("gender", (v[0] as Gender) ?? null)}
        />
      </Field>
      <Field label="City">
        <Input value={draft.city} onChange={(e) => set("city", e.target.value)} placeholder="e.g. Harare" />
      </Field>
      <Field label="Languages you speak">
        <ChipGroup
          options={languageOptions.map((l) => ({ value: l, label: l }))}
          value={draft.languages}
          onChange={(v) => set("languages", v)}
        />
      </Field>
    </div>
  )
}

function IntentionStep({ draft, set }: StepProps) {
  return (
    <ChoiceGroup
      options={intentionOptions}
      value={draft.intention ? [draft.intention] : []}
      onChange={(v) => set("intention", (v[0] as RelationshipIntention) ?? null)}
    />
  )
}

function ProfessionStep({ draft, set }: StepProps) {
  return (
    <div className="flex flex-col gap-6">
      <Field label="Your profession or role">
        <Input
          value={draft.profession}
          onChange={(e) => set("profession", e.target.value)}
          placeholder="e.g. Physician, Software Engineer, Attorney"
        />
      </Field>
      <Field label="Industry">
        <ChipGroup
          options={industryOptions.map((i) => ({ value: i, label: i }))}
          value={draft.industry ? [draft.industry] : []}
          onChange={(v) => set("industry", v[0] ?? "")}
          multi={false}
        />
      </Field>
      <div className="grid gap-6 sm:grid-cols-2">
        <Field label="Career level">
          <ChipGroup
            options={careerLevelOptions.map((c) => ({ value: c, label: c }))}
            value={draft.careerLevel ? [draft.careerLevel] : []}
            onChange={(v) => set("careerLevel", v[0] ?? "")}
            multi={false}
          />
        </Field>
        <Field label="Highest education">
          <ChipGroup
            options={educationOptions.map((c) => ({ value: c, label: c }))}
            value={draft.education ? [draft.education] : []}
            onChange={(v) => set("education", v[0] ?? "")}
            multi={false}
          />
        </Field>
      </div>
      <label className="flex items-start gap-3 rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">
        <input
          type="checkbox"
          checked={draft.employerPublic}
          onChange={(e) => set("employerPublic", e.target.checked)}
          className="mt-0.5 size-4 accent-primary"
        />
        <span>
          Show my industry and career level on my profile. Your exact employer is always kept private
          unless you explicitly share it.
        </span>
      </label>
    </div>
  )
}

function PersonalityStep({ draft, set }: StepProps) {
  return (
    <div className="flex flex-col gap-8">
      <Field label="Interests — pick at least 3">
        <ChipGroup
          options={interestOptions.map((i) => ({ value: i, label: i }))}
          value={draft.interests}
          onChange={(v) => set("interests", v)}
        />
      </Field>
      <Field label="Core values — pick at least 3">
        <ChipGroup
          options={valueOptions.map((i) => ({ value: i, label: i }))}
          value={draft.values}
          onChange={(v) => set("values", v)}
        />
      </Field>
    </div>
  )
}

function StoryStep({ draft, set }: StepProps) {
  return (
    <Field label="A little about you">
      <Textarea
        value={draft.about}
        onChange={(e) => set("about", e.target.value)}
        rows={7}
        placeholder="What are you passionate about? What does a good weekend look like? What are you hoping to find? Write like you're talking to someone you'd like to meet."
      />
      <p className={cn("text-xs", draft.about.length < 40 ? "text-muted-foreground" : "text-success")}>
        {draft.about.length} characters {draft.about.length < 40 ? "(aim for a few sentences)" : "— looks great"}
      </p>
    </Field>
  )
}

function FamilyStep({ draft, set }: StepProps) {
  return (
    <ChoiceGroup
      columns={2}
      options={childrenPlanOptions}
      value={draft.wantsChildren ? [draft.wantsChildren] : []}
      onChange={(v) => set("wantsChildren", (v[0] as Draft["wantsChildren"]) ?? null)}
    />
  )
}

function PreferencesStep({ draft, set }: StepProps) {
  return (
    <div className="flex flex-col gap-8">
      <Field label="I'd like to meet">
        <ChoiceGroup
          columns={3}
          multi
          options={genderOptions}
          value={draft.genderPreference}
          onChange={(v) => set("genderPreference", v as Gender[])}
        />
      </Field>
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <Label>Age range</Label>
          <span className="text-sm font-medium text-foreground">
            {draft.ageRange[0]} – {draft.ageRange[1]}
          </span>
        </div>
        <RangeSlider
          min={18}
          max={70}
          value={draft.ageRange}
          onValueChange={(v) => set("ageRange", v)}
        />
      </div>
      <Field label="Geographic preference">
        <ChoiceGroup
          columns={2}
          options={geographicOptions}
          value={draft.geographicMode ? [draft.geographicMode] : []}
          onChange={(v) => set("geographicMode", (v[0] as GeographicMode) ?? null)}
        />
      </Field>
    </div>
  )
}
