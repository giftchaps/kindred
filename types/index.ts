/**
 * Domain types mapping to backend (FastAPI/PostgreSQL) resources.
 * These are the API contract the frontend expects. The mock services and the
 * eventual REST services must both satisfy these shapes.
 */

export type ID = string
export type ISODate = string

/* ------------------------------------------------------------------ */
/* Auth & account                                                     */
/* ------------------------------------------------------------------ */

export type AccountStatus =
  | 'active'
  | 'paused'
  | 'taking_break'
  | 'dating_someone'
  | 'in_relationship'

export interface User {
  id: ID
  email: string
  phone?: string
  emailVerified: boolean
  phoneVerified: boolean
  onboardingComplete: boolean
  accountStatus: AccountStatus
  role: 'member' | 'admin'
  createdAt: ISODate
}

export interface AuthSession {
  user: User
  token: string
  expiresAt: ISODate
}

export interface RegisterInput {
  email: string
  password: string
  phone?: string
}

export interface LoginInput {
  email: string
  password: string
}

/* ------------------------------------------------------------------ */
/* Profile                                                            */
/* ------------------------------------------------------------------ */

export type Gender = 'woman' | 'man' | 'non_binary'
export type RelationshipIntention =
  | 'serious'
  | 'marriage'
  | 'open_to_marriage'
  | 'companionship'
  | 'undecided'

export interface ProfessionalProfile {
  profession: string
  industry?: string
  education?: string
  qualification?: string
  careerLevel?: string
  employer?: string
  employerPublic: boolean
  linkedinUrl?: string
  yearsExperience?: number
}

export interface FamilyProfile {
  hasChildren?: boolean
  wantsChildren?: 'yes' | 'no' | 'open' | 'unsure'
  openToPartnerWithChildren?: boolean
  desiredFamilySize?: string
}

export interface Location {
  country: string
  city: string
  suburb?: string
  /** Approximate only — never an exact home address. */
  approxLat?: number
  approxLng?: number
}

export interface Profile {
  id: ID
  userId: ID
  firstName: string
  dateOfBirth: ISODate
  age: number
  gender: Gender
  nationality: string
  languages: string[]
  heightCm?: number
  location: Location
  about?: string
  photos: string[]
  professional: ProfessionalProfile
  relationshipIntention: RelationshipIntention
  family: FamilyProfile
  lifestyle: Record<string, string | string[]>
  values: string[] // ranked, most important first
  interests: string[]
  personality: Record<string, string>
  verification: VerificationSummary
  completeness: number // 0-100
}

/* ------------------------------------------------------------------ */
/* Verification                                                       */
/* ------------------------------------------------------------------ */

export type VerificationStatus =
  | 'not_started'
  | 'started'
  | 'pending'
  | 'verified'
  | 'rejected'
  | 'needs_info'

export type VerificationLayer = 'email' | 'phone' | 'identity' | 'profession'

export type ProfessionalVerificationMethod =
  | 'professional_email'
  | 'linkedin'
  | 'registration'
  | 'qualification_document'
  | 'manual_review'

export interface VerificationItem {
  layer: VerificationLayer
  status: VerificationStatus
  method?: ProfessionalVerificationMethod
  updatedAt?: ISODate
  note?: string
}

export interface VerificationSummary {
  email: VerificationStatus
  phone: VerificationStatus
  identity: VerificationStatus
  profession: VerificationStatus
}

/* ------------------------------------------------------------------ */
/* Preferences                                                        */
/* ------------------------------------------------------------------ */

export type GeographicMode = 'local' | 'countrywide' | 'diaspora' | 'relocation'
export type PreferenceStrength = 'required' | 'preferred'

export interface PreferenceValue<T> {
  value: T
  strength: PreferenceStrength
}

