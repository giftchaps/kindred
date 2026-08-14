import type {
  AdminMetric,
  AdminReportRow,
  AdminUserRow,
  AdminVerificationRow,
  AppNotification,
  Conversation,
  DatePlan,
  Match,
  MatchCandidate,
  Message,
  NotificationPreferences,
  Plan,
  Preferences,
  Profile,
  User,
  Venue,
  VenueRecommendation,
  VerificationItem,
} from '@/types'

export const mockUser: User = {
  id: 'u_self',
  email: 'you@example.com',
  phone: '+27 82 000 0000',
  emailVerified: true,
  phoneVerified: true,
  onboardingComplete: true,
  accountStatus: 'active',
  role: 'member',
  createdAt: '2025-11-02T09:00:00Z',
}

export const mockProfile: Profile = {
  id: 'p_self',
  userId: 'u_self',
  firstName: 'Anesu',
  dateOfBirth: '1992-06-14',
  age: 33,
  gender: 'man',
  nationality: 'Zimbabwean',
  languages: ['English', 'Shona'],
  heightCm: 182,
  location: { country: 'South Africa', city: 'Johannesburg', suburb: 'Sandton' },
  about:
    'Product lead who moved to Joburg six years ago. I care about building things that last — in work and in life. Weekends are for trail runs, good food and calling home.',
  photos: ['/images/member-farai.png'],
  professional: {
    profession: 'Product Manager',
    industry: 'Technology',
    education: "Master's Degree",
    qualification: 'MBA',
    careerLevel: 'Senior',
    employer: 'A fintech company',
    employerPublic: false,
    linkedinUrl: 'https://linkedin.com/in/example',
    yearsExperience: 9,
  },
  relationshipIntention: 'serious',
  family: { wantsChildren: 'yes', hasChildren: false, openToPartnerWithChildren: true },
  lifestyle: {
    drinking: 'socially',
    smoking: 'never',
    exercise: 'often',
    travel: 'love it',
    diet: 'no restrictions',
    social: 'balanced',
  },
  values: ['Family', 'Faith', 'Career', 'Personal development', 'Adventure'],
  interests: ['Trail running', 'Cooking', 'Travel', 'Live music', 'Reading'],
  personality: {
    energy: 'Ambivert',
    communication: 'Direct and warm',
    planning: 'Planner',
    conflict: 'Talk it through',
  },
  verification: { email: 'verified', phone: 'verified', identity: 'verified', profession: 'pending' },
  completeness: 92,
}

export const mockPreferences: Preferences = {
  id: 'pref_self',
  userId: 'u_self',
  ageRange: [28, 36],
  genderPreference: ['woman'],
  relationshipIntention: ['serious', 'marriage'],
  maxDistanceKm: 40,
  geographicMode: 'local',
  nationality: { value: ['Zimbabwean', 'Southern African'], strength: 'preferred' },
  religion: { value: ['Christian'], strength: 'preferred' },
  education: { value: ["Bachelor's Degree", "Master's Degree"], strength: 'preferred' },
  familyPlans: { value: ['Wants children'], strength: 'required' },
  smoking: { value: 'Non-smoker', strength: 'required' },
  drinking: { value: 'Any', strength: 'preferred' },
  values: { value: ['Family', 'Faith', 'Ambition'], strength: 'preferred' },
}

export const mockVerification: VerificationItem[] = [
  { layer: 'email', status: 'verified', updatedAt: '2025-11-02T09:10:00Z' },
  { layer: 'phone', status: 'verified', updatedAt: '2025-11-02T09:14:00Z' },
  { layer: 'identity', status: 'verified', updatedAt: '2025-11-03T12:00:00Z' },
  {
    layer: 'profession',
    status: 'pending',
    method: 'linkedin',
    updatedAt: '2025-11-04T08:00:00Z',
    note: 'Our team is reviewing your professional details. This usually takes 1–2 days.',
  },
]

/* ------------------------------------------------------------------ */
/* Candidates & matches                                               */
/* ------------------------------------------------------------------ */

