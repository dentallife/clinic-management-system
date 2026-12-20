import * as React from "react"
import { QueryClientProvider } from "@tanstack/react-query"
import { useAuth } from "@/features/auth/auth-core"
import { getAppQueryClient } from "@/shared/lib/query-client"
import { resetConnectivity } from "@/shared/lib/connectivity"
import { getCriticalOperationState } from "@/shared/lib/critical-operations"

/**
 * Privacy fence (Phase 11.7 §5): whenever the authenticated identity
 * (user + role) changes — sign-out, account switch, session
 * invalidation, role change — cancel in-flight queries and clear the whole
 * in-memory cache. Late responses for cancelled/removed queries cannot
 * repopulate state. Keys also embed the identity as a second fence.
 *
 * One bounded exception: an "expired" sign-out that the route guard
 * suspends for reauthentication (critical operations active in this tab
 * at the moment of expiry) retains the previous identity's cache so a
 * same-user resume does not refetch the workspace from cold. The
 * retention is latched to that single episode: any other transition
 * (explicit sign-out, blocked, a different user or role, a cross-tab
 * sign-out) clears exactly as before. With no critical operations
 * active, "expired" clears immediately, unchanged.
 */
function AuthCacheFence() {
  const { state } = useAuth()
  const client = getAppQueryClient()
  const readyIdentity =
    state.status === "ready" ? `${state.userId}:${state.access.role}` : null
  const previousRef = React.useRef(readyIdentity ?? "signed-out")
  const suspendedIdentityRef = React.useRef<string | null>(null)
  const suspendedExpiryTimerRef = React.useRef<number | null>(null)

  React.useEffect(
    () => () => {
      if (suspendedExpiryTimerRef.current !== null) {
        window.clearTimeout(suspendedExpiryTimerRef.current)
        suspendedExpiryTimerRef.current = null
      }
    },
    [],
  )

  React.useEffect(() => {
    const clearSuspendedRetention = () => {
      if (suspendedExpiryTimerRef.current !== null) {
        window.clearTimeout(suspendedExpiryTimerRef.current)
        suspendedExpiryTimerRef.current = null
      }
    }
    const clearFence = () => {
      void client.cancelQueries()
      client.clear()
      resetConnectivity()
      previousRef.current = "signed-out"
      suspendedIdentityRef.current = null
      clearSuspendedRetention()
    }

    if (state.status === "ready" && readyIdentity) {
      const suspended = suspendedIdentityRef.current
      if (suspended !== null) {
        suspendedIdentityRef.current = null
        clearSuspendedRetention()
        if (suspended === readyIdentity) {
          // Same user and role resumed: the retained cache is still
          // legitimately this identity's. No clear.
          previousRef.current = readyIdentity
          return
        }
        clearFence()
        previousRef.current = readyIdentity
        return
      }
      if (previousRef.current !== readyIdentity) {
        clearFence()
        previousRef.current = readyIdentity
      }
      return
    }

    if (state.status === "signed_out" && state.reason === "expired") {
      if (suspendedIdentityRef.current !== null) return
      if (
        previousRef.current !== "signed-out" &&
        getCriticalOperationState().localCount > 0
      ) {
        suspendedIdentityRef.current = previousRef.current
        // Bound cache retention to the route guard's 30-minute suspension
        // TTL: after it, the retained cache clears even though the auth
        // state is still signed_out("expired") (the guard has already
        // destroyed the workspace DOM). Keep in sync with guards.tsx.
        suspendedExpiryTimerRef.current = window.setTimeout(() => {
          suspendedExpiryTimerRef.current = null
          if (suspendedIdentityRef.current !== null) clearFence()
        }, 30 * 60_000)
        return
      }
    }

    suspendedIdentityRef.current = null
    clearSuspendedRetention()
    if (previousRef.current !== "signed-out") clearFence()
  }, [state, readyIdentity, client])

  return null
}

export function QueryProvider({ children }: { children: React.ReactNode }) {
  const client = getAppQueryClient()
  return (
    <QueryClientProvider client={client}>
      <AuthCacheFence />
      {children}
    </QueryClientProvider>
  )
}
