import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { createServerSupabaseClient } from '@/lib/supabase/server'

// Supabase redirects here after email confirmation (PKCE flow sends ?code=...).
// exchangeCodeForSession sets the sb-* auth cookies via the SSR client,
// then we redirect to /onboarding which the middleware will allow through
// because hasSupabaseSession() detects the sb-* cookie.
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get('code')
  const next = searchParams.get('next') ?? '/onboarding'

  if (code) {
    const supabase = await createServerSupabaseClient()
    const { error } = await supabase.auth.exchangeCodeForSession(code)
    if (!error) {
      return NextResponse.redirect(new URL(next, origin))
    }
  }

  return NextResponse.redirect(new URL('/sign-in?error=confirmation_failed', origin))
}
