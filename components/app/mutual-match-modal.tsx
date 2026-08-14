"use client"

import * as React from "react"
import Image from "next/image"
import Link from "next/link"
import { MessageCircle, User } from "lucide-react"
import { Dialog, DialogHeader, DialogTitle, DialogDescription, DialogBody, DialogFooter } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import type { Match } from "@/types"

interface MutualMatchModalProps {
  match: Match | null
  open: boolean
  onClose: () => void
}

export function MutualMatchModal({ match, open, onClose }: MutualMatchModalProps) {
  if (!match) return null
  const { candidate } = match

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogHeader>
        <DialogTitle className="font-serif text-2xl">You both said yes.</DialogTitle>
        <DialogDescription>
          Looks like the interest is mutual. Start a conversation and see where it goes.
        </DialogDescription>
      </DialogHeader>

      <DialogBody>
        <div className="flex flex-col items-center gap-4 py-4">
          <div className="relative">
            <Image
              src={candidate.photos[0] || "/images/member-tariro.png"}
              alt={candidate.firstName}
              width={96}
              height={96}
              className="size-24 rounded-full object-cover ring-4 ring-primary/20"
            />
            <span className="absolute -bottom-1 -right-1 flex size-7 items-center justify-center rounded-full bg-primary text-primary-foreground text-xs font-semibold">
              ✓
            </span>
          </div>
          <div className="text-center">
            <p className="font-serif text-xl font-medium text-foreground">{candidate.firstName}</p>
            <p className="text-sm text-muted-foreground">{candidate.professionDisplay}</p>
            <p className="text-sm text-muted-foreground">{candidate.generalLocation}</p>
          </div>
          <p className="max-w-xs text-center text-sm leading-relaxed text-muted-foreground">
            A private conversation has opened. Remember — take your time, be genuine, and enjoy getting to know each other.
          </p>
        </div>
      </DialogBody>

      <DialogFooter className="flex-col gap-2 sm:flex-row">
        <Button
          variant="outline"
          className="w-full sm:w-auto bg-transparent"
          render={<Link href={`/app/matches/${match.id}`} onClick={onClose} />}
        >
          <User className="size-4" />
          View profile
        </Button>
        <Button
          className="w-full sm:w-auto"
          render={
            <Link
              href={match.conversationId ? `/app/messages?c=${match.conversationId}` : "/app/messages"}
              onClick={onClose}
            />
          }
        >
          <MessageCircle className="size-4" />
          Start conversation
        </Button>
      </DialogFooter>
    </Dialog>
  )
}
