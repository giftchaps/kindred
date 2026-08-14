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
import type {
  AuthSession,
  DatePlan,
  Match,
  Message,
  NotificationPreferences,
  Preferences,
  Profile,
  VerificationItem,
  VerificationSummary,
} from '@/types'
import { TOKEN_STORAGE_KEY, USER_STORAGE_KEY } from '@/lib/api/constants'
import { setSessionCookie } from '@/lib/session'
import {
  conversationPrompts,
  mockAdminMetrics,
  mockAdminReports,
  mockAdminUsers,
  mockAdminVerifications,
  mockConversations,
  mockDatePlan,
  mockMatches,
  mockMessages,
  mockNotificationPreferences,
  mockNotifications,
  mockPlans,
  mockPreferences,
  mockProfile,
  mockRecommendations,
  mockUser,
  mockVenues,
  mockVerification,
} from '@/mocks/data'

const delay = (ms = 500) => new Promise((r) => setTimeout(r, ms))
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v))

const TOKEN_KEY = TOKEN_STORAGE_KEY
const USER_KEY = USER_STORAGE_KEY

/* ---- in-session mutable state ---- */
let profileState: Profile = clone(mockProfile)
let preferencesState: Preferences = clone(mockPreferences)
let verificationState: VerificationItem[] = clone(mockVerification)
const matchState: Match[] = clone(mockMatches)
const messageState: Record<string, Message[]> = clone(mockMessages)
let datePlanState: DatePlan = clone(mockDatePlan)
let notificationPrefsState: NotificationPreferences = clone(mockNotificationPreferences)
let blockedState: { id: string; firstName: string }[] = []

function summarise(items: VerificationItem[]): VerificationSummary {
  const find = (l: string) => items.find((i) => i.layer === l)?.status ?? 'not_started'
  return {
    email: find('email'),
    phone: find('phone'),
    identity: find('identity'),
    profession: find('profession'),
  } as VerificationSummary
}

export const mockAuthService: AuthService = {
  async register(input) {
    await delay()
    const session: AuthSession = {
      user: { ...mockUser, email: input.email, onboardingComplete: false, phone: input.phone },
      token: 'mock-token',
      expiresAt: new Date(Date.now() + 86400000).toISOString(),
    }
    if (typeof window !== 'undefined') {
      localStorage.setItem(TOKEN_KEY, session.token)
      localStorage.setItem(USER_KEY, JSON.stringify(session.user))
      setSessionCookie(session)
    }
    return session
  },
  async login(input) {
    await delay()
    const isAdmin = input.email.trim().toLowerCase().startsWith('admin')
    const session: AuthSession = {
      user: { ...mockUser, email: input.email, role: isAdmin ? 'admin' : 'member' },
      token: 'mock-token',
      expiresAt: new Date(Date.now() + 86400000).toISOString(),
    }
    if (typeof window !== 'undefined') {
      localStorage.setItem(TOKEN_KEY, session.token)
      localStorage.setItem(USER_KEY, JSON.stringify(session.user))
      setSessionCookie(session)
    }
    return session
  },
  async logout() {
    await delay(200)
    if (typeof window !== 'undefined') {
      localStorage.removeItem(TOKEN_KEY)
      localStorage.removeItem(USER_KEY)
      setSessionCookie(null)
    }
  },
  async getSession() {
    await delay(200)
    if (typeof window === 'undefined') return null
    const token = localStorage.getItem(TOKEN_KEY)
    const user = localStorage.getItem(USER_KEY)
    if (!token || !user) return null
    return { token, user: JSON.parse(user), expiresAt: new Date(Date.now() + 86400000).toISOString() }
  },
  async forgotPassword() {
    await delay()
  },
  async requestOtp() {
    await delay()
  },
  async verifyOtp(channel) {
    await delay()
    const user = { ...mockUser }
    if (channel === 'email') user.emailVerified = true
    if (channel === 'phone') user.phoneVerified = true
    return user
  },
}

export const mockProfileService: ProfileService = {
  async get() {
    await delay(300)
    return clone(profileState)
  },
  async update(patch) {
    await delay()
    profileState = { ...profileState, ...patch }
    return clone(profileState)
  },
  async uploadPhoto() {
    await delay(700)
    const pool = [
      '/images/member-tariro.png',
      '/images/member-rutendo.png',
      '/images/member-chiedza.png',
    ]
    return { url: pool[Math.floor(Math.random() * pool.length)] }
  },
}

export const mockPreferenceService: PreferenceService = {
  async get() {
    await delay(300)
    return clone(preferencesState)
  },
  async update(patch) {
    await delay()
    preferencesState = { ...preferencesState, ...patch }
    return clone(preferencesState)
  },
}

export const mockVerificationService: VerificationService = {
  async get() {
    await delay(300)
    return clone(verificationState)
  },
  async summary() {
    await delay(200)
    return summarise(verificationState)
  },
  async start(layer, method) {
    await delay()
    verificationState = verificationState.map((v) =>
      v.layer === layer
        ? { ...v, status: 'pending', method, updatedAt: new Date().toISOString() }
        : v,
    )
    return verificationState.find((v) => v.layer === layer)!
  },
}

export const mockMatchingService: MatchingService = {
  async getCurrent() {
    await delay(400)
    return clone(matchState.find((m) => m.status === 'new') ?? null)
  },
  async list() {
    await delay(300)
    return clone(matchState)
  },
  async get(id) {
    await delay(300)
    const m = matchState.find((x) => x.id === id)
    if (!m) throw new Error('Match not found')
    return clone(m)
  },
  async decide(id, input) {
    await delay()
    const m = matchState.find((x) => x.id === id)
    if (!m) throw new Error('Match not found')
    m.myDecision = input.decision
    m.decidedAt = new Date().toISOString()
    if (input.decision === 'interested') m.status = 'awaiting_them'
    else if (input.decision === 'not_interested') m.status = 'declined'
    return clone(m)
  },
  async history() {
    await delay(300)
    return clone(matchState.filter((m) => m.status !== 'new'))
  },
}

