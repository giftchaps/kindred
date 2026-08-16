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
  },
  matches: {
    list: '/matches',
    get: (id: string) => `/matches/${id}`,
    decision: (id: string) => `/matches/${id}/decision`,
    history: '/matches/history',
  },
  conversations: {
    list: '/conversations',
    messages: (id: string) => `/conversations/${id}/messages`,
  },
  dates: {
    create: '/date-plans',
    get: (id: string) => `/date-plans/${id}`,
    update: (id: string) => `/date-plans/${id}`,
    preferences: (id: string) => `/date-plans/${id}/preferences`,
    recommendations: (id: string) => `/date-plans/${id}/recommendations`,
  },
  feedback: '/feedback',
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
  user: {
    delete: '/user',
  },
  notifications: {
    list: '/notifications',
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
