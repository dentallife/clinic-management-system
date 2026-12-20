import { lazy, Suspense, useEffect, useRef, useState } from "react"
import { Link, Outlet, useLocation, useNavigate } from "react-router"
import { ErrorBoundary as ReactErrorBoundary } from "react-error-boundary"
import {
  authCallbackError,
  captureReturnTo,
  consumeReturnTo,
  useAuth,
  type Capability,
} from "@/features/auth/auth-core"
import { notifyError } from "@/shared/lib/toast"
import { getCriticalOperationState } from "@/shared/lib/critical-operations"
import { Button } from "@/shared/ui/primitives/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/primitives/dialog"
import { LoadingState } from "@/shared/ui/composites/loading-state"
import { ErrorPage } from "@/shared/ui/composites/error-page"
import { classifyError } from "@/shared/lib/error-kind"

// First-run onboarding gate (feature-owned eligibility/redirect logic),
// lazy-loaded so tour code stays out of the entry chunk; failures are
// contained by the boundary at its mount site — the tour is optional.
const OnboardingGate = lazy(() =>
  import("@/features/onboarding").then(({ OnboardingGate }) => ({ default: OnboardingGate }))
)

// Post-Google passkey adoption gate: same containment pattern —
// boundary-wrapped, optional, and suppressed whenever a return-to
// owns this sign-in episode (skipThisMount). The hover prefetch
// helper below warms the lazy chunk on first intent.
const PasskeyAdoptionGate = lazy(() =>
  import("@/features/auth").then(({ PasskeyAdoptionGate }) => ({
    default: PasskeyAdoptionGate,
  }))
)

// Signed-out subtree (login card, access status, reauth panel):
// only reachable when there is no usable session, so it loads on
// demand instead of taxing every signed-in first paint. Fallback
// is the page loading state — auth resolution is already async.
const LazyLoginCard = lazy(() =>
  import("@/features/auth").then(({ LoginCard }) => ({ default: LoginCard })),
)
const LazyAccessStatusScreen = lazy(() =>
  import("@/features/auth").then(({ AccessStatusScreen }) => ({
    default: AccessStatusScreen,
  })),
)

let passkeyGatePrefetched = false
/** Warm the passkey-gate chunk on first intent (hover/move/key). */
export function prefetchPasskeyGate(): void {
  if (passkeyGatePrefetched) return
  passkeyGatePrefetched = true
  // One barrel import warms both lazy subtrees (gate + login):
  // whichever renders first, its chunk is already here.
  void import("@/features/auth").catch(() => undefined)
}

export function FullPageLoading({ label = "Loading DentalLife…" }: { label?: string }) {
  return <LoadingState variant="page" label={label} />
}

/**
 * Static shell-shaped skeleton shown while the first access check is in
 * flight — a returning user's check almost always succeeds, so mirror
 * the app frame instead of a bare spinner. Decorative only.
 */
function ShellSkeleton() {
  return (
    <div aria-hidden="true" className="flex h-dvh">
      <div className="hidden w-60 shrink-0 flex-col gap-3 border-r border-border bg-surface p-4 md:flex">
        <div className="flex items-center gap-3">
          <div className="size-8 rounded-md bg-muted motion-safe:animate-pulse" />
          <div className="h-4 w-28 rounded bg-muted motion-safe:animate-pulse" />
        </div>
        <div className="mt-2 flex flex-col gap-2">
          {["w-24", "w-32", "w-20", "w-28", "w-24"].map((w) => (
            <div key={w} className={`h-9 ${w} rounded-md bg-muted/70 motion-safe:animate-pulse`} />
          ))}
        </div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-4 p-4 sm:p-6">
        <div className="h-12 rounded-lg bg-muted/70 motion-safe:animate-pulse" />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {["a", "b", "c", "d"].map((k) => (
            <div key={k} className="h-28 rounded-xl bg-muted/60 motion-safe:animate-pulse" />
          ))}
        </div>
        <div className="h-40 rounded-xl bg-muted/50 motion-safe:animate-pulse" />
      </div>
      <span className="sr-only" role="status">Checking your clinic access…</span>
    </div>
  )
}

/**
 * Reauthentication overlay for a suspended workspace. Reuses the normal
 * sign-in form (email/password, passkey, Google) in panel presentation.
 * Escape and outside interaction never dismiss it: the only exits are a
 * successful same-user sign-in (resume), a different/blocked identity
 * (destroy), or the explicit discard action below.
 */
