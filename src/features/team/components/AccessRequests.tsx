import * as React from "react"
import { CheckCircle2, ChevronDown, Clock3, Inbox, UserCheck, X, XCircle } from "lucide-react"
import { EmptyState } from "@/shared/ui/composites/empty-state"
import { formatKolkataDateTime as formatKolkataDate, getTodayInKolkata, isoToKolkataParts } from "@/shared/lib/date"
import { Badge } from "@/shared/ui/primitives/badge"
import { Button } from "@/shared/ui/primitives/button"
import { Spinner } from "@/shared/ui/primitives/spinner"
import { cn } from "@/shared/lib/utils"
import type { AccessRequestRecord } from "../api/team.ts"
import type { PendingAction } from "../model/useTeamManagement"
import { MemberAvatar } from "./MemberBadges"

function waitingLabel(requestedAt: string, todayKey: string): string {
  const requestedKey = isoToKolkataParts(requestedAt).date
  const toMs = (key: string) => {
    const [y, m, d] = key.split("-").map(Number)
    return Date.UTC(y, m - 1, d)
  }
  const days = Math.round((toMs(todayKey) - toMs(requestedKey)) / 86_400_000)
  if (days <= 0) return "Requested today"
  if (days === 1) return "Waiting 1 day"
  return `Waiting ${days} days`
}

function RequestReviewDrawer({
  request,
  canManage,
  onClose,
  onAction,
}: {
  request: AccessRequestRecord | null
  canManage: boolean
  onClose: () => void
  onAction: (action: PendingAction) => void
}) {
  const closeRef = React.useRef<HTMLButtonElement>(null)
  const today = getTodayInKolkata()

  const requestId = request?.id
  React.useEffect(() => {
    if (requestId) closeRef.current?.focus()
  }, [requestId])

  React.useEffect(() => {
    if (!request) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [request, onClose])

  if (!request) return null

  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label={`Review access request from ${request.full_name}`}>
      <button
        type="button"
        aria-label="Close request review"
        className="absolute inset-0 bg-black/40 motion-safe:animate-in motion-safe:fade-in-0"
        onClick={onClose}
      />
      <aside className="absolute inset-y-0 right-0 flex w-full max-w-[480px] flex-col bg-surface shadow-elev-4 motion-safe:animate-in motion-safe:slide-in-from-right-4 motion-safe:fade-in-0 motion-safe:duration-200">
        <div className="flex items-start gap-3 border-b border-border px-5 py-4">
          <MemberAvatar id={request.id} name={request.full_name} className="size-11 text-sm" />
          <div className="min-w-0 flex-1">
            <h2 className="font-heading text-lg leading-6 font-semibold">{request.full_name}</h2>
            <p className="truncate text-sm text-text-muted">{request.email}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Badge variant="warning">
                <Clock3 aria-hidden="true" /> Pending
              </Badge>
              <span className="text-xs text-text-muted tabular-nums">
                {waitingLabel(request.requested_at, today)}
              </span>
            </div>
          </div>
          <Button
            ref={closeRef}
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Close request review"
            onClick={onClose}
          >
            <X aria-hidden="true" className="size-4" />
          </Button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          <dl className="space-y-3 text-sm">
            <div>
              <dt className="text-xs font-medium text-text-muted">Applicant</dt>
              <dd className="mt-0.5 font-medium">{request.full_name}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-text-muted">Email</dt>
              <dd className="mt-0.5 break-all">{request.email}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-text-muted">Requested designation</dt>
              <dd className="mt-0.5">{request.designation || "Not provided"}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-text-muted">Submitted</dt>
              <dd className="mt-0.5 tabular-nums">{formatKolkataDate(request.requested_at)}</dd>
            </div>
          </dl>

          <section aria-label="Access assignment" className="mt-5 rounded-xl border border-border bg-surface-low/60 px-4 py-3.5">
            <h3 className="text-sm font-semibold">If approved</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-text-muted">
              {request.full_name} will receive an onboarding invitation link to join DentalLife
              with the role you assign on approval. Membership activates only after they verify
              their email and accept — approving alone grants no access.
            </p>
          </section>
          <p className="mt-3 text-[13px] leading-relaxed text-text-muted">
            Declining only rejects this request; it does not block the applicant from requesting
            access again, and it does not affect any existing account.
          </p>
        </div>

        {canManage && (
          <div className="flex flex-col gap-2 border-t border-border px-5 py-3">
            <Button
              type="button"
              className="w-full"
              onClick={() => onAction({ type: "approve", request })}
            >
              <UserCheck aria-hidden="true" /> Approve access
            </Button>
            <Button
              type="button"
              variant="outline"
              className="w-full border-danger/50 text-danger-text hover:bg-danger-soft hover:text-danger-text"
              onClick={() => onAction({ type: "reject", request })}
            >
              <XCircle aria-hidden="true" /> Decline request
            </Button>
          </div>
        )}
      </aside>
    </div>
  )
}

