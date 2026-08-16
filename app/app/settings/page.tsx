"use client"

import * as React from "react"
import useSWR from "swr"
import { Bell, ShieldAlert, UserCog, PauseCircle } from "lucide-react"
import { services } from "@/services"
import { useSession } from "@/lib/session"
import { toast } from "@/components/ui/toast"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { Tabs } from "@/components/ui/tabs"
import { Separator } from "@/components/ui/separator"
import { Label } from "@/components/ui/label"
import { Input } from "@/components/ui/input"
import type { NotificationPreferences, NotificationEvent, NotificationChannel } from "@/types"

const EVENT_LABELS: Record<NotificationEvent, string> = {
  new_introduction: "New introduction",
  mutual_match: "Mutual connection",
  message: "New message",
  date_planning: "Date planning updates",
  date_reminder: "Date reminders",
  feedback_request: "Feedback requests",
}

const CHANNELS: NotificationChannel[] = ["push", "email", "sms"]

export default function SettingsPage() {
  const { user, signOut } = useSession()
  const [tab, setTab] = React.useState("account")

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Tabs
        value={tab}
        onValueChange={setTab}
        tabs={[
          { value: "account", label: "Account" },
          { value: "notifications", label: "Notifications" },
          { value: "safety", label: "Privacy & Safety" },
        ]}
      />

      {tab === "account" && <AccountSection email={user?.email ?? ""} onSignOut={signOut} />}
      {tab === "notifications" && <NotificationsSection />}
      {tab === "safety" && <SafetySection />}
    </div>
  )
}

