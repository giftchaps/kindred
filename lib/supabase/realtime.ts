/**
 * Supabase Realtime subscription for live message delivery.
 *
 * Security:
 * - Realtime uses the anon/publishable key — the same RLS policies that apply
 *   to REST queries apply here. A user only receives row-level events for rows
 *   they are authorised to read (conversation_members EXISTS check).
 * - The payload is used only to trigger an SWR revalidation; the actual message
 *   data is always re-fetched from the REST API (Postgres is the source of truth).
 * - No raw message content is trusted from the Realtime payload.
 *
 * Usage:
 *   useRealtimeMessages(conversationId)   — call inside the Thread component
 */

import * as React from 'react'
import { mutate } from 'swr'
import { createClient } from '@/lib/supabase/client'

export function useRealtimeMessages(conversationId: string | null) {
  React.useEffect(() => {
    if (!conversationId) return

    const supabase = createClient()

    const channel = supabase
      .channel(`messages:${conversationId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `conversation_id=eq.${conversationId}`,
        },
        () => {
          // A new message arrived — revalidate the SWR cache so the UI updates.
          // We do NOT trust the payload content; always re-fetch from REST.
          void mutate(['messages', conversationId])
          void mutate('conversations')
        },
      )
      .subscribe()

    return () => {
      void supabase.removeChannel(channel)
    }
  }, [conversationId])
}
