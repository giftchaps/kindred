/**
 * REST implementations of the service interfaces.
 *
 * Auth: Real Supabase Auth (not via FastAPI).
 * Profile/Preferences: FastAPI endpoints with Supabase JWT tokens.
 * These are wired up automatically when NEXT_PUBLIC_USE_MOCK_API=false.
 * Feature code never imports these directly — it imports from `services/index.ts`.
 */
import { apiFetch } from '@/lib/api/http'
import { endpoints } from '@/lib/api/config'
import {
  supabaseRegister,
  supabaseLogin,
  supabaseLogout,
  supabaseGetSession,
  supabaseForgotPassword,
  supabaseVerifyOtp,
  supabaseRequestOtp,
} from '@/lib/supabase/auth'
import type {
  AdminService,
  AuthService,
  BillingService,
  DateService,
  FeedbackService,
  MatchingService,
  MessageService,
  NotificationService,
  PreferenceService,
  ProfileService,
  SafetyService,
  VerificationService,
} from '@/services/interfaces'

export const apiAuthService: AuthService = {
  register: supabaseRegister,
  login: supabaseLogin,
  logout: supabaseLogout,
  getSession: supabaseGetSession,
  forgotPassword: supabaseForgotPassword,
  requestOtp: async (channel: 'email' | 'phone') => {
    // OTP request to be implemented
    throw new Error('OTP request not yet implemented')
  },
  verifyOtp: async (channel: 'email' | 'phone', code: string) => {
    // Map phone to sms for Supabase
    const supabaseChannel = channel === 'phone' ? 'phone' : 'email'
    return supabaseVerifyOtp(supabaseChannel, code) as any
  },
}

// Serialize camelCase Profile fields → snake_case backend fields.
// Only maps fields that the backend ProfileUpdate schema accepts.
function serializeProfile(patch: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {}
  if (patch.firstName !== undefined)            out.first_name = patch.firstName
  if (patch.lastName !== undefined)             out.last_name = patch.lastName
  if (patch.dateOfBirth !== undefined)          out.date_of_birth = patch.dateOfBirth
  if (patch.gender !== undefined)               out.gender = patch.gender
  if (patch.nationality !== undefined)          out.nationality = patch.nationality
  if (patch.languages !== undefined)            out.languages = patch.languages
  if (patch.about !== undefined)                out.about = patch.about
  if (patch.interests !== undefined)            out.interests = patch.interests
  if (patch.values !== undefined)               out.values = patch.values
  if (patch.family !== undefined)               out.family = patch.family
  if (patch.relationshipIntention !== undefined) out.relationship_intention = patch.relationshipIntention
  // location nested → flat
  if (patch.location !== undefined) {
    if (patch.location.country !== undefined)   out.country = patch.location.country
    if (patch.location.city !== undefined)       out.city = patch.location.city
    if (patch.location.suburb !== undefined)     out.suburb = patch.location.suburb
  }
  // top-level country/city (when passed flat already)
  if (patch.country !== undefined)              out.country = patch.country
  if (patch.city !== undefined)                 out.city = patch.city
  // professional sub-object
  if (patch.professional !== undefined) {
    const p = patch.professional
    const prof: Record<string, any> = {}
    if (p.profession !== undefined)       prof.profession = p.profession
    if (p.industry !== undefined)         prof.industry = p.industry
    if (p.education !== undefined)        prof.education = p.education
    if (p.careerLevel !== undefined)      prof.career_level = p.careerLevel
    if (p.career_level !== undefined)     prof.career_level = p.career_level
    if (p.employer !== undefined)         prof.employer = p.employer
    if (p.employerPublic !== undefined)   prof.employer_public = p.employerPublic
    if (p.employer_public !== undefined)  prof.employer_public = p.employer_public
    if (p.linkedinUrl !== undefined)      prof.linkedin_url = p.linkedinUrl
    if (p.yearsExperience !== undefined)  prof.years_experience = p.yearsExperience
    out.professional = prof
  }
  return out
}

// Serialize camelCase Preferences fields → snake_case backend fields.
function serializePreferences(patch: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {}
  if (patch.ageRange !== undefined)              out.age_range = patch.ageRange
  if (patch.age_range !== undefined)             out.age_range = patch.age_range
  if (patch.genderPreference !== undefined)      out.gender_preference = patch.genderPreference
  if (patch.gender_preference !== undefined)     out.gender_preference = patch.gender_preference
  if (patch.relationshipIntention !== undefined) out.relationship_intention = patch.relationshipIntention
  if (patch.relationship_intention !== undefined) out.relationship_intention = patch.relationship_intention
  if (patch.maxDistanceKm !== undefined)         out.max_distance_km = patch.maxDistanceKm
  if (patch.max_distance_km !== undefined)       out.max_distance_km = patch.max_distance_km
  if (patch.geographicMode !== undefined)        out.geographic_mode = patch.geographicMode
  if (patch.geographic_mode !== undefined)       out.geographic_mode = patch.geographic_mode
  return out
}

