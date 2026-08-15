import { API_BASE_URL } from './config'
import { createClient } from '@/lib/supabase/client'

export class ApiError extends Error {
  status: number
  code?: string
  constructor(message: string, status: number, code?: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

type RequestOptions = Omit<RequestInit, 'body'> & { body?: unknown }

/** Thin fetch wrapper used by the REST service implementations.
 *  The Supabase JWT token is injected here so feature code never touches it.
 *  Ensures all authenticated FastAPI requests carry the user's JWT for RLS enforcement. */
export async function apiFetch<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { body, headers, ...rest } = options

  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...rest,
    headers: {
      'Content-Type': 'application/json',
      ...await getAuthHeader(),
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
    credentials: 'include',
  })

  if (!res.ok) {
    let message = res.statusText
    let code: string | undefined
    try {
      const data = await res.json()
      message = data.message ?? data.detail ?? message
      code = data.code
    } catch {
      /* ignore non-json errors */
    }
    if (res.status === 401) throw new ApiError('Unauthorized', 401, 'unauthorized')
    throw new ApiError(message, res.status, code)
  }

  if (res.status === 204) return undefined as T
  return (await res.json()) as T
}

async function getAuthHeader(): Promise<Record<string, string>> {
  if (typeof window === 'undefined') return {}
  
  try {
    const supabase = createClient()
    const { data, error } = await supabase.auth.getSession()
    
    if (error || !data.session?.access_token) return {}
    
    return { Authorization: `Bearer ${data.session.access_token}` }
  } catch {
    return {}
  }
}

