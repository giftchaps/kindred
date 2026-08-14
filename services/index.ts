import { USE_MOCK } from "@/lib/api/config"
import type {
  AuthService,
  ProfileService,
  PreferenceService,
  VerificationService,
  MatchingService,
  MessageService,
  DateService,
  FeedbackService,
  SafetyService,
  BillingService,
  NotificationService,
  AdminService,
} from "./interfaces"
import * as mock from "./mock"
import * as api from "./api"

/**
 * Service registry.
 *
 * The entire app talks to these singletons and never imports a concrete
 * implementation directly. Flip `USE_MOCK` (via NEXT_PUBLIC_USE_MOCK_API) to
 * swap the in-memory mock backend for the real REST backend without touching
 * any feature code.
 */
interface ServiceRegistry {
  auth: AuthService
  profile: ProfileService
  preferences: PreferenceService
  verification: VerificationService
  matching: MatchingService
  messages: MessageService
  dates: DateService
  feedback: FeedbackService
  safety: SafetyService
  billing: BillingService
  notifications: NotificationService
  admin: AdminService
}

const mockRegistry: ServiceRegistry = {
  auth: mock.mockAuthService,
  profile: mock.mockProfileService,
  preferences: mock.mockPreferenceService,
  verification: mock.mockVerificationService,
  matching: mock.mockMatchingService,
  messages: mock.mockMessageService,
  dates: mock.mockDateService,
  feedback: mock.mockFeedbackService,
  safety: mock.mockSafetyService,
  billing: mock.mockBillingService,
  notifications: mock.mockNotificationService,
  admin: mock.mockAdminService,
}

const apiRegistry: ServiceRegistry = {
  auth: api.apiAuthService,
  profile: api.apiProfileService,
  preferences: api.apiPreferenceService,
  verification: api.apiVerificationService,
  matching: api.apiMatchingService,
  messages: api.apiMessageService,
  dates: api.apiDateService,
  feedback: api.apiFeedbackService,
  safety: api.apiSafetyService,
  billing: api.apiBillingService,
  notifications: api.apiNotificationService,
  admin: api.apiAdminService,
}

export const services: ServiceRegistry = USE_MOCK ? mockRegistry : apiRegistry