// Deserialize the backend ProfileResponse (snake_case flat) → frontend Profile shape (camelCase nested).
function deserializeProfile(raw: Record<string, any>): Record<string, any> {
  const prof = raw.professional ?? {}
  return {
    id: raw.id,
    userId: raw.user_id,
    firstName: raw.first_name ?? '',
    lastName: raw.last_name,
    dateOfBirth: raw.date_of_birth,
    age: raw.age,
    gender: raw.gender,
    nationality: raw.nationality,
    languages: raw.languages ?? [],
    location: {
      country: raw.country ?? '',
      city: raw.city ?? '',
      suburb: raw.suburb,
    },
    about: raw.about,
    photos: raw.photos ?? [],
    professional: {
      profession: prof.profession ?? '',
      industry: prof.industry,
      education: prof.education,
      qualification: prof.qualification,
      careerLevel: prof.career_level ?? prof.careerLevel,
      employer: prof.employer,
      employerPublic: prof.employer_public ?? prof.employerPublic ?? false,
      linkedinUrl: prof.linkedin_url ?? prof.linkedinUrl,
      yearsExperience: prof.years_experience ?? prof.yearsExperience,
    },
    relationshipIntention: raw.relationship_intention ?? raw.relationshipIntention,
    family: raw.family ?? {},
    lifestyle: raw.lifestyle ?? {},
    values: raw.values ?? [],
    interests: raw.interests ?? [],
    personality: raw.personality ?? {},
    completeness: raw.completeness ?? 0,
  }
}

export const apiProfileService: ProfileService = {
  get: () => apiFetch<Record<string, any>>(endpoints.profile.get).then(deserializeProfile) as any,
  update: (patch) => apiFetch<Record<string, any>>(endpoints.profile.update, { method: 'PUT', body: serializeProfile(patch as any) }).then(deserializeProfile) as any,
  uploadPhoto: async (file) => {
    const form = new FormData()
    form.append('file', file)
    const res = await fetch(endpoints.profile.photos, { method: 'POST', body: form })
    return res.json()
  },
}

export const apiPreferenceService: PreferenceService = {
  get: () => apiFetch(endpoints.preferences.get),
  update: (patch) => apiFetch(endpoints.preferences.update, { method: 'PUT', body: serializePreferences(patch as any) }),
}

// Map frontend VerificationLayer → backend verification_type value.
// "profession" is the frontend term; the backend enum uses "professional".
function serializeVerificationLayer(layer: string): string {
  return layer === 'profession' ? 'professional' : layer
}

// Map frontend ProfessionalVerificationMethod → backend method enum values.
const VERIFICATION_METHOD_MAP: Record<string, string> = {
  professional_email: 'work_email',
  registration: 'professional_registration',
  qualification_document: 'document',
  // pass-through values that match on both sides
  linkedin: 'linkedin',
  manual_review: 'manual_review',
}

function serializeVerificationMethod(method: string | undefined): string | undefined {
  if (!method) return undefined
  return VERIFICATION_METHOD_MAP[method] ?? method
}

export const apiVerificationService: VerificationService = {
  get: () => apiFetch(endpoints.verification.get),
  summary: () => apiFetch(`${endpoints.verification.get}/summary`),
  start: (layer, method) =>
    apiFetch(endpoints.verification.start, {
      method: 'POST',
      body: {
        verification_type: serializeVerificationLayer(layer),
        method: serializeVerificationMethod(method),
      },
    }),
}

export const apiMatchingService: MatchingService = {
  getCurrent: () => apiFetch(endpoints.matches.current),
  list: () => apiFetch(endpoints.matches.list),
  get: (id) => apiFetch(endpoints.matches.get(id)),
  decide: (id, input) => apiFetch(endpoints.matches.decision(id), { method: 'POST', body: input }),
  history: () => apiFetch(endpoints.matches.history),
}

function deserializeConversation(raw: Record<string, any>): Record<string, any> {
  const p = raw.participant ?? {}
  return {
    id: raw.id,
    matchId: raw.match_id ?? raw.introduction_id ?? raw.id,
    participant: {
      id: p.id ?? p.user_id ?? '',
      firstName: p.firstName ?? p.first_name ?? '',
      photos: p.photos ?? [],
      professionDisplay: p.professionDisplay ?? p.profession_display ?? p.profession ?? 'Professional',
      generalLocation: p.generalLocation ?? p.general_location ?? p.city ?? '',
    },
    lastMessagePreview: raw.last_message_preview ?? raw.lastMessagePreview,
    lastMessageAt: raw.last_message_at ?? raw.lastMessageAt,
    unreadCount: raw.unread_count ?? raw.unreadCount ?? 0,
  }
}

