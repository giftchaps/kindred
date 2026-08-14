"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import type { AuthSession, User } from "@/types"
import { services } from "@/services"

export const SESSION_COOKIE_NAME = "kindred_session"

export interface SessionCookieValue {
  userId: string
  role: User["role"]
  email: string
  expiresAt: string
}

export function setSessionCookie(session: AuthSession | null) {
  if (typeof document === "undefined") return

  if (!session) {
    document.cookie = `${SESSION_COOKIE_NAME}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/; SameSite=Lax`
    return
  }

  const payload: SessionCookieValue = {
    userId: session.user.id,
    role: session.user.role,
    email: session.user.email,
    expiresAt: session.expiresAt,
  }

  const secure = window.location.protocol === "https:" ? "; Secure" : ""
  document.cookie = `${SESSION_COOKIE_NAME}=${encodeURIComponent(JSON.stringify(payload))}; path=/; SameSite=Lax${secure}`
}

export function readSessionCookie(): SessionCookieValue | null {
  if (typeof document === "undefined") return null

  const raw = document.cookie
    .split("; ")
    .find((entry) => entry.startsWith(`${SESSION_COOKIE_NAME}=`))

  if (!raw) return null

  try {
    const value = decodeURIComponent(raw.slice(`${SESSION_COOKIE_NAME}=`.length))
    return JSON.parse(value) as SessionCookieValue
  } catch {
    return null
  }
}

interface SessionContextValue {
  session: AuthSession | null
  user: User | null
  loading: boolean
  refresh: () => Promise<void>
  signOut: () => Promise<void>
  setSession: (session: AuthSession | null) => void
}

const SessionContext = React.createContext<SessionContextValue | null>(null)

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [session, setSessionState] = React.useState<AuthSession | null>(null)
  const [loading, setLoading] = React.useState(true)
  const router = useRouter()

  const refresh = React.useCallback(async () => {
    try {
      const s = await services.auth.getSession()
      setSessionCookie(s)
      setSessionState(s)
    } catch {
      setSessionCookie(null)
      setSessionState(null)
    } finally {
      setLoading(false)
    }
  }, [])

  React.useEffect(() => {
    void refresh()
  }, [refresh])

  const signOut = React.useCallback(async () => {
    await services.auth.logout()
    setSessionCookie(null)
    setSessionState(null)
    router.push("/")
  }, [router])

  const setSession = React.useCallback((nextSession: AuthSession | null) => {
    setSessionCookie(nextSession)
    setSessionState(nextSession)
  }, [])

  const value = React.useMemo<SessionContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      loading,
      refresh,
      signOut,
      setSession,
    }),
    [session, loading, refresh, signOut, setSession],
  )

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
}

export function useSession() {
  const ctx = React.useContext(SessionContext)
  if (!ctx) throw new Error("useSession must be used within a SessionProvider")
  return ctx
}
