"use client"

import * as React from "react"
import Image from "next/image"
import { mutate } from "swr"
import { Pencil, Check, Camera, Briefcase, Heart, User, Loader2 } from "lucide-react"
import { useProfile, useVerificationSummary } from "@/lib/hooks"
import { services } from "@/services"
import { toast } from "@/components/ui/toast"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Progress } from "@/components/ui/progress"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { ChipGroup } from "@/components/ui/choice"
import { VerificationBadge } from "@/components/verification-badge"
import { interestOptions, valueOptions, relationshipIntentionLabel } from "@/lib/options"

export default function ProfilePage() {
  const { data: profile, isLoading } = useProfile()
  const { data: verificationSummary } = useVerificationSummary()
  const [editing, setEditing] = React.useState(false)
  const [about, setAbout] = React.useState("")
  const [interests, setInterests] = React.useState<string[]>([])
  const [values, setValues] = React.useState<string[]>([])
  const [saving, setSaving] = React.useState(false)
  const [uploading, setUploading] = React.useState(false)

  React.useEffect(() => {
    if (profile) {
      setAbout(profile.about ?? "")
      setInterests(profile.interests)
      setValues(profile.values)
    }
  }, [profile])

  if (isLoading || !profile) {
    return <div className="mx-auto h-96 max-w-3xl animate-pulse rounded-2xl border border-border bg-card" />
  }

  async function handlePhotoUpload(file: File) {
    if (uploading) return
    if (file.size > 5 * 1024 * 1024) {
      toast({ title: "Photo too large", description: "Please choose an image under 5 MB.", variant: "error" })
      return
    }
    setUploading(true)
    try {
      const { createClient } = await import("@/lib/supabase/client")
      const supabase = createClient()
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) throw new Error("Not authenticated")

      const ext = file.name.split(".").pop() ?? "jpg"
      const path = `${user.id}/${Date.now()}.${ext}`
      const { error: uploadError } = await supabase.storage
        .from("profile-photos")
        .upload(path, file, { upsert: true })
      if (uploadError) throw uploadError

      const { data: { publicUrl } } = supabase.storage
        .from("profile-photos")
        .getPublicUrl(path)

      const current = profile?.photos ?? []
      await services.profile.update({ photos: [...current, publicUrl] })
      await mutate("profile")
      toast({ title: "Photo added", variant: "success" })
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Upload failed"
      toast({ title: "Upload failed", description: msg, variant: "error" })
    } finally {
      setUploading(false)
    }
  }

  async function save() {
    setSaving(true)
    try {
      await services.profile.update({ about, interests, values })
      await mutate("profile")
      setEditing(false)
      toast({ title: "Profile updated", variant: "success" })
    } finally {
      setSaving(false)
    }
  }

  const verifiedLayers = (["identity", "profession", "phone", "email"] as const).filter(
    (k) => verificationSummary?.[k] === "verified",
  )

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {/* Completeness */}
      <Card>
        <CardContent className="flex flex-col gap-3 py-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex-1">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-foreground">Profile strength</p>
              <span className="text-sm text-muted-foreground">{profile.completeness}%</span>
            </div>
            <Progress value={profile.completeness} className="mt-2" />
          </div>
        </CardContent>
      </Card>

      {/* Header */}
      <Card className="overflow-hidden">
        <div className="grid sm:grid-cols-[240px_1fr]">
          <div className="relative aspect-[3/4] sm:min-h-[300px]">
            <Image
              src={profile.photos[0] || "/images/member-tariro.png"}
              alt={profile.firstName}
              fill
              sizes="240px"
              className="object-cover object-top"
            />
            <label
              htmlFor="header-photo-upload"
              className="absolute bottom-3 right-3 flex size-9 cursor-pointer items-center justify-center rounded-full bg-card/90 text-foreground shadow-sm backdrop-blur transition-colors hover:bg-card"
              aria-label="Change photo"
            >
              <Camera className="size-4" />
              <input
                id="header-photo-upload"
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) void handlePhotoUpload(file)
                }}
              />
            </label>
          </div>
          <CardContent className="py-5">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="font-serif text-2xl font-medium text-foreground">
                  {profile.firstName}, {profile.age}
                </h2>
                <p className="text-sm text-muted-foreground">
                  {profile.location.city} · {profile.professional.profession}
                </p>
              </div>
            </div>
            {profile.relationshipIntention && (
              <Badge variant="secondary" className="mt-3">
                {relationshipIntentionLabel[profile.relationshipIntention]}
              </Badge>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              {verifiedLayers.map((k) => (
                <VerificationBadge key={k} kind={k} />
              ))}
            </div>
          </CardContent>
        </div>
      </Card>

      {/* Photos */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Photos</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-3 gap-3">
            {profile.photos.map((photo, i) => (
              <div key={i} className="relative aspect-[3/4] overflow-hidden rounded-lg">
                <Image src={photo || "/placeholder.svg"} alt={`Photo ${i + 1}`} fill sizes="120px" className="object-cover" />
              </div>
            ))}
            {profile.photos.length < 6 && (
              <label
                htmlFor="add-photo-upload"
                className="flex aspect-[3/4] cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-border text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary"
                aria-label="Add photo"
              >
                {uploading ? <Loader2 className="size-5 animate-spin" /> : <Camera className="size-5" />}
                <span className="text-xs">{uploading ? "Uploading…" : "Add"}</span>
                <input
                  id="add-photo-upload"
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    if (file) void handlePhotoUpload(file)
                  }}
                />
              </label>
            )}
          </div>
        </CardContent>
      </Card>

      {/* About + interests (editable) */}
      <Card>
        <CardHeader className="flex-row items-center justify-between">
          <CardTitle className="flex items-center gap-2 text-lg">
            <User className="size-4 text-primary" />
            About you
          </CardTitle>
          {editing ? (
            <Button size="sm" onClick={() => void save()} disabled={saving}>
              <Check className="size-4" />
              {saving ? "Saving…" : "Save"}
            </Button>
          ) : (
            <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
              <Pencil className="size-4" />
              Edit
            </Button>
          )}
        </CardHeader>
        <CardContent className="space-y-5">
          {editing ? (
            <>
              <div className="space-y-2">
                <Label htmlFor="about">Bio</Label>
                <Textarea id="about" rows={4} value={about} onChange={(e) => setAbout(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label>Interests</Label>
                <ChipGroup
                  options={interestOptions.map((i) => ({ value: i, label: i }))}
                  value={interests}
                  onChange={setInterests}
                />
              </div>
              <div className="space-y-2">
                <Label>Values</Label>
                <ChipGroup options={valueOptions.map((v) => ({ value: v, label: v }))} value={values} onChange={setValues} />
              </div>
            </>
          ) : (
            <>
              <p className="text-pretty text-sm leading-relaxed text-card-foreground">
                {profile.about || "Add a short bio to help matches get to know you."}
              </p>
              <div>
                <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Interests</p>
                <div className="flex flex-wrap gap-1.5">
                  {profile.interests.map((i) => (
                    <span key={i} className="rounded-full border border-border px-2.5 py-1 text-xs text-muted-foreground">
                      {i}
                    </span>
                  ))}
                </div>
              </div>
              <div>
                <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Values</p>
                <div className="flex flex-wrap gap-1.5">
                  {profile.values.map((v) => (
                    <span key={v} className="rounded-full bg-secondary px-2.5 py-1 text-xs text-secondary-foreground">
                      {v}
                    </span>
                  ))}
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Professional + family (read-only summary) */}
      <div className="grid gap-6 sm:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Briefcase className="size-4 text-primary" />
              Professional
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <Row label="Profession" value={profile.professional.profession} />
            <Row label="Industry" value={profile.professional.industry} />
            <Row label="Education" value={profile.professional.education} />
            <Row label="Career level" value={profile.professional.careerLevel} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Heart className="size-4 text-primary" />
              Family
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <Row
              label="Wants children"
              value={
                profile.family.wantsChildren
                  ? profile.family.wantsChildren.charAt(0).toUpperCase() + profile.family.wantsChildren.slice(1)
                  : undefined
              }
            />
            <Row label="Has children" value={profile.family.hasChildren ? "Yes" : "No"} />
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

function Row({ label, value }: { label: string; value?: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right font-medium text-foreground">{value || "—"}</span>
    </div>
  )
}
