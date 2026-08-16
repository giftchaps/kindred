"use client"

import * as React from "react"
import { Suspense } from "react"
import Image from "next/image"
import Link from "next/link"
import { useSearchParams, useRouter } from "next/navigation"
import { mutate } from "swr"
import { Send, ArrowLeft, CalendarHeart, ShieldAlert } from "lucide-react"
import { useConversations, useMessages } from "@/lib/hooks"
import { useSession } from "@/lib/session"
import { useRealtimeMessages } from "@/lib/supabase/realtime"
import { services } from "@/services"
import { Button, buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import type { Conversation } from "@/types"

function formatTime(iso?: string) {
  if (!iso) return ""
  return new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
}

function MessagesInner() {
  const params = useSearchParams()
  const router = useRouter()
  const activeId = params.get("c")
  const { data: conversations, isLoading } = useConversations()

  const active = conversations?.find((c) => c.id === activeId) ?? null

  return (
    <div className="mx-auto h-[calc(100vh-9rem)] max-w-6xl overflow-hidden rounded-2xl border border-border bg-card">
      <div className="grid h-full md:grid-cols-[320px_1fr]">
        {/* List */}
        <div className={cn("flex flex-col border-r border-border", active && "hidden md:flex")}>
          <div className="border-b border-border px-4 py-3">
            <h2 className="font-serif text-lg font-medium text-foreground">Conversations</h2>
          </div>
          <div className="flex-1 overflow-y-auto">
            {isLoading ? (
              <div className="space-y-2 p-3">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-16 animate-pulse rounded-lg bg-muted" />
                ))}
              </div>
            ) : conversations?.length ? (
              conversations.map((c) => (
                <ConversationRow
                  key={c.id}
                  conversation={c}
                  active={c.id === activeId}
                  onClick={() => router.push(`/app/messages?c=${c.id}`)}
                />
              ))
            ) : (
              <p className="p-6 text-center text-sm text-muted-foreground">
                No conversations yet. They open when you and a match connect.
              </p>
            )}
          </div>
        </div>

        {/* Thread */}
        <div className={cn("flex flex-col", !active && "hidden md:flex")}>
          {active ? (
            <Thread conversation={active} onBack={() => router.push("/app/messages")} />
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center">
              <CalendarHeart className="size-8 text-muted-foreground" />
              <p className="font-serif text-lg text-foreground">Select a conversation</p>
              <p className="max-w-xs text-pretty text-sm text-muted-foreground">
                Choose someone from the list to continue your conversation.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function ConversationRow({
  conversation,
  active,
  onClick,
}: {
  conversation: Conversation
  active: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-3 border-b border-border/60 px-4 py-3 text-left transition-colors hover:bg-secondary/60",
        active && "bg-secondary",
      )}
    >
      <Image
        src={conversation.participant.photos[0] || "/images/member-chiedza.png"}
        alt={conversation.participant.firstName}
        width={44}
        height={44}
        className="size-11 rounded-full object-cover"
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <p className="truncate font-medium text-foreground">{conversation.participant.firstName}</p>
          <span className="shrink-0 text-xs text-muted-foreground">{formatTime(conversation.lastMessageAt)}</span>
        </div>
        <p className="truncate text-sm text-muted-foreground">{conversation.lastMessagePreview ?? "Say hello"}</p>
      </div>
      {conversation.unreadCount > 0 && (
        <span className="flex size-5 items-center justify-center rounded-full bg-primary text-[0.65rem] font-semibold text-primary-foreground">
          {conversation.unreadCount}
        </span>
      )}
    </button>
  )
}

function Thread({ conversation, onBack }: { conversation: Conversation; onBack: () => void }) {
  const { user } = useSession()
  const { data: messages } = useMessages(conversation.id)
  const [draft, setDraft] = React.useState("")
  const [sending, setSending] = React.useState(false)
  const scrollRef = React.useRef<HTMLDivElement>(null)

  // Subscribe to live message events for this conversation
  useRealtimeMessages(conversation.id)

  React.useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight })
  }, [messages])

  async function send() {
    const body = draft.trim()
    if (!body || sending) return
    setSending(true)
    setDraft("")
    try {
      await services.messages.send(conversation.id, body)
      await mutate(["messages", conversation.id])
      await mutate("conversations")
    } finally {
      setSending(false)
    }
  }

  return (
    <>
      <div className="flex items-center gap-3 border-b border-border px-4 py-3">
        <button type="button" onClick={onBack} className="md:hidden" aria-label="Back to conversations">
          <ArrowLeft className="size-5 text-muted-foreground" />
        </button>
        <Image
          src={conversation.participant.photos[0] || "/images/member-chiedza.png"}
          alt={conversation.participant.firstName}
          width={40}
          height={40}
          className="size-10 rounded-full object-cover"
        />
        <div className="flex-1">
          <p className="font-medium text-foreground">{conversation.participant.firstName}</p>
          <p className="text-xs text-muted-foreground">{conversation.participant.professionDisplay}</p>
        </div>
        <Link
          href={`/app/dates?match=${conversation.matchId}`}
          className={buttonVariants({ size: "sm", variant: "outline" })}
        >
          <CalendarHeart className="size-4" />
          Plan a date
        </Link>
      </div>

      <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto bg-background/40 p-4">
        <div className="mx-auto flex max-w-sm items-center gap-2 rounded-lg bg-secondary/70 px-3 py-2 text-center text-xs text-muted-foreground">
          <ShieldAlert className="size-3.5 shrink-0" />
          Keep conversations on Kindred until you meet. Never share financial details.
        </div>
        {(messages ?? []).map((m) => {
          const mine = m.senderId === user?.id
          return (
            <div key={m.id} className={cn("flex", mine ? "justify-end" : "justify-start")}>
              <div
                className={cn(
                  "max-w-[75%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed",
                  mine
                    ? "rounded-br-sm bg-primary text-primary-foreground"
                    : "rounded-bl-sm bg-card text-card-foreground border border-border",
                )}
              >
                {m.body}
                <span className={cn("mt-1 block text-[0.65rem]", mine ? "text-primary-foreground/70" : "text-muted-foreground")}>
                  {formatTime(m.sentAt)}
                </span>
              </div>
            </div>
          )
        })}
      </div>

      <div className="flex items-end gap-2 border-t border-border p-3">
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
              e.preventDefault()
              void send()
            }
          }}
          rows={1}
          placeholder="Write a message"
          className="max-h-32 flex-1 resize-none rounded-xl border border-input bg-background px-4 py-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/25"
        />
        <Button onClick={() => void send()} disabled={!draft.trim() || sending} aria-label="Send message">
          <Send className="size-4" />
        </Button>
      </div>
    </>
  )
}

export default function MessagesPage() {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl border border-border bg-card" />}>
      <MessagesInner />
    </Suspense>
  )
}
