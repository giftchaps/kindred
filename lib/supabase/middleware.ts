import { NextResponse, type NextRequest } from 'next/server'

/**
 * Middleware for route protection.
 * 
 * Note: Supabase Auth session verification in middleware requires
 * the middleware client from @supabase/ssr, which is async-heavy.
 * 
 * For Phase 1, we rely on:
 * 1. Frontend route guards (SessionProvider, useSession)
 * 2. Backend JWT verification (FastAPI)
 * 3. RLS at database level
 * 
 * Full Supabase middleware integration can be added in Phase 2.
 */

export async function updateSession(request: NextRequest) {
  // For now, allow all requests through
  // Session validation happens on frontend (SessionProvider) and backend (FastAPI JWT verification)
  return NextResponse.next({
    request,
  })
}