const candidates: Record<string, MatchCandidate> = {
  tariro: {
    id: 'c_tariro',
    firstName: 'Tariro',
    age: 31,
    professionDisplay: 'Medical Doctor',
    generalLocation: 'Sandton, Johannesburg',
    photos: ['/images/member-tariro.png'],
    relationshipIntention: 'marriage',
    interests: ['Travel', 'Cooking', 'Hiking', 'Reading', 'Wine tasting'],
    values: ['Family', 'Faith', 'Career', 'Community'],
    lifestyleSummary: 'Non-smoker · Drinks socially · Active · Loves to travel',
    about:
      'A doctor who believes in showing up fully — for patients, family and the people I love. Happiest cooking for a full table or planning the next trip.',
    verification: {
      email: 'verified',
      phone: 'verified',
      identity: 'verified',
      profession: 'verified',
    },
  },
  rutendo: {
    id: 'c_rutendo',
    firstName: 'Rutendo',
    age: 29,
    professionDisplay: 'Corporate Lawyer',
    generalLocation: 'Rosebank, Johannesburg',
    photos: ['/images/member-rutendo.png'],
    relationshipIntention: 'serious',
    interests: ['Art', 'Yoga', 'Travel', 'Live music', 'Coffee'],
    values: ['Ambition', 'Family', 'Personal development', 'Adventure'],
    lifestyleSummary: 'Non-smoker · Drinks socially · Yoga most mornings',
    about:
      'Lawyer by training, curious by nature. I love galleries, quiet mornings and a partner who has their own thing going on.',
    verification: {
      email: 'verified',
      phone: 'verified',
      identity: 'verified',
      profession: 'pending',
    },
  },
  chiedza: {
    id: 'c_chiedza',
    firstName: 'Chiedza',
    age: 32,
    professionDisplay: 'Pharmacist',
    generalLocation: 'Morningside, Durban',
    photos: ['/images/member-chiedza.png'],
    relationshipIntention: 'marriage',
    interests: ['Cooking', 'Beach walks', 'Faith', 'Reading', 'Gardening'],
    values: ['Faith', 'Family', 'Community', 'Financial responsibility'],
    lifestyleSummary: 'Non-smoker · Rarely drinks · Homebody who loves the coast',
    about:
      'Warm, faith-centred and family-first. I make a mean Sunday lunch and I am looking for something real and lasting.',
    verification: {
      email: 'verified',
      phone: 'verified',
      identity: 'verified',
      profession: 'verified',
    },
  },
}

export const mockCurrentMatch: Match = {
  id: 'm_current',
  candidate: candidates.tariro,
  status: 'new',
  myDecision: null,
  introducedAt: '2026-08-13T07:00:00Z',
  compatibility: {
    overall: 87,
    headline: 'Strong alignment',
    strengths: [
      'Family values',
      'Long-term relationship goals',
      'Career ambition',
      'Travel',
      'Communication style',
    ],
    differences: ['You have slightly different preferences around nightlife.'],
    factors: [
      { label: 'Values', weight: 25, aligned: true },
      { label: 'Relationship goals', weight: 20, aligned: true },
      { label: 'Lifestyle', weight: 15, aligned: true },
      { label: 'Family intentions', weight: 15, aligned: true },
      { label: 'Personality', weight: 10, aligned: true },
      { label: 'Location', weight: 10, aligned: true },
      { label: 'Interests', weight: 5, aligned: false },
    ],
  },
}

