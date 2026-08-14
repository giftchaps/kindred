"use client"

import useSWR from "swr"
import { services } from "@/services"

/**
 * Thin SWR hooks over the service registry. Feature components use these so
 * data fetching, caching and revalidation stay consistent and backend-agnostic.
 */

export function useProfile() {
  return useSWR("profile", () => services.profile.get())
}

export function usePreferences() {
  return useSWR("preferences", () => services.preferences.get())
}

export function useVerification() {
  return useSWR("verification", () => services.verification.get())
}

export function useVerificationSummary() {
  return useSWR("verification-summary", () => services.verification.summary())
}

export function useCurrentMatch() {
  return useSWR("match-current", () => services.matching.getCurrent())
}

export function useMatches() {
  return useSWR("matches", () => services.matching.list())
}

export function useMatch(id: string | null) {
  return useSWR(id ? ["match", id] : null, () => services.matching.get(id as string))
}

export function useMatchHistory() {
  return useSWR("match-history", () => services.matching.history())
}

export function useConversations() {
  return useSWR("conversations", () => services.messages.listConversations())
}

export function useMessages(conversationId: string | null) {
  return useSWR(conversationId ? ["messages", conversationId] : null, () =>
    services.messages.getMessages(conversationId as string),
  )
}

export function useDatePlan(id: string | null) {
  return useSWR(id ? ["date", id] : null, () => services.dates.get(id as string))
}

export function usePlans() {
  return useSWR("plans", () => services.billing.getPlans())
}

export function useSubscription() {
  return useSWR("subscription", () => services.billing.getSubscription())
}

export function useNotifications() {
  return useSWR("notifications", () => services.notifications.list())
}

export function useNotificationPreferences() {
  return useSWR("notification-preferences", () => services.notifications.getPreferences())
}

export function useBlockedList() {
  return useSWR("blocked", () => services.safety.listBlocked())
}

// Admin
export function useAdminMetrics() {
  return useSWR("admin-metrics", () => services.admin.metrics())
}

export function useAdminAnalytics() {
  return useSWR("admin-analytics", () => services.admin.analytics())
}

export function useAdminUsers() {
  return useSWR("admin-users", () => services.admin.users())
}

export function useAdminVerifications() {
  return useSWR("admin-verifications", () => services.admin.verifications())
}

export function useAdminReports() {
  return useSWR("admin-reports", () => services.admin.reports())
}