export interface Preferences {
  id: ID
  userId: ID
  // Non-negotiables
  ageRange: [number, number]
  genderPreference: Gender[]
  relationshipIntention: RelationshipIntention[]
  maxDistanceKm: number
  geographicMode: GeographicMode
  // Soft preferences (each carries required/preferred strength)
  nationality?: PreferenceValue<string[]>
  religion?: PreferenceValue<string[]>
  education?: PreferenceValue<string[]>
  profession?: PreferenceValue<string[]>
  lifestyle?: PreferenceValue<string[]>
  familyPlans?: PreferenceValue<string[]>
  children?: PreferenceValue<string>
  smoking?: PreferenceValue<string>
  drinking?: PreferenceValue<string>
  values?: PreferenceValue<string[]>
}

/* ------------------------------------------------------------------ */
/* Matching                                                           */
/* ------------------------------------------------------------------ */

export type MatchDecisionValue = 'interested' | 'not_interested' | 'maybe_later' | null
export type MatchStatus =
  | 'new'
  | 'awaiting_them'
  | 'mutual'
  | 'declined'
  | 'expired'
  | 'connection'

export interface CompatibilityFactor {
  label: string
  weight: number
  aligned: boolean
}

export interface CompatibilityScore {
  overall: number // 0-100
  headline: string // e.g. "Strong alignment"
  strengths: string[]
  differences: string[]
  factors: CompatibilityFactor[]
}

/** A member-facing view of a potential match (privacy-limited). */
export interface MatchCandidate {
  id: ID
  firstName: string
  age: number
  professionDisplay: string // privacy-aware, e.g. "Technology Professional"
  generalLocation: string // city/suburb only
  photos: string[]
  relationshipIntention: RelationshipIntention
  interests: string[]
  values: string[]
  lifestyleSummary: string
  about?: string
  verification: VerificationSummary
}

export interface Match {
  id: ID
  candidate: MatchCandidate
  status: MatchStatus
  compatibility: CompatibilityScore
  myDecision: MatchDecisionValue
  introducedAt: ISODate
  decidedAt?: ISODate
  conversationId?: ID
}

export type DeclineReason =
  | 'attraction'
  | 'distance'
  | 'lifestyle'
  | 'relationship_goals'
  | 'profession'
  | 'age'
  | 'values'
  | 'other'

export interface MatchDecisionInput {
  decision: Exclude<MatchDecisionValue, null>
  declineReasons?: DeclineReason[]
}

/* ------------------------------------------------------------------ */
/* Messaging                                                          */
/* ------------------------------------------------------------------ */

export interface Conversation {
  id: ID
  matchId: ID
  participant: Pick<MatchCandidate, 'id' | 'firstName' | 'photos' | 'professionDisplay'>
  lastMessagePreview?: string
  lastMessageAt?: ISODate
  unreadCount: number
}

export interface Message {
  id: ID
  conversationId: ID
  senderId: ID
  body: string
  imageUrl?: string
  sentAt: ISODate
  read: boolean
}

/* ------------------------------------------------------------------ */
/* Dates                                                              */
/* ------------------------------------------------------------------ */

export type DateActivity =
  | 'coffee'
  | 'dinner'
  | 'drinks'
  | 'brunch'
  | 'outdoor'
  | 'games'
  | 'museum'
  | 'live_music'
  | 'adventure'
  | 'surprise'

export type DateAtmosphere =
  | 'relaxed'
  | 'romantic'
  | 'upscale'
  | 'casual'
  | 'quiet'
  | 'lively'

export type TravelPreference = 'close_to_me' | 'midpoint' | 'willing_to_travel'
export type DatePlanStatus =
  | 'collecting'
  | 'proposed'
  | 'awaiting_confirmation'
  | 'confirmed'
  | 'completed'
  | 'cancelled'

export interface DatePreference {
  activities: DateActivity[]
  atmosphere: DateAtmosphere[]
  budgetTier: string // e.g. "R300–R600"
  travel: TravelPreference
  maxDistanceKm?: number
  availableDays: string[]
  availableTimes: string[]
}

export interface Venue {
  id: ID
  name: string
  category: string
  suburb: string
  priceLevel: 1 | 2 | 3 | 4
  atmosphere: DateAtmosphere[]
  rating?: number
  imageUrl?: string
  approxLat?: number
  approxLng?: number
  reservationUrl?: string
  sponsored?: boolean
}