export const mockMatches: Match[] = [
  mockCurrentMatch,
  {
    id: 'm_rutendo',
    candidate: candidates.rutendo,
    status: 'awaiting_them',
    myDecision: 'interested',
    introducedAt: '2026-08-09T07:00:00Z',
    decidedAt: '2026-08-09T18:20:00Z',
    compatibility: {
      overall: 81,
      headline: 'Good alignment',
      strengths: ['Ambition', 'Travel', 'Personal growth', 'Communication style'],
      differences: ['Different views on how much time to spend socialising.'],
      factors: [
        { label: 'Values', weight: 25, aligned: true },
        { label: 'Relationship goals', weight: 20, aligned: true },
        { label: 'Lifestyle', weight: 15, aligned: false },
        { label: 'Family intentions', weight: 15, aligned: true },
        { label: 'Personality', weight: 10, aligned: true },
        { label: 'Location', weight: 10, aligned: true },
        { label: 'Interests', weight: 5, aligned: true },
      ],
    },
  },
  {
    id: 'm_chiedza',
    candidate: candidates.chiedza,
    status: 'mutual',
    myDecision: 'interested',
    introducedAt: '2026-07-28T07:00:00Z',
    decidedAt: '2026-07-28T20:00:00Z',
    conversationId: 'conv_chiedza',
    compatibility: {
      overall: 90,
      headline: 'Exceptional alignment',
      strengths: ['Faith', 'Family goals', 'Financial responsibility', 'Home life', 'Warmth'],
      differences: ['She lives in Durban — worth an honest conversation about distance.'],
      factors: [
        { label: 'Values', weight: 25, aligned: true },
        { label: 'Relationship goals', weight: 20, aligned: true },
        { label: 'Lifestyle', weight: 15, aligned: true },
        { label: 'Family intentions', weight: 15, aligned: true },
        { label: 'Personality', weight: 10, aligned: true },
        { label: 'Location', weight: 10, aligned: false },
        { label: 'Interests', weight: 5, aligned: true },
      ],
    },
  },
]

/* ------------------------------------------------------------------ */
/* Conversations & messages                                           */
/* ------------------------------------------------------------------ */

export const mockConversations: Conversation[] = [
  {
    id: 'conv_chiedza',
    matchId: 'm_chiedza',
    participant: {
      id: 'c_chiedza',
      firstName: 'Chiedza',
      photos: ['/images/member-chiedza.png'],
      professionDisplay: 'Pharmacist',
    },
    lastMessagePreview: "That sounds lovely — I'm free Saturday evening.",
    lastMessageAt: '2026-08-13T19:42:00Z',
    unreadCount: 1,
  },
]

export const mockMessages: Record<string, Message[]> = {
  conv_chiedza: [
    {
      id: 'msg1',
      conversationId: 'conv_chiedza',
      senderId: 'c_chiedza',
      body: 'Hi Anesu! Lovely to match with you. Your travel photos caught my eye.',
      sentAt: '2026-08-12T18:02:00Z',
      read: true,
    },
    {
      id: 'msg2',
      conversationId: 'conv_chiedza',
      senderId: 'u_self',
      body: "Thank you Chiedza — likewise! I saw you love the coast. What's your favourite spot in Durban?",
      sentAt: '2026-08-12T18:20:00Z',
      read: true,
    },
    {
      id: 'msg3',
      conversationId: 'conv_chiedza',
      senderId: 'c_chiedza',
      body: 'Umhlanga at sunrise, always. Maybe we plan something soon?',
      sentAt: '2026-08-13T08:10:00Z',
      read: true,
    },
    {
      id: 'msg4',
      conversationId: 'conv_chiedza',
      senderId: 'c_chiedza',
      body: "That sounds lovely — I'm free Saturday evening.",
      sentAt: '2026-08-13T19:42:00Z',
      read: false,
    },
  ],
}

export const conversationPrompts = [
  "You both enjoy travelling. What's one place you'd return to tomorrow?",
  'You both said family is important. What family tradition means the most to you?',
  'You both love good food. What is the one meal you cook to impress?',
]

/* ------------------------------------------------------------------ */
/* Venues & date plans                                                */
/* ------------------------------------------------------------------ */

export const mockVenues: Venue[] = [
  {
    id: 'v_marble',
    name: 'Marble Restaurant',
    category: 'Fine dining',
    suburb: 'Rosebank',
    priceLevel: 4,
    atmosphere: ['upscale', 'quiet', 'romantic'],
    rating: 4.7,
    imageUrl: '/images/venue-restaurant.png',
    reservationUrl: '#',
    sponsored: true,
  },
  {
    id: 'v_minigolf',
    name: 'The Fairway Social',
    category: 'Activity + dining',
    suburb: 'Bryanston',
    priceLevel: 2,
    atmosphere: ['relaxed', 'lively', 'casual'],
    rating: 4.4,
    imageUrl: '/images/venue-activity.png',
    reservationUrl: '#',
  },
  {
    id: 'v_cafe',
    name: 'Bean & Stone',
    category: 'Café',
    suburb: 'Parkhurst',
    priceLevel: 1,
    atmosphere: ['relaxed', 'quiet', 'casual'],
    rating: 4.6,
    imageUrl: '/images/venue-cafe.png',
    reservationUrl: '#',
  },
]

