"use client"

import * as React from "react"
import { SWRConfig } from "swr"
import { SessionProvider } from "@/lib/session"
import { Toaster } from "@/components/ui/toast"

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <SWRConfig
      value={{
        revalidateOnFocus: false,
        shouldRetryOnError: false,
      }}
    >
      <SessionProvider>
        {children}
        <Toaster />
      </SessionProvider>
    </SWRConfig>
  )
}
