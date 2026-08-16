import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

const PUBLIC_PATHS = ['/', '/apply', '/sign-in', '/forgot-password', '/privacy', '/terms', '/auth/callback']

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const parts = token.split('.')
    if (parts.length !== 3) return null
    const payload = atob(parts[1].replace(/-/g, '+').replace(/_/g, '/'))
    return JSON.parse(payload)
  } catch {
    return null
  }
}

function getSupabaseSession(request: NextRequest): { authenticated: boolean; role: string | null } {
  for (const cookie of request.cookies.getAll()) {
    const { name, value } = cookie
    if (!name.startsWith('sb-') || !name.endsWith('-auth-token')) continue
    if (!value) continue

    let accessToken: string | null = null
    try {
      const parsed = JSON.parse(value)
      if (parsed?.access_token) {
        accessToken = parsed.access_token as string
      } else if (Array.isArray(parsed) && (parsed[0] as Record<string, unknown>)?.access_token) {
        accessToken = (parsed[0] as Record<string, unknown>).access_token as string
      }
    } catch {
      accessToken = value
    }

    if (!accessToken) continue

    const payload = decodeJwtPayload(accessToken)
    if (!payload) continue

    const exp = typeof payload.exp === 'number' ? payload.exp : 0
    if (exp < Math.floor(Date.now() / 1000)) continue

    const appMeta = payload.app_metadata as Record<string, unknown> | undefined
    const role = appMeta?.role
    return {
      authenticated: true,
      role: typeof role === 'string' ? role : null,
    }
  }

  return { authenticated: false, role: null }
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

  const { authenticated, role } = getSupabaseSession(request)
  const isAdminRoute = pathname.startsWith('/admin')

  if (!authenticated) {
    const signIn = new URL('/sign-in', request.url)
    signIn.searchParams.set('next', pathname)
    return NextResponse.redirect(signIn)
  }

  if (isAdminRoute && role !== 'admin') {
    return NextResponse.redirect(new URL('/app', request.url))
  }

  return NextResponse.next()
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico).*)',
  ],
}