function ReauthenticationOverlay({
  initialEmail,
  onDiscard,
}: {
  initialEmail?: string
  onDiscard: () => void
}) {
  return (
    <Dialog open onOpenChange={() => {}}>
      <DialogContent
        showCloseButton={false}
        overlayClassName="bg-background/95 backdrop-blur-sm"
        onEscapeKeyDown={(event) => event.preventDefault()}
        onPointerDownOutside={(event) => event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>Your session expired</DialogTitle>
          <DialogDescription>
            Sign in again to continue where you left off. Unsaved work stays on
            this screen.
          </DialogDescription>
        </DialogHeader>
        <Suspense fallback={<LoadingState variant="section" label="Loading sign-in…" />}>
          <LazyLoginCard presentation="panel" initialEmail={initialEmail} />
        </Suspense>
        <div className="border-t border-border pt-4">
          <p className="text-sm leading-relaxed text-text-muted">
            Signing in with a different account discards the work on this
            screen.
          </p>
          <Button
            type="button"
            variant="outline"
            className="mt-3 h-10 w-full"
            onClick={onDiscard}
          >
            Sign out and discard
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

export function RequireAuthentication() {
  const { state, signOut, refreshAccess, completeRecovery } = useAuth()
  const { pathname, search } = useLocation()
  const navigate = useNavigate()

  // Remember the deep path a signed-out visitor was headed to, then
  // return there after sign-in (Google OAuth lands on the configured
  // landing page; password sign-in usually already sits on the path).
  const capturedReturnToRef = useRef(false)
  useEffect(() => {
    if (state.status === "signed_out") {
      if (captureReturnTo(pathname + search)) {
        capturedReturnToRef.current = true
      }
    }
  }, [state.status, pathname, search])
  useEffect(() => {
    if (state.status !== "ready") return
    const ret = consumeReturnTo()
    const wasCaptured = capturedReturnToRef.current
    capturedReturnToRef.current = false
    // Only honour a value captured during this mount's signed-out
    // episode; a stale entry from an earlier load must never pull a
    // fresh deep-link navigation back to the landing page.
    if (ret && wasCaptured && ret !== pathname + search) {
      navigate(ret, { replace: true })
    }
    // Consume-once via storage clear; pathname intentionally excluded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.status])

  // First-run tour suppression for this sign-in episode: when a return-to
  // was captured during the signed-out phase, the consume effect above
  // owns the post-sign-in navigation, so the onboarding gate must not
  // also redirect this episode. Latched during the first `ready` render
  // (before the consume effect clears the capture signal) and cleared
  // whenever the episode ends, so the next sign-in re-evaluates fresh.
  const [skipOnboardingThisMount, setSkipOnboardingThisMount] = useState(false)
  if (state.status === "ready" && capturedReturnToRef.current && !skipOnboardingThisMount) {
    setSkipOnboardingThisMount(true)
  }
  if (state.status !== "ready" && skipOnboardingThisMount) {
    setSkipOnboardingThisMount(false)
  }

  // --- Suspended-workspace reauthentication ---------------------------
  // When an established session expires (signed_out/"expired" only —
  // explicit sign-out publishes no reason and a cross-tab sign-out
  // publishes "signed_out_elsewhere") while critical operations are
  // active, the previous workspace stays mounted inert behind a
  // reauthentication dialog instead of unmounting. The latch is taken
  // during the render that first shows the expiry (later would be too
  // late: the commit would already have unmounted the outlet) and is
  // held for the whole episode regardless of later count changes.
  const [lastReady, setLastReady] = useState<{
    userId: string
    email?: string
  } | null>(null)
  const readyEmail =
    state.status === "ready" ? (state.access.email ?? undefined) : undefined
  if (
    state.status === "ready" &&
    (lastReady === null ||
      lastReady.userId !== state.userId ||
      lastReady.email !== readyEmail)
  ) {
    setLastReady({
      userId: state.userId,
      email: readyEmail,
    })
  }
  if (
    lastReady !== null &&
    (state.status === "blocked" ||
      state.status === "recovery" ||
      (state.status === "signed_out" && state.reason !== "expired"))
  ) {
    setLastReady(null)
  }

  const [suspendedUserId, setSuspendedUserId] = useState<string | null>(null)
  const suspendedSinceRef = useRef<number | null>(null)
  // Bounded retention: an unattended suspension auto-discards after
  // 30 minutes (post-expiry DOM/cache retention is a documented
  // residual — see SECURITY.md). Clearing lastReady prevents re-latch.
  useEffect(() => {
    if (suspendedUserId === null) {
      suspendedSinceRef.current = null
      return
    }
    suspendedSinceRef.current ??= Date.now()
    const remaining =
      30 * 60_000 - (Date.now() - (suspendedSinceRef.current ?? Date.now()))
    const timer = window.setTimeout(() => {
      setLastReady(null)
      setSuspendedUserId(null)
    }, Math.max(0, remaining))
    return () => window.clearTimeout(timer)
  }, [suspendedUserId])
  const isExpired =
    state.status === "signed_out" && state.reason === "expired"
  // Adjust-state-during-render latch (React docs pattern): runs before
  // commit, so the outlet is never unmounted in between.
  if (
    isExpired &&
    suspendedUserId === null &&
    lastReady &&
    getCriticalOperationState().localCount > 0
  ) {
    setSuspendedUserId(lastReady.userId)
  }
  if (!isExpired && suspendedUserId !== null) {
    setSuspendedUserId(null)
  }

  // Best-effort focus continuity: remember the last element focused
  // inside the (non-inert) workspace and restore it on resume.
  const workspaceRef = useRef<HTMLDivElement | null>(null)
  const lastFocusedRef = useRef<HTMLElement | null>(null)
  const wasSuspendedRef = useRef(false)
  useEffect(() => {
    function onFocusIn(event: FocusEvent) {
      const wrapper = workspaceRef.current
      const target = event.target
      if (!wrapper || !(target instanceof HTMLElement)) return
      if (!wrapper.contains(target) || wrapper.hasAttribute("inert")) return
      lastFocusedRef.current = target
    }
    document.addEventListener("focusin", onFocusIn)
    return () => document.removeEventListener("focusin", onFocusIn)
  }, [])
  useEffect(() => {
    if (state.status === "ready" && wasSuspendedRef.current) {
      const previous = lastFocusedRef.current
      if (
        previous &&
        document.contains(previous) &&
        !previous.closest("[inert]")
      ) {
        previous.focus()
      } else {
        const heading = document.querySelector<HTMLElement>("main h1, h1")
        if (heading) {
          heading.tabIndex = -1
          heading.focus()
        }
      }
    } else if (
      wasSuspendedRef.current &&
      suspendedUserId === null &&
      state.status === "signed_out"
    ) {
      // Suspension destroyed without a resume (TTL auto-discard, cross-tab
      // sign-out): the reauthentication dialog unmounted, so move focus
      // into the fresh sign-in form instead of stranding it on <body>
      // after the dialog's own focus-exit restore.
      document.getElementById("login-email")?.focus()
    }
    wasSuspendedRef.current = suspendedUserId !== null
  }, [state.status, suspendedUserId])

  // The workspace wrapper occupies the same tree position in the ready
  // and suspended branches, so toggling `inert` never remounts the
  // outlet subtree. Ready always renders it (non-inert) for that reason.
  const renderWorkspace = (userId: string, suspended: boolean) => (
    <div
      ref={workspaceRef}
      data-reauth-suspended={suspended ? "" : undefined}
      inert={suspended || undefined}
      aria-hidden={suspended || undefined}
      className={suspended ? "pointer-events-none select-none" : undefined}
    >
      <Outlet key={userId} />
    </div>
  )

  switch (state.status) {
    case "initializing":
      return <ShellSkeleton />
    case "recovery":
      return (
        <Suspense fallback={<FullPageLoading label="Getting your workspace ready…" />}>
          <LazyLoginCard
            key="recovery"
            initialMode="update_password"
            onPasswordUpdated={() => void completeRecovery()}
          />
        </Suspense>
      )
    case "signed_out": {
      if (suspendedUserId) {
        return (
          <>
            {renderWorkspace(suspendedUserId, true)}
            <ReauthenticationOverlay
              initialEmail={lastReady?.email}
              onDiscard={() =>
                void signOut().catch(() =>
                  notifyError("Could not sign out. Please try again."),
                )
              }
            />
          </>
        )
      }
      // Explain *why* the sign-in form is here: an expired session or an
      // invalid/expired email link must never look like a bare redirect.
      const notice =
        state.reason === "expired"
          ? "Your session expired. Sign in again to continue — unsaved changes from the previous screen were not saved."
          : state.reason === "signed_out_elsewhere"
            ? "You were signed out in another window. Sign in again to continue."
            : authCallbackError
              ? "That link has expired or is invalid. Request a new link below, or sign in if you already have an account."
              : null
      return pathname === "/request-access" ? (
        <Suspense fallback={<FullPageLoading label="Getting your workspace ready…" />}>
          <LazyLoginCard key="request-access" initialMode="request_access" />
        </Suspense>
      ) : (
        <Suspense fallback={<FullPageLoading label="Getting your workspace ready…" />}>
          <LazyLoginCard key="sign-in" notice={notice} />
        </Suspense>
      )
    }
    case "blocked":
      return (
        <Suspense fallback={<FullPageLoading label="Getting your workspace ready…" />}>
          <LazyAccessStatusScreen
            reason={state.reason}
            userEmail={state.email ?? undefined}
            refreshing={state.refreshing}
            onRefreshStatus={() => void refreshAccess()}
            onSignOut={() => void signOut().catch(() => notifyError("Could not sign out. Please try again."))}
          />
        </Suspense>
      )
    case "ready":
      return (
        <>
          {renderWorkspace(state.userId, false)}
          <ReactErrorBoundary fallbackRender={() => null}>
            <Suspense fallback={null}>
              <OnboardingGate
                key={state.userId}
                skipThisMount={skipOnboardingThisMount}
              />
            </Suspense>
          </ReactErrorBoundary>
          <ReactErrorBoundary fallbackRender={() => null}>
            <Suspense fallback={null}>
              <PasskeyAdoptionGate
                key={state.userId}
                userId={state.userId}
                skipThisMount={skipOnboardingThisMount}
              />
            </Suspense>
          </ReactErrorBoundary>
        </>
      )
  }
}

/**
 * Capability gate (Phase 11.8 §10): a missing capability renders an explicit
 * access-restricted screen with safe recovery actions instead of a silent
 * redirect that looks like a routing accident. Frontend checks remain
 * usability controls only — the backend enforces authorization.
 */
export function RequireCapability({ capability }: { capability: Capability }) {
  const { can, signOut, state } = useAuth()
  if (can(capability)) return <Outlet />
  // This gate is only mounted by RequireAuthentication while `ready`, or
  // while a workspace is suspended for reauthentication (signed_out).
  // In suspension the page must stay mounted (inert, behind the overlay)
  // or its unsaved state would be destroyed at the moment of expiry;
  // authorization is fully re-resolved before resume renders `ready`.
  if (state.status === "signed_out") return <Outlet />
  return (
    <div className="flex min-h-64 items-center justify-center p-6">
      <div className="w-full max-w-md rounded-lg border border-border bg-surface p-6 text-center shadow-xs">
        <h1 className="font-heading text-lg font-semibold text-text">
          Access restricted
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-text-muted">
          Your role doesn't include this area. If you need access, contact
          the clinic administrator.
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          {can("dashboard.view") && (
            <Button asChild>
              <Link to="/today">Today</Link>
            </Button>
          )}
          {can("patients.view") && (
            <Button variant="outline" asChild>
              <Link to="/patients">Patients</Link>
            </Button>
          )}
          <Button
            variant="ghost"
            onClick={() =>
              void signOut().catch(() =>
                notifyError("Could not sign out. Please try again."),
              )
            }
          >
            Sign out
          </Button>
        </div>
      </div>
    </div>
  )
}

export function NotFoundPage() {
  const { can } = useAuth()
  const classified = classifyError({ status: 404 })
  return (
    <div className="py-2 sm:py-4">
      <ErrorPage
        classified={classified}
        diagnostic={{ classified, route: window.location.pathname }}
        actions={
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            {can("patients.view") && (
              <Button asChild>
                <Link to="/patients">Patients</Link>
              </Button>
            )}
            {can("dashboard.view") && (
              <Button variant="outline" asChild>
                <Link to="/today">Today</Link>
              </Button>
            )}
          </div>
        }
      />
    </div>
  )
}
