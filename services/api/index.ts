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

export const apiProfileService: ProfileService = {
  get: () => apiFetch(endpoints.profile.get),
  update: (patch) => apiFetch(endpoints.profile.update, { method: 'PUT', body: patch }),
  uploadPhoto: async (file) => {
    const form = new FormData()
    form.append('file', file)
    const res = await fetch(endpoints.profile.photos, { method: 'POST', body: form })
    return res.json()
  },
}

export const apiPreferenceService: PreferenceService = {
  get: () => apiFetch(endpoints.preferences.get),
  update: (patch) => apiFetch(endpoints.preferences.update, { method: 'PUT', body: patch }),
}

export const apiVerificationService: VerificationService = {
  get: () => apiFetch(endpoints.verification.get),
  summary: () => apiFetch(`${endpoints.verification.get}/summary`),
  start: (layer, method) =>
    apiFetch(endpoints.verification.start, { method: 'POST', body: { layer, method } }),
}

export const apiMatchingService: MatchingService = {
  getCurrent: () => apiFetch(`${endpoints.matches.list}/current`),
  list: () => apiFetch(endpoints.matches.list),
  get: (id) => apiFetch(endpoints.matches.get(id)),
  decide: (id, input) => apiFetch(endpoints.matches.decision(id), { method: 'POST', body: input }),
  history: () => apiFetch(endpoints.matches.history),
}

export const apiMessageService: MessageService = {
  listConversations: () => apiFetch(endpoints.conversations.list),
  getMessages: (id) => apiFetch(endpoints.conversations.messages(id)),
  send: (id, body, imageUrl) =>
    apiFetch(endpoints.conversations.messages(id), { method: 'POST', body: { body, imageUrl } }),
}

export const apiDateService: DateService = {
  create: (matchId) => apiFetch(endpoints.dates.create, { method: 'POST', body: { matchId } }),
  get: (id) => apiFetch(endpoints.dates.get(id)),
  submitPreference: (id, pref) =>
    apiFetch(endpoints.dates.preferences(id), { method: 'POST', body: pref }),
  getRecommendations: (id) => apiFetch(endpoints.dates.recommendations(id)),
  selectVenue: (id, venueId, scheduledFor) =>
    apiFetch(endpoints.dates.update(id), {
      method: 'PUT',
      body: { venueId, scheduledFor, status: 'awaiting_confirmation' },
    }),
  updateStatus: (id, status) =>
    apiFetch(endpoints.dates.update(id), { method: 'PUT', body: { status } }),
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
  getPlans: () => apiFetch(endpoints.subscription.plans),
  getSubscription: () => apiFetch(endpoints.subscription.get),
  createCheckoutSession: (planId) =>
    apiFetch(endpoints.subscription.checkout, { method: 'POST', body: { planId } }),
}

export const apiNotificationService: NotificationService = {
  list: () => apiFetch(endpoints.notifications.list),
  getPreferences: () => apiFetch(endpoints.notifications.preferences),
  updatePreferences: (prefs) =>
    apiFetch(endpoints.notifications.preferences, { method: 'PUT', body: prefs }),
  markRead: (id) => apiFetch(`${endpoints.notifications.list}/${id}/read`, { method: 'POST' }),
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
