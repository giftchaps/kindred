import type {
  AdminAnalyticsData,
  AppNotification,
  AuthSession,
  CheckoutSession,
  Conversation,
  DatePlan,
  DatePreference,
  Feedback,
  LoginInput,
  Match,
  MatchDecisionInput,
  Message,
  NotificationPreferences,
  Plan,
  Preferences,
  Profile,
  RegisterInput,
  Report,
  Subscription,
  User,
  Venue,
  VenueRecommendation,
  VerificationItem,
  VerificationLayer,
  VerificationSummary,
  AdminMetric,
  AdminReportRow,
  AdminUserRow,
  AdminVerificationRow,
  ProfessionalVerificationMethod,
} from '@/types'

export interface AuthService {
  register(input: RegisterInput): Promise<AuthSession>
  login(input: LoginInput): Promise<AuthSession>
  logout(): Promise<void>
  getSession(): Promise<AuthSession | null>
  forgotPassword(email: string): Promise<void>
  requestOtp(channel: 'email' | 'phone'): Promise<void>
  verifyOtp(channel: 'email' | 'phone', code: string): Promise<User>
}

export interface ProfileService {
  get(): Promise<Profile>
  update(patch: Partial<Profile>): Promise<Profile>
  uploadPhoto(file: File): Promise<{ url: string }>
}

export interface PreferenceService {
  get(): Promise<Preferences>
  update(patch: Partial<Preferences>): Promise<Preferences>
}

export interface VerificationService {
  get(): Promise<VerificationItem[]>
  summary(): Promise<VerificationSummary>
  start(layer: VerificationLayer, method?: ProfessionalVerificationMethod): Promise<VerificationItem>
}

export interface MatchingService {
  getCurrent(): Promise<Match | null>
  list(): Promise<Match[]>
  get(id: string): Promise<Match>
  decide(id: string, input: MatchDecisionInput): Promise<Match>
  history(): Promise<Match[]>
}

export interface MessageService {
  listConversations(): Promise<Conversation[]>
  getMessages(conversationId: string): Promise<Message[]>
  send(conversationId: string, body: string, imageUrl?: string): Promise<Message>
}

export interface DateService {
  create(matchId: string): Promise<DatePlan>
  get(id: string): Promise<DatePlan>
  submitPreference(id: string, pref: DatePreference): Promise<DatePlan>
  getRecommendations(id: string): Promise<VenueRecommendation[]>
  selectVenue(id: string, venueId: string, scheduledFor: string): Promise<DatePlan>
  updateStatus(id: string, status: DatePlan['status']): Promise<DatePlan>
}

export interface FeedbackService {
  submit(feedback: Feedback): Promise<void>
}

export interface SafetyService {
  report(report: Report): Promise<void>
  block(targetUserId: string): Promise<void>
  unblock(targetUserId: string): Promise<void>
  listBlocked(): Promise<{ id: string; firstName: string }[]>
}

export interface BillingService {
  getPlans(): Promise<Plan[]>
  getSubscription(): Promise<Subscription>
  createCheckoutSession(planId: string): Promise<CheckoutSession>
}

export interface NotificationService {
  list(): Promise<AppNotification[]>
  getPreferences(): Promise<NotificationPreferences>
  updatePreferences(prefs: NotificationPreferences): Promise<NotificationPreferences>
  markRead(id: string): Promise<void>
}

export interface AdminService {
  metrics(): Promise<AdminMetric[]>
  analytics(): Promise<AdminAnalyticsData>
  users(): Promise<AdminUserRow[]>
  verifications(): Promise<AdminVerificationRow[]>
  approveVerification(id: string): Promise<void>
  rejectVerification(id: string): Promise<void>
  reports(): Promise<AdminReportRow[]>
  resolveReport(id: string): Promise<void>
  venues(): Promise<Venue[]>
}