function AccountSection({ email, onSignOut }: { email: string; onSignOut: () => void }) {
  const [deleting, setDeleting] = React.useState(false)
  const [confirmDelete, setConfirmDelete] = React.useState(false)

  async function handleDeleteAccount() {
    if (!confirmDelete) {
      setConfirmDelete(true)
      return
    }
    setDeleting(true)
    try {
      const { apiFetch } = await import("@/lib/api/http")
      const { endpoints } = await import("@/lib/api/config")
      await apiFetch(endpoints.user.delete, { method: "DELETE" })
      toast({ title: "Account deleted", description: "Your account has been permanently removed.", variant: "info" })
      onSignOut()
    } catch {
      toast({ title: "Deletion failed", description: "Please contact support if this continues.", variant: "error" })
      setDeleting(false)
      setConfirmDelete(false)
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <UserCog className="size-4.5 text-muted-foreground" />
            Account details
          </CardTitle>
          <CardDescription>Manage the email and password on your account.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="email">Email</Label>
            <Input id="email" defaultValue={email} type="email" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="pw">New password</Label>
              <Input id="pw" type="password" placeholder="••••••••" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pw2">Confirm password</Label>
              <Input id="pw2" type="password" placeholder="••••••••" />
            </div>
          </div>
          <Button onClick={() => toast({ title: "Saved", description: "Your account details were updated.", variant: "success" })}>
            Save changes
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <PauseCircle className="size-4.5 text-muted-foreground" />
            Membership status
          </CardTitle>
          <CardDescription>
            Taking a break? Pause introductions without losing your profile or connections.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-3">
          <Button
            variant="outline"
            className="bg-transparent"
            onClick={() => toast({ title: "Membership paused", description: "You won't receive new introductions until you resume.", variant: "info" })}
          >
            Pause introductions
          </Button>
          <Button variant="ghost" onClick={onSignOut}>
            Sign out
          </Button>
        </CardContent>
      </Card>

      <Card className="border-destructive/40">
        <CardHeader>
          <CardTitle className="text-destructive">Deactivate account</CardTitle>
          <CardDescription>
            Permanently remove your profile, matches, and messages. This cannot be undone.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {confirmDelete && !deleting && (
            <p className="text-sm text-destructive">
              This will permanently delete all your data. Click again to confirm.
            </p>
          )}
          <div className="flex flex-wrap gap-3">
            <Button
              variant="outline"
              className="border-destructive/50 bg-transparent text-destructive hover:bg-destructive/5"
              onClick={handleDeleteAccount}
              disabled={deleting}
            >
              {deleting ? "Deleting…" : confirmDelete ? "Confirm permanent deletion" : "Deactivate my account"}
            </Button>
            {confirmDelete && !deleting && (
              <Button variant="ghost" onClick={() => setConfirmDelete(false)}>
                Cancel
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

function NotificationsSection() {
  const { data, mutate } = useSWR("notif-prefs", () => services.notifications.getPreferences())
  const [saving, setSaving] = React.useState(false)

  async function toggle(event: NotificationEvent, channel: NotificationChannel, next: boolean) {
    if (!data) return
    const updated: NotificationPreferences = {
      ...data,
      [event]: { ...data[event], [channel]: next },
    }
    await mutate(updated, false)
  }

  async function save() {
    if (!data) return
    setSaving(true)
    try {
      await services.notifications.updatePreferences(data)
      toast({ title: "Preferences saved", variant: "success" })
    } finally {
      setSaving(false)
    }
  }

  if (!data) return <div className="h-72 animate-pulse rounded-2xl border border-border bg-card" />

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Bell className="size-4.5 text-muted-foreground" />
          How we reach you
        </CardTitle>
        <CardDescription>Choose the channels for each type of update. We never notify others of your activity.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-1">
        <div className="hidden grid-cols-[1fr_repeat(3,4rem)] items-center gap-2 pb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground sm:grid">
          <span />
          {CHANNELS.map((c) => (
            <span key={c} className="text-center capitalize">
              {c}
            </span>
          ))}
        </div>
        {(Object.keys(EVENT_LABELS) as NotificationEvent[]).map((event, i) => (
          <div key={event}>
            {i > 0 && <Separator />}
            <div className="grid grid-cols-2 items-center gap-2 py-3 sm:grid-cols-[1fr_repeat(3,4rem)]">
              <span className="text-sm font-medium text-foreground">{EVENT_LABELS[event]}</span>
              <div className="col-span-1 flex justify-end gap-6 sm:contents">
                {CHANNELS.map((channel) => (
                  <div key={channel} className="flex justify-center sm:justify-center">
                    <Switch
                      checked={data[event][channel]}
                      onCheckedChange={(v) => toggle(event, channel, v)}
                      aria-label={`${EVENT_LABELS[event]} via ${channel}`}
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>
        ))}
        <div className="pt-4">
          <Button onClick={save} disabled={saving}>
            {saving ? "Saving…" : "Save preferences"}
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

function SafetySection() {
  const { data, mutate } = useSWR("blocked", () => services.safety.listBlocked())

  async function unblock(id: string) {
    await services.safety.unblock(id)
    await mutate()
    toast({ title: "Unblocked", variant: "info" })
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldAlert className="size-4.5 text-muted-foreground" />
            Blocked members
          </CardTitle>
          <CardDescription>
            Blocked members can't see your profile, be matched with you, or message you.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {data && data.length > 0 ? (
            <ul className="divide-y divide-border">
              {data.map((b) => (
                <li key={b.id} className="flex items-center justify-between py-3">
                  <span className="text-sm font-medium text-foreground">{b.firstName}</span>
                  <Button variant="ghost" onClick={() => unblock(b.id)}>
                    Unblock
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-4 text-sm text-muted-foreground">You haven't blocked anyone.</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Discretion</CardTitle>
          <CardDescription>Control how visible you are on Kindred.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <SettingToggle
            label="Photo blur until mutual interest"
            description="Your photos stay softly blurred to matches until you both express interest."
          />
          <Separator />
          <SettingToggle
            label="Hide my profile from search"
            description="Only your matchmaker can surface your profile in curated introductions."
          />
        </CardContent>
      </Card>
    </div>
  )
}

function SettingToggle({ label, description }: { label: string; description: string }) {
  const [on, setOn] = React.useState(false)
  return (
    <div className="flex items-start justify-between gap-4">
      <div>
        <p className="text-sm font-medium text-foreground">{label}</p>
        <p className="mt-0.5 text-sm leading-relaxed text-muted-foreground">{description}</p>
      </div>
      <Switch checked={on} onCheckedChange={setOn} aria-label={label} />
    </div>
  )
}
