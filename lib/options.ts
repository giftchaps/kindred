import type { Gender, RelationshipIntention, GeographicMode } from "@/types"

export const genderOptions: { value: Gender; label: string }[] = [
  { value: "woman", label: "Woman" },
  { value: "man", label: "Man" },
  { value: "non_binary", label: "Non-binary" },
]

export const intentionOptions: { value: RelationshipIntention; label: string; description: string }[] = [
  { value: "serious", label: "A serious relationship", description: "Looking for something committed and lasting" },
  { value: "marriage", label: "Marriage", description: "Ready to find a life partner" },
  { value: "open_to_marriage", label: "Open to marriage", description: "Serious, and marriage could follow" },
  { value: "companionship", label: "Companionship", description: "Genuine connection and companionship" },
  { value: "undecided", label: "Still figuring it out", description: "Open to seeing where things go" },
]

export const geographicOptions: { value: GeographicMode; label: string; description: string }[] = [
  { value: "local", label: "Local", description: "People near me" },
  { value: "countrywide", label: "Countrywide", description: "Anywhere in my country" },
  { value: "diaspora", label: "Diaspora", description: "Connected to my community abroad" },
  { value: "relocation", label: "Open to relocation", description: "Distance is no barrier" },
]

export const languageOptions = [
  "English",
  "Shona",
  "Ndebele",
  "French",
  "Portuguese",
  "Swahili",
  "Zulu",
  "Afrikaans",
  "Arabic",
]

export const interestOptions = [
  "Travel",
  "Cooking",
  "Fitness",
  "Reading",
  "Music",
  "Art & galleries",
  "Hiking",
  "Photography",
  "Wine & dining",
  "Entrepreneurship",
  "Faith & spirituality",
  "Volunteering",
  "Film & theatre",
  "Dancing",
  "Football",
  "Podcasts",
  "Fashion",
  "Gaming",
]

export const valueOptions = [
  "Family",
  "Ambition",
  "Faith",
  "Honesty",
  "Kindness",
  "Independence",
  "Adventure",
  "Loyalty",
  "Humour",
  "Stability",
  "Growth",
  "Community",
]

export const industryOptions = [
  "Technology",
  "Finance & banking",
  "Healthcare & medicine",
  "Law",
  "Education",
  "Engineering",
  "Consulting",
  "Media & creative",
  "Government & public sector",
  "Entrepreneurship",
  "Non-profit",
  "Other",
]

export const careerLevelOptions = [
  "Early career",
  "Mid-level",
  "Senior",
  "Executive / leadership",
  "Founder / owner",
]

export const educationOptions = [
  "High school",
  "Diploma",
  "Bachelor's degree",
  "Master's degree",
  "Doctorate",
  "Professional qualification",
]

export const childrenPlanOptions: { value: "yes" | "no" | "open" | "unsure"; label: string }[] = [
  { value: "yes", label: "Want children" },
  { value: "no", label: "Don't want children" },
  { value: "open", label: "Open to children" },
  { value: "unsure", label: "Not sure yet" },
]

export const yesNoOpenOptions = ["Yes", "No", "Sometimes", "Prefer not to say"]

export const relationshipIntentionLabel: Record<RelationshipIntention, string> = {
  serious: "Serious relationship",
  marriage: "Marriage-minded",
  open_to_marriage: "Open to marriage",
  companionship: "Companionship",
  undecided: "Figuring it out",
}
