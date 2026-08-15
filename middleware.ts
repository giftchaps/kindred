import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

const PUBLIC_PATHS = ['/', '/apply', '/sign-in', '/forgot-password', '/privacy', '/terms', '/auth/callback']
const SESSION_COOKIE_NAME = 'kindred_session'

function getSessionCookieValue(request: NextRequest) {
  const cookie = request.cookies.get(SESSION_COOKIE_NAME)?.value
  if (!cookie) return null

  try {
    const decoded = decodeURIComponent(cookie)
    const parsed = JSON.parse(decoded)
    if (!parsed || typeof parsed !== 'object') return null
    return parsed as { userId?: string; role?: string; email?: string; expiresAt?: string }
  } catch {
    return null
  }
}

function hasSupabaseSession(request: NextRequest): boolean {
  // Supabase SSR sets sb-<project>-auth-token cookies after exchangeCodeForSession.
  // Accept either our kindred_session cookie or a valid Supabase session cookie.
  for (const [name] of request.cookies) {
    if (name.startsWith('sb-') && name.endsWith('-auth-token')) return true
  }
  return false
}

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl

  const isPublic =
    PUBLIC_PATHS.includes(pathname) ||
    pathname.startsWith('/_next') ||
    pathname.startsWith('/api') ||
    pathname.startsWith('/images') ||
    pathname.includes('.')

  if (isPublic) return NextResponse.next()

  const session = getSessionCookieValue(request)
  const isAdminRoute = pathname.startsWith('/admin')

  const isAuthenticated =
    hasSupabaseSession(request) ||
    (session && session.expiresAt && new Date(session.expiresAt).getTime() > Date.now())

  if (!isAuthenticated) {
    const signIn = new URL('/sign-in', request.url)
    signIn.searchParams.set('next', pathname)
    return isAdminRoute ? NextResponse.redirect(new URL('/sign-in', request.url)) : NextResponse.redirect(signIn)
  }

  if (isAdminRoute && session?.role !== 'admin') {
    return NextResponse.redirect(new URL('/app', request.url))
  }

  return NextResponse.next()
}

export const config = {
  matcher: [
    /*
     * Run on all paths except:
     * - Static files (_next/static, _next/image, favicon, etc.)
     * - API routes handled by Next.js itself
     */
    '/((?!_next/static|_next/image|favicon.ico).*)',
  ],
}
