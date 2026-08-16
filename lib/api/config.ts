/**
 * Single source of truth for backend configuration.
 *
 * To connect the real FastAPI backend, set:
 *   NEXT_PUBLIC_API_BASE_URL=https://api.example.com
 *   NEXT_PUBLIC_USE_MOCK_API=false
 *
 * Nothing else in the app needs to change — the service registry in
 * `services/index.ts` reads `USE_MOCK` to pick the implementation.
 */

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:8000/api/v1'

export const USE_MOCK =
  process.env.NEXT_PUBLIC_USE_MOCK_API !== 'false' // default to mock

/** Provisional REST contract. Keep every path here so the backend can evolve
 *  without touching feature code. */
export const endpoints = {
  auth: {
    register: '/auth/register',
    login: '/auth/login',
    logout: '/auth/logout',
    session: '/auth/session',
    forgotPassword: '/auth/forgot-password',
    verifyEmail: '/auth/verify-email',
    verifyPhone: '/auth/verify-phone',
    requestOtp: '/auth/request-otp',
  },
  profile: {
    get: '/profile',
    update: '/profile',
    photos: '/profile/photos',
  },
  preferences: {
    get: '/preferences',
    update: '/preferences',
  },
  verification: {
    get: '/verification',
    start: '/verification/start',
    confirmOtp: '/verification/confirm-otp',
  },
  matches: {
    list: '/introductions',
    current: '/introductions/current',
    get: (id: string) => `/introductions/${id}`,
    decision: (id: string) => `/introductions/${id}/decision`,
    history: '/introductions/history',
  },
  conversations: {
    list: '/conversations',
    messages: (id: string) => `/conversations/${id}/messages`,
    markRead: (id: string) => `/conversations/${id}/messages/read`,
  },
  dates: {
    forConversation: (conversationId: string) => `/dates/conversations/${conversationId}`,
    preferences: (planId: string) => `/dates/${planId}/preferences`,
    propose: (planId: string) => `/dates/${planId}/propose`,
    confirm: (planId: string) => `/dates/${planId}/confirm`,
    cancel: (planId: string) => `/dates/${planId}/cancel`,
    complete: (planId: string) => `/dates/${planId}/complete`,
    feedback: (planId: string) => `/dates/${planId}/feedback`,
  },
  feedback: '/dates',
  reports: '/reports',
  blocks: '/blocks',
  subscription: {
    get: '/subscription',
    checkout: '/subscription/checkout',
    plans: '/subscription/plans',
  },
  membership: {
    plans: '/membership/plans',
    me: '/membership/me',
  },
  location: {
    update: '/location',
  },
  user: {
    delete: '/user',
  },
  notifications: {
    list: '/notifications',        // not yet implemented — returns 404, handled gracefully
    preferences: '/notifications/preferences',
  },
  admin: {
    metrics: '/admin/metrics',
    analytics: '/admin/analytics',
    users: '/admin/users',
    verifications: '/admin/verifications',
    reports: '/admin/reports',
    venues: '/admin/venues',
  },
} as const