function deserializeMessage(raw: Record<string, any>): Record<string, any> {
  return {
    id: raw.id,
    conversationId: raw.conversation_id ?? raw.conversationId,
    senderId: raw.sender_id ?? raw.senderId,
    body: raw.body,
    imageUrl: raw.image_url ?? raw.imageUrl,
    sentAt: raw.sent_at ?? raw.sentAt,
    read: raw.read ?? false,
  }
}

export const apiMessageService: MessageService = {
  listConversations: () =>
    apiFetch<Record<string, any>[]>(endpoints.conversations.list)
      .then((items) => items.map(deserializeConversation)) as any,
  getMessages: (id) =>
    apiFetch<Record<string, any>[]>(endpoints.conversations.messages(id))
      .then((items) => items.map(deserializeMessage)) as any,
  send: (id, body, imageUrl) =>
    apiFetch<Record<string, any>>(endpoints.conversations.messages(id), {
      method: 'POST',
      body: { body, image_url: imageUrl ?? undefined },
    }).then(deserializeMessage) as any,
}

export const apiDateService: DateService = {
  create: (matchId) => apiFetch(endpoints.dates.forConversation(matchId)),
  get: (id) => apiFetch(endpoints.dates.forConversation(id)),
  submitPreference: (id, pref) =>
    apiFetch(endpoints.dates.preferences(id), { method: 'PUT', body: pref }),
  getRecommendations: (id) => apiFetch(endpoints.dates.preferences(id)),
  selectVenue: (id, venueId, scheduledFor) =>
    apiFetch(endpoints.dates.propose(id), {
      method: 'POST',
      body: { venue_id: venueId, scheduled_for: scheduledFor },
    }),
  updateStatus: (id, status) => {
    if (status === 'confirmed') return apiFetch(endpoints.dates.confirm(id), { method: 'POST' })
    if (status === 'cancelled') return apiFetch(endpoints.dates.cancel(id), { method: 'POST' })
    if (status === 'completed') return apiFetch(endpoints.dates.complete(id), { method: 'POST' })
    return apiFetch(endpoints.dates.confirm(id), { method: 'POST' })
  },
}

export const apiFeedbackService: FeedbackService = {
  submit: (feedback) => apiFetch(endpoints.feedback, { method: 'POST', body: feedback }),
}

export const apiSafetyService: SafetyService = {
  report: (report) => apiFetch(endpoints.reports, { method: 'POST', body: report }),
  block: (targetUserId) => apiFetch(endpoints.blocks, { method: 'POST', body: { targetUserId } }),
  unblock: (targetUserId) =>
    apiFetch(`${endpoints.blocks}/${targetUserId}`, { method: 'DELETE' }),
  listBlocked: () => apiFetch(endpoints.blocks),
}

export const apiBillingService: BillingService = {
  getPlans: (currency?: string) =>
    apiFetch(`${endpoints.membership.plans}${currency ? `?currency=${currency}` : ''}`),
  getSubscription: () => apiFetch(endpoints.membership.me),
  createCheckoutSession: (planId) =>
    apiFetch(endpoints.subscription.checkout, { method: 'POST', body: { planId } }),
}

export const apiNotificationService: NotificationService = {
  list: () => Promise.resolve([]),
  getPreferences: () => apiFetch<import('@/types').NotificationPreferences>(endpoints.notifications.preferences).catch(() => ({} as import('@/types').NotificationPreferences)),
  updatePreferences: (prefs) =>
    apiFetch<import('@/types').NotificationPreferences>(endpoints.notifications.preferences, { method: 'PUT', body: prefs }).catch(() => ({} as import('@/types').NotificationPreferences)),
  markRead: (_id) => Promise.resolve(),
}

export const apiLocationService = {
  update: (coords: { latitude: number; longitude: number; accuracy_m?: number }) =>
    apiFetch(endpoints.location.update, { method: 'PUT', body: coords }),
}

export const apiAdminService: AdminService = {
  metrics: () => apiFetch(endpoints.admin.metrics),
  analytics: () => apiFetch(endpoints.admin.analytics),
  users: () => apiFetch(endpoints.admin.users),
  verifications: () => apiFetch(endpoints.admin.verifications),
  approveVerification: (id) =>
    apiFetch(`${endpoints.admin.verifications}/${id}/approve`, { method: 'POST' }),
  rejectVerification: (id) =>
    apiFetch(`${endpoints.admin.verifications}/${id}/reject`, { method: 'POST' }),
  reports: () => apiFetch(endpoints.admin.reports),
  resolveReport: (id) =>
    apiFetch(`${endpoints.admin.reports}/${id}/resolve`, { method: 'POST' }),
  venues: () => apiFetch(endpoints.admin.venues),
}
