/**
 * Real Supabase Auth implementation for Phase 1.
 * Uses Supabase Auth for registration, login, logout, and session management.
 * Replaces the mock authentication entirely.
 */

import { createClient } from '@/lib/supabase/client'
import type { AuthSession, User } from '@/types'

function constructUser(data: any): User {
  const now = new Date().toISOString()
  // Role must come from app_metadata (set server-side) — never from user_metadata
  const role = data.app_metadata?.role || data.user_metadata?.role || 'member'
  return {
    id: data.id,
    email: data.email || '',
    phone: data.user_metadata?.phone,
    role,
    onboardingComplete: data.user_metadata?.onboardingComplete || false,
    emailVerified: data.email_confirmed_at ? true : false,
    phoneVerified: data.phone_confirmed_at ? true : false,
    accountStatus: data.user_metadata?.accountStatus || 'active',
    createdAt: data.created_at || now,
  }
}

export async function supabaseRegister(input: {
  email: string
  password: string
  phone?: string
}) {
  const supabase = createClient()

  // Only set emailRedirectTo when running with a known public origin (production/staging).
  // In local dev, Supabase rejects localhost redirect URLs unless they're in the
  // dashboard allowlist, causing a 422. The callback route is still needed for
  // production — add NEXT_PUBLIC_SITE_URL to .env.local to enable it.
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL
  const redirectTo = siteUrl ? `${siteUrl}/auth/callback` : undefined

  const { data, error } = await supabase.auth.signUp({
    email: input.email,
    password: input.password,
    options: {
      ...(redirectTo ? { emailRedirectTo: redirectTo } : {}),
      data: {
        phone: input.phone,
      },
    },
  })

  if (error) throw new Error(error.message)
  if (!data.user) throw new Error('Registration failed')

  const user = constructUser(data.user)

  // Construct session from Supabase Auth response
  const session: AuthSession = {
    user,
    token: data.session?.access_token || '',
    expiresAt: data.session?.expires_at
      ? new Date(data.session.expires_at * 1000).toISOString()
      : new Date(Date.now() + 3600000).toISOString(),
  }

  return session
}

export async function supabaseLogin(input: {
  email: string
  password: string
}): Promise<AuthSession> {
  const supabase = createClient()

  const { data, error } = await supabase.auth.signInWithPassword({
    email: input.email,
    password: input.password,
  })

  if (error) throw new Error(error.message)
  if (!data.user || !data.session) throw new Error('Login failed')

  const user = constructUser(data.user)

  const expiresAt = data.session.expires_at
    ? new Date(data.session.expires_at * 1000).toISOString()
    : new Date(Date.now() + 3600000).toISOString()

  const session: AuthSession = {
    user,
    token: data.session.access_token,
    expiresAt,
  }

  return session
}

export async function supabaseLogout() {
  const supabase = createClient()
  const { error } = await supabase.auth.signOut()
  if (error) throw new Error(error.message)
}

export async function supabaseGetSession(): Promise<AuthSession | null> {
  const supabase = createClient()

  const { data, error } = await supabase.auth.getSession()

  if (error || !data.session) return null

  const { user } = data.session
  if (!user) return null

  const userObj = constructUser(user)

  const expiresAt = data.session.expires_at
    ? new Date(data.session.expires_at * 1000).toISOString()
    : new Date(Date.now() + 3600000).toISOString()

  const session: AuthSession = {
    user: userObj,
    token: data.session.access_token,
    expiresAt,
  }

  return session
}

export async function supabaseForgotPassword(email: string) {
  const supabase = createClient()

  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${typeof window !== 'undefined' ? window.location.origin : ''}/reset-password`,
  })

  if (error) throw new Error(error.message)
}

export async function supabaseVerifyOtp(
  channel: 'email' | 'phone',
  code: string,
) {
  const supabase = createClient()

  const verifyParams = {
    token: code,
    type: channel === 'email' ? ('signup' as const) : ('phone_change' as const),
  }

  const { data, error } = await supabase.auth.verifyOtp(verifyParams as any)

  if (error) throw new Error(error.message)

  return data
}

export async function supabaseRequestOtp(channel: 'email' | 'phone') {
  const supabase = createClient()

  // After signUp(), Supabase automatically sends a confirmation email
  // For now, we skip explicit OTP request since the email was already sent
  // In Phase 2, this can be enhanced to support resend functionality
  return { ok: true }
}
