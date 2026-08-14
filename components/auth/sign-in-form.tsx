"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { services } from "@/services"
import { useSession } from "@/lib/session"
import { toast } from "@/components/ui/toast"

export function SignInForm() {
  const router = useRouter()
  const { setSession } = useSession()
  const [email, setEmail] = React.useState("")
  const [password, setPassword] = React.useState("")
  const [loading, setLoading] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    if (!email || !password) {
      setError("Please enter your email and password.")
      return
    }
    setLoading(true)
    try {
      const session = await services.auth.login({ email, password })
      setSession(session)
      toast({ title: "Welcome back", variant: "success" })
      router.push(session.user.role === "admin" ? "/admin" : "/app")
    } catch {
      setError("We couldn't sign you in. Please check your details.")
    } finally {
      setLoading(false)
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5" noValidate>
      <div className="flex flex-col gap-2">
        <Label htmlFor="email">Email</Label>
        <Input
          id="email"
          type="email"
          autoComplete="email"
          placeholder="you@company.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          aria-invalid={!!error}
        />
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <Label htmlFor="password">Password</Label>
          <Link
            href="/forgot-password"
            className="text-sm text-primary underline-offset-4 hover:underline"
          >
            Forgot password?
          </Link>
        </div>
        <Input
          id="password"
          type="password"
          autoComplete="current-password"
          placeholder="Enter your password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          aria-invalid={!!error}
        />
      </div>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <Button type="submit" className="h-11" disabled={loading}>
        {loading ? <Loader2 className="size-4 animate-spin" /> : null}
        Sign in
      </Button>

      <p className="text-center text-sm text-muted-foreground">
        Not a member yet?{" "}
        <Link href="/apply" className="text-primary underline-offset-4 hover:underline">
          Apply for membership
        </Link>
      </p>

      {process.env.NODE_ENV === "development" ? (
        <p className="rounded-lg bg-muted px-3 py-2 text-center text-xs text-muted-foreground">
          Dev: any email works. Use an email starting with{" "}
          <span className="font-medium text-foreground">admin</span> to enter the admin console.
        </p>
      ) : null}
    </form>
  )
}
