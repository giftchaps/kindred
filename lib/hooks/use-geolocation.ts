"use client"

import * as React from "react"
import { apiLocationService } from "@/services/api"

type GeoState = "idle" | "requesting" | "granted" | "denied" | "unavailable"

interface UseGeolocationReturn {
  state: GeoState
  requestLocation: () => void
}

/**
 * Request the device's GPS fix once and send it to the backend.
 * Called on app open / return from background — not polled continuously.
 *
 * Returns:
 *  state       — current permission/request state
 *  requestLocation — call manually when user clicks "Allow location"
 */
export function useGeolocation(): UseGeolocationReturn {
  const [state, setState] = React.useState<GeoState>("idle")

  const sendFix = React.useCallback((pos: GeolocationPosition) => {
    setState("granted")
    // Fire-and-forget — failure is non-fatal; matching degrades to city text
    void apiLocationService.update({
      latitude: pos.coords.latitude,
      longitude: pos.coords.longitude,
      accuracy_m: pos.coords.accuracy ?? undefined,
    }).catch(() => {
      // Swallow — user is still usable without GPS
    })
  }, [])

  const requestLocation = React.useCallback(() => {
    if (!("geolocation" in navigator)) {
      setState("unavailable")
      return
    }
    setState("requesting")
    navigator.geolocation.getCurrentPosition(
      sendFix,
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setState("denied")
        } else {
          setState("unavailable")
        }
      },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 5 * 60 * 1000 },
    )
  }, [sendFix])

  // Auto-request on mount — browser will use cached permission if already granted
  React.useEffect(() => {
    if (!("geolocation" in navigator)) {
      setState("unavailable")
      return
    }

    // Use the Permissions API to check state without triggering a prompt
    if ("permissions" in navigator) {
      navigator.permissions
        .query({ name: "geolocation" })
        .then((result) => {
          if (result.state === "granted") {
            // Already granted — silently fetch a fix
            requestLocation()
          } else if (result.state === "denied") {
            setState("denied")
          } else {
            // "prompt" — show the banner so user can choose
            setState("idle")
          }
        })
        .catch(() => {
          // Permissions API unsupported; show banner
          setState("idle")
        })
    } else {
      // No Permissions API — show the banner
      setState("idle")
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return { state, requestLocation }
}