export const mockRecommendations: VenueRecommendation[] = [
  {
    id: 'rec_marble',
    venue: mockVenues[0],
    estimatedSpend: 'R700–R1,000 for two',
    avgTravelKm: 6,
    activity: 'dinner',
    reasons: [
      'You both selected dinner',
      'Fits both your budgets',
      'Convenient midpoint between you',
      'Quiet enough for real conversation',
    ],
  },
  {
    id: 'rec_minigolf',
    venue: mockVenues[1],
    estimatedSpend: 'R350–R550 for two',
    avgTravelKm: 8,
    activity: 'games',
    reasons: [
      'You both selected an interactive activity',
      'Relaxed, low-pressure first meeting',
      'Food available so it can flow into dinner',
    ],
  },
  {
    id: 'rec_cafe',
    venue: mockVenues[2],
    estimatedSpend: 'R150–R300 for two',
    avgTravelKm: 5,
    activity: 'coffee',
    reasons: ['A gentle, easy first meeting', 'Central and quiet', 'Fits a busy weekday'],
  },
]

export const mockDatePlan: DatePlan = {
  id: 'dp_chiedza',
  matchId: 'm_chiedza',
  conversationId: 'conv_chiedza',
  status: 'collecting',
  partnerSubmitted: true,
}

/* ------------------------------------------------------------------ */
/* Billing                                                            */
/* ------------------------------------------------------------------ */

export const mockPlans: Plan[] = [
  {
    id: 'standard',
    name: 'Standard',
    priceLabel: 'R1,500',
    interval: 'per year',
    tagline: 'Everything you need to be introduced with intention.',
    features: [
      'Verified member community',
      'Curated introductions',
      'Private messaging on mutual matches',
      'Guided date planning',
      'Safety tools & support',
    ],
  },
  {
    id: 'premium',
    name: 'Premium Matchmaking',
    priceLabel: 'R4,800',
    interval: 'per year',
    tagline: 'A dedicated human matchmaker and priority introductions.',
    highlighted: true,
    badge: 'Most personal',
    features: [
      'Everything in Standard',
      'More frequent introductions',
      'Dedicated human matchmaker',
      'Advanced compatibility reports',
      'Priority verification review',
    ],
  },
  {
    id: 'events',
    name: 'Events Access',
    priceLabel: 'From R450',
    interval: 'per event',
    tagline: 'Private singles dinners and professional mixers.',
    features: [
      'Invitations to curated events',
      'Verified guests only',
      'Small, considered gatherings',
      'Optional add-on to any plan',
    ],
  },
]

/* ------------------------------------------------------------------ */
/* Notifications                                                      */
/* ------------------------------------------------------------------ */

export const mockNotificationPreferences: NotificationPreferences = {
  new_introduction: { push: true, email: true, sms: false },
  mutual_match: { push: true, email: true, sms: true },
  message: { push: true, email: false, sms: false },
  date_planning: { push: true, email: true, sms: false },
  date_reminder: { push: true, email: true, sms: true },
  feedback_request: { push: true, email: true, sms: false },
}

export const mockNotifications: AppNotification[] = [
  {
    id: 'n1',
    event: 'new_introduction',
    title: 'A new introduction is ready',
    body: 'We think you and Tariro may be compatible.',
    createdAt: '2026-08-13T07:00:00Z',
    read: false,
  },
  {
    id: 'n2',
    event: 'message',
    title: 'New message from Chiedza',
    body: "That sounds lovely — I'm free Saturday evening.",
    createdAt: '2026-08-13T19:42:00Z',
    read: false,
  },
]

/* ------------------------------------------------------------------ */
/* Admin                                                              */
/* ------------------------------------------------------------------ */