export interface VenueRecommendation {
  id: ID
  venue: Venue
  estimatedSpend: string // "R700–R1,000 for two"
  avgTravelKm: number
  reasons: string[]
  activity: DateActivity
}

export interface DatePlan {
  id: ID
  matchId: ID
  conversationId: ID
  status: DatePlanStatus
  myPreference?: DatePreference
  partnerSubmitted: boolean
  selectedVenue?: Venue
  scheduledFor?: ISODate
  generalLocation?: string
  priceEstimate?: string
}

/* ------------------------------------------------------------------ */
/* Feedback                                                           */
/* ------------------------------------------------------------------ */

export interface Feedback {
  datePlanId: ID
  matchId: ID
  met: boolean
  seeAgain?: 'yes' | 'maybe' | 'no'
  qualities?: string[]
  privateNote?: string
}

/* ------------------------------------------------------------------ */
/* Safety                                                             */
/* ------------------------------------------------------------------ */

export type ReportReason =
  | 'harassment'
  | 'fake_identity'
  | 'inappropriate_content'
  | 'dishonesty'
  | 'scam'
  | 'safety_concern'
  | 'other'

export interface Report {
  targetUserId: ID
  reason: ReportReason
  details?: string
}

/* ------------------------------------------------------------------ */
/* Billing                                                            */
/* ------------------------------------------------------------------ */

export interface Plan {
  id: string
  name: string
  priceLabel: string
  interval: string
  tagline: string
  features: string[]
  highlighted?: boolean
  badge?: string
}

export interface Subscription {
  planId: string
  status: 'active' | 'trialing' | 'none' | 'cancelled'
  renewsAt?: ISODate
}

export interface CheckoutSession {
  url: string
  sessionId: string
}

/* ------------------------------------------------------------------ */
/* Notifications                                                      */
/* ------------------------------------------------------------------ */

export type NotificationChannel = 'push' | 'email' | 'sms'
export type NotificationEvent =
  | 'new_introduction'
  | 'mutual_match'
  | 'message'
  | 'date_planning'
  | 'date_reminder'
  | 'feedback_request'

export type NotificationPreferences = Record<
  NotificationEvent,
  Record<NotificationChannel, boolean>
>

export interface AppNotification {
  id: ID
  event: NotificationEvent
  title: string
  body: string
  createdAt: ISODate
  read: boolean
}

/* ------------------------------------------------------------------ */
/* Admin                                                              */
/* ------------------------------------------------------------------ */

export interface AdminMetric {
  key: string
  label: string
  value: number
  deltaPct?: number
}

export interface AdminUserRow {
  id: ID
  firstName: string
  email: string
  city: string
  profession: string
  status: AccountStatus | 'suspended' | 'banned'
  verified: boolean
  joinedAt: ISODate
}

export interface AdminVerificationRow {
  id: ID
  firstName: string
  layer: VerificationLayer
  method?: ProfessionalVerificationMethod
  submittedAt: ISODate
  status: VerificationStatus
}

export interface AdminReportRow {
  id: ID
  reporter: string
  target: string
  reason: ReportReason
  status: 'open' | 'reviewing' | 'resolved'
  createdAt: ISODate
}

export interface AdminAnalyticsGrowthPoint {
  month: string
  members: number
  verified: number
}

export interface AdminAnalyticsFunnelPoint {
  stage: string
  value: number
}

export interface AdminAnalyticsOutcomePoint {
  month: string
  introductions: number
  dates: number
}

export interface AdminAnalyticsData {
  growth: AdminAnalyticsGrowthPoint[]
  funnel: AdminAnalyticsFunnelPoint[]
  outcomes: AdminAnalyticsOutcomePoint[]
}

/* ------------------------------------------------------------------ */
/* Generic result envelope                                            */
/* ------------------------------------------------------------------ */

export interface Paginated<T> {
  items: T[]
  total: number
  page: number
  pageSize: number
}