export const mockMessageService: MessageService = {
  async listConversations() {
    await delay(300)
    return clone(mockConversations)
  },
  async getMessages(conversationId) {
    await delay(300)
    return clone(messageState[conversationId] ?? [])
  },
  async send(conversationId, body, imageUrl) {
    await delay(250)
    const msg: Message = {
      id: `msg_${Date.now()}`,
      conversationId,
      senderId: 'u_self',
      body,
      imageUrl,
      sentAt: new Date().toISOString(),
      read: false,
    }
    messageState[conversationId] = [...(messageState[conversationId] ?? []), msg]
    return clone(msg)
  },
}

export const mockDateService: DateService = {
  async create(matchId) {
    await delay()
    datePlanState = { ...clone(mockDatePlan), matchId, status: 'collecting' }
    return clone(datePlanState)
  },
  async get() {
    await delay(300)
    return clone(datePlanState)
  },
  async submitPreference(id, pref) {
    await delay()
    datePlanState = { ...datePlanState, myPreference: pref, status: 'proposed' }
    return clone(datePlanState)
  },
  async getRecommendations() {
    await delay(700)
    return clone(mockRecommendations)
  },
  async selectVenue(id, venueId, scheduledFor) {
    await delay()
    const rec = mockRecommendations.find((r) => r.venue.id === venueId)
    datePlanState = {
      ...datePlanState,
      selectedVenue: rec?.venue,
      scheduledFor,
      status: 'awaiting_confirmation',
      generalLocation: rec?.venue.suburb,
      priceEstimate: rec?.estimatedSpend,
    }
    return clone(datePlanState)
  },
  async updateStatus(id, status) {
    await delay(300)
    datePlanState = { ...datePlanState, status }
    return clone(datePlanState)
  },
}

export const mockFeedbackService: FeedbackService = {
  async submit() {
    await delay()
  },
}

export const mockSafetyService: SafetyService = {
  async report() {
    await delay()
  },
  async block(targetUserId) {
    await delay()
    blockedState = [...blockedState, { id: targetUserId, firstName: 'Member' }]
  },
  async unblock(targetUserId) {
    await delay()
    blockedState = blockedState.filter((b) => b.id !== targetUserId)
  },
  async listBlocked() {
    await delay(200)
    return clone(blockedState)
  },
}

export const mockBillingService: BillingService = {
  async getPlans() {
    await delay(300)
    return clone(mockPlans)
  },
  async getSubscription() {
    await delay(300)
    return { planId: 'standard', status: 'active', renewsAt: '2026-11-02T00:00:00Z' }
  },
  async createCheckoutSession(planId) {
    await delay()
    return { url: `#checkout-${planId}`, sessionId: `cs_${Date.now()}` }
  },
}

export const mockNotificationService: NotificationService = {
  async list() {
    await delay(300)
    return clone(mockNotifications)
  },
  async getPreferences() {
    await delay(200)
    return clone(notificationPrefsState)
  },
  async updatePreferences(prefs) {
    await delay(300)
    notificationPrefsState = clone(prefs)
    return clone(notificationPrefsState)
  },
  async markRead() {
    await delay(150)
  },
}

const adminVerificationState = clone(mockAdminVerifications)
const adminReportState = clone(mockAdminReports)

const mockAnalytics = {
  growth: [
    { month: 'Jan', members: 640, verified: 470 },
    { month: 'Feb', members: 810, verified: 610 },
    { month: 'Mar', members: 1020, verified: 790 },
    { month: 'Apr', members: 1260, verified: 1010 },
    { month: 'May', members: 1580, verified: 1290 },
    { month: 'Jun', members: 1940, verified: 1630 },
  ],
  funnel: [
    { stage: 'Applied', value: 3200 },
    { stage: 'Verified', value: 1940 },
    { stage: 'Onboarded', value: 1710 },
    { stage: 'Matched', value: 1480 },
    { stage: 'Met in person', value: 620 },
  ],
  outcomes: [
    { month: 'Jan', introductions: 210, dates: 74 },
    { month: 'Feb', introductions: 280, dates: 96 },
    { month: 'Mar', introductions: 350, dates: 128 },
    { month: 'Apr', introductions: 410, dates: 163 },
    { month: 'May', introductions: 500, dates: 205 },
    { month: 'Jun', introductions: 610, dates: 262 },
  ],
}

export const mockAdminService: AdminService = {
  async metrics() {
    await delay(300)
    return clone(mockAdminMetrics)
  },
  async analytics() {
    await delay(400)
    return clone(mockAnalytics)
  },
  async users() {
    await delay(300)
    return clone(mockAdminUsers)
  },
  async verifications() {
    await delay(300)
    return clone(adminVerificationState)
  },
  async approveVerification(id) {
    await delay(300)
    const row = adminVerificationState.find((r) => r.id === id)
    if (row) row.status = 'verified'
  },
  async rejectVerification(id) {
    await delay(300)
    const row = adminVerificationState.find((r) => r.id === id)
    if (row) row.status = 'rejected'
  },
  async reports() {
    await delay(300)
    return clone(adminReportState)
  },
  async resolveReport(id) {
    await delay(300)
    const row = adminReportState.find((r) => r.id === id)
    if (row) row.status = 'resolved'
  },
  async venues() {
    await delay(300)
    return clone(mockVenues)
  },
}

export { conversationPrompts }