export const mockAdminMetrics: AdminMetric[] = [
  { key: 'registrations', label: 'Registrations', value: 2841, deltaPct: 12 },
  { key: 'verified', label: 'Verified members', value: 1976, deltaPct: 9 },
  { key: 'active', label: 'Active this week', value: 1204, deltaPct: 4 },
  { key: 'introductions', label: 'Introductions sent', value: 5620, deltaPct: 18 },
  { key: 'acceptance', label: 'Acceptance rate', value: 41, deltaPct: 3 },
  { key: 'mutual', label: 'Mutual matches', value: term(0.16, 5620), deltaPct: 6 },
  { key: 'conversations', label: 'Conversations started', value: 742, deltaPct: 7 },
  { key: 'dates', label: 'Dates planned', value: 318, deltaPct: 15 },
  { key: 'completed', label: 'Dates completed', value: 214, deltaPct: 11 },
  { key: 'second_date', label: 'Second-date interest', value: 63, deltaPct: 2 },
  { key: 'relationships', label: 'Reported relationships', value: 47, deltaPct: 8 },
]

function term(rate: number, base: number) {
  return Math.round(rate * base)
}

export const mockAdminUsers: AdminUserRow[] = [
  {
    id: 'u1',
    firstName: 'Tariro',
    email: 'tariro@example.com',
    city: 'Johannesburg',
    profession: 'Medical Doctor',
    status: 'active',
    verified: true,
    joinedAt: '2026-01-14',
  },
  {
    id: 'u2',
    firstName: 'Farai',
    email: 'farai@example.com',
    city: 'Pretoria',
    profession: 'Structural Engineer',
    status: 'active',
    verified: true,
    joinedAt: '2026-02-02',
  },
  {
    id: 'u3',
    firstName: 'Rutendo',
    email: 'rutendo@example.com',
    city: 'Johannesburg',
    profession: 'Corporate Lawyer',
    status: 'paused',
    verified: false,
    joinedAt: '2026-03-19',
  },
  {
    id: 'u4',
    firstName: 'Tinashe',
    email: 'tinashe@example.com',
    city: 'Cape Town',
    profession: 'Cybersecurity Lead',
    status: 'active',
    verified: true,
    joinedAt: '2026-04-08',
  },
  {
    id: 'u5',
    firstName: 'Chiedza',
    email: 'chiedza@example.com',
    city: 'Durban',
    profession: 'Pharmacist',
    status: 'dating_someone',
    verified: true,
    joinedAt: '2026-05-21',
  },
  {
    id: 'u6',
    firstName: 'Kuda',
    email: 'kuda@example.com',
    city: 'Johannesburg',
    profession: 'Chartered Accountant',
    status: 'suspended',
    verified: false,
    joinedAt: '2026-06-30',
  },
]

export const mockAdminVerifications: AdminVerificationRow[] = [
  {
    id: 'av1',
    firstName: 'Rutendo',
    layer: 'profession',
    method: 'linkedin',
    submittedAt: '2026-08-12',
    status: 'pending',
  },
  {
    id: 'av2',
    firstName: 'Tinashe',
    layer: 'identity',
    submittedAt: '2026-08-12',
    status: 'pending',
  },
  {
    id: 'av3',
    firstName: 'Kuda',
    layer: 'profession',
    method: 'qualification_document',
    submittedAt: '2026-08-11',
    status: 'needs_info',
  },
  {
    id: 'av4',
    firstName: 'Anesu',
    layer: 'profession',
    method: 'manual_review',
    submittedAt: '2026-08-13',
    status: 'pending',
  },
]

export const mockAdminReports: AdminReportRow[] = [
  {
    id: 'r1',
    reporter: 'Member #1204',
    target: 'Member #0932',
    reason: 'fake_identity',
    status: 'open',
    createdAt: '2026-08-13',
  },
  {
    id: 'r2',
    reporter: 'Member #0781',
    target: 'Member #1533',
    reason: 'harassment',
    status: 'reviewing',
    createdAt: '2026-08-11',
  },
  {
    id: 'r3',
    reporter: 'Member #0442',
    target: 'Member #0219',
    reason: 'scam',
    status: 'resolved',
    createdAt: '2026-08-08',
  },
]