export function AccessRequests({
  pendingRequests,
  reviewedRequests,
  loading,
  canManage,
  onAction,
}: {
  pendingRequests: AccessRequestRecord[]
  reviewedRequests: AccessRequestRecord[]
  loading: boolean
  canManage: boolean
  onAction: (action: PendingAction) => void
}) {
  const [historyFilter, setHistoryFilter] = React.useState<"all" | "approved" | "rejected">("all")
  const [historyOpen, setHistoryOpen] = React.useState(false)
  const [queueExpanded, setQueueExpanded] = React.useState(false)
  const [reviewId, setReviewId] = React.useState<string | null>(null)
  const today = getTodayInKolkata()

  const reviewRequest = pendingRequests.find((r) => r.id === reviewId) ?? null

  // Clear a stale review selection during render when its request leaves
  // the pending list (render-adjust pattern; no effect cascade).
  if (reviewId && !reviewRequest) setReviewId(null)

  const visibleHistory = reviewedRequests.filter(
    (r) => historyFilter === "all" || r.status === historyFilter,
  )

  if (loading) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-border bg-surface px-5 py-6 text-sm text-text-muted shadow-elev-1">
        <Spinner aria-hidden="true" /> Loading access requests…
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-5">
      {pendingRequests.length > 0 && (
        <section
          id="pending-access-requests"
          aria-label="Pending access requests"
          className="scroll-mt-24 overflow-hidden rounded-xl border border-warning/50 bg-surface shadow-elev-1"
        >
          <div className="flex items-center gap-2.5 border-b border-warning/30 bg-warning-soft/70 px-4 py-3 dark:bg-warning-soft/40">
            <Clock3 aria-hidden="true" className="size-4 shrink-0 text-warning-text" />
            <h3 className="text-sm font-semibold text-warning-text">
              {pendingRequests.length} waiting for review
            </h3>
            <span className="text-[13px] text-warning-text/80">Approve to grant Staff access.</span>
          </div>
          <ul className="divide-y divide-border-subtle">
            {(queueExpanded ? pendingRequests : pendingRequests.slice(0, 5)).map((req) => (
              <li key={req.id} className="flex flex-col gap-3 px-4 py-3 transition-colors hover:bg-hover-subtle sm:flex-row sm:items-center sm:justify-between">
                <button
                  type="button"
                  onClick={() => setReviewId(req.id)}
                  aria-label={`Review access request from ${req.full_name}`}
                  className="flex min-w-0 flex-1 items-center gap-3 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <MemberAvatar id={req.id} name={req.full_name} />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold">{req.full_name}</span>
                    <span className="block truncate text-[13px] text-text-muted">
                      {req.email}
                      {req.designation ? ` · ${req.designation}` : ""}
                    </span>
                    <span className="block text-xs text-text-muted tabular-nums">
                      {formatKolkataDate(req.requested_at)} · {waitingLabel(req.requested_at, today)}
                    </span>
                  </span>
                </button>
                {canManage && (
                  <div className="flex shrink-0 items-center gap-2 pl-[52px] sm:pl-0">
                    <Button size="sm" variant="outline" onClick={() => setReviewId(req.id)}>
                      Review
                    </Button>
                    <Button size="sm" onClick={() => onAction({ type: "approve", request: req })}>
                      <UserCheck aria-hidden="true" /> Approve
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
          {pendingRequests.length > 5 && (
            <button
              type="button"
              aria-expanded={queueExpanded}
              onClick={() => setQueueExpanded((v) => !v)}
              className="flex w-full items-center justify-center gap-1.5 border-t border-border-subtle py-2.5 text-[13px] font-medium text-primary outline-none transition-colors hover:bg-hover-subtle focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            >
              {queueExpanded ? "Show fewer requests" : `Show all ${pendingRequests.length} requests`}
              <ChevronDown aria-hidden="true" className={cn("size-3.5 transition-transform duration-150", queueExpanded && "rotate-180")} />
            </button>
          )}
        </section>
      )}

      {reviewedRequests.length > 0 && (
        <section aria-label="Reviewed requests">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              aria-expanded={historyOpen}
              onClick={() => setHistoryOpen((v) => !v)}
              className="flex items-center gap-1.5 rounded-md text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Request history
              <span className="text-xs font-medium text-text-muted tabular-nums">({reviewedRequests.length})</span>
              <ChevronDown aria-hidden="true" className={cn("size-3.5 text-text-muted transition-transform duration-150", historyOpen && "rotate-180")} />
            </button>
            {historyOpen && (
              <div className="flex gap-1 rounded-lg border border-border bg-surface-low p-1" role="group" aria-label="Filter reviewed requests">
                {(
                  [
                    ["all", "All"],
                    ["approved", "Approved"],
                    ["rejected", "Declined"],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={historyFilter === value}
                    onClick={() => setHistoryFilter(value)}
                    className={cn(
                      "h-7 rounded-md px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      historyFilter === value
                        ? "bg-surface text-foreground shadow-elev-1"
                        : "text-text-muted hover:text-foreground",
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>
          {historyOpen &&
            (visibleHistory.length === 0 ? (
              <p className="mt-3 text-sm text-text-muted">No {historyFilter} requests yet.</p>
            ) : (
              <ul className="mt-3 divide-y divide-border-subtle rounded-xl border border-border bg-surface shadow-elev-1">
                {visibleHistory.map((req) => (
                  <li key={req.id} className="flex flex-col gap-1 px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-medium">{req.full_name}</span>
                        <Badge variant={req.status === "approved" ? "success" : "secondary"}>
                          {req.status === "approved" ? <CheckCircle2 aria-hidden="true" /> : <XCircle aria-hidden="true" />}
                          {req.status === "approved" ? "Approved" : "Declined"}
                        </Badge>
                      </span>
                      <span className="block truncate text-[13px] text-text-muted">
                        {req.email}
                        {req.designation ? ` · ${req.designation}` : ""}
                      </span>
                    </div>
                    <p className="shrink-0 text-xs text-text-muted tabular-nums">
                      {req.reviewed_at ? `Reviewed ${formatKolkataDate(req.reviewed_at)}` : `Requested ${formatKolkataDate(req.requested_at)}`}
                    </p>
                  </li>
                ))}
              </ul>
            ))}
        </section>
      )}

      {pendingRequests.length === 0 && reviewedRequests.length === 0 && (
        <EmptyState
          icon={<Inbox className="size-6" />}
          title="No access requests"
          description="People who request access to DentalLife will appear here for review."
        />
      )}

      <RequestReviewDrawer
        request={reviewRequest}
        canManage={canManage}
        onClose={() => setReviewId(null)}
        onAction={onAction}
      />
    </div>
  )
}
