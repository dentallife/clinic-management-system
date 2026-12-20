import * as React from "react"
import { Search } from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/primitives/dialog"
import { ConfirmDialog } from "@/shared/ui/composites"
import { Button } from "@/shared/ui/primitives/button"
import { Input } from "@/shared/ui/primitives/input"
import { Spinner } from "@/shared/ui/primitives/spinner"
import { DicebearAvatar } from "@/shared/ui/primitives/dicebear-avatar"
import { useShellHeader } from "@/shared/ui/shell"
import { useAuth } from "@/features/auth"
import { fireFirstWorkspaceAction } from "@/features/onboarding"
import { Alert, AlertDescription, AlertTitle } from "@/shared/ui/primitives/alert"
import { AlertCircle } from "lucide-react"
import { getTodayInKolkata , currentDate} from "@/shared/lib/date"
import { useQuery } from "@tanstack/react-query"
import { loadDashboardSnapshot } from "@/features/dashboard/api/dashboard"
import { dashboardKeys, dashboardPolicy } from "@/features/dashboard/api/query-keys"
import { ANONYMOUS_IDENTITY } from "@/shared/lib/query-identity"
import {
  AppointmentDetailsContent,
  AppointmentDialog,
  AppointmentResolveDialog,
  supabaseAppointmentAdapter,
  transitionAppointmentStatus,
  type AppointmentStatus,
  type NormalizedAppointment,
} from "@/features/appointments"
import { notifyError, notifySuccess } from "@/shared/lib/toast"
import {
  ClinicalVisitDialog,
  type ConsultationPatient,
} from "@/features/clinical-records"
import {
  recordRecentPatient,
  searchPatients,
  type PalettePatientResult,
} from "@/features/patients"
import { isSupabaseConfigured } from "@/shared/config/env"
import { useClinicSettings } from "@/features/settings"
import { cn } from "@/shared/lib/utils"
import {
  ClinicalQuickActions,
  DashboardGreeting,
  DashboardSkeleton,
  EmptySchedule,
  NextUpTimeline,
  RecentPatients,
  TodayOverview,
  UpcomingAppointments,
} from "@/features/dashboard/components"
import { deriveToday } from "@/features/dashboard/model/today"

interface WalkInPatientOption extends PalettePatientResult {
  email: string | null
  medical_alerts: string | null
}

/**
 * One shared minute-resolution clock for all time-dependent dashboard
 * behaviour. Aligns updates to minute boundaries, pauses while the
 * document is hidden, and recomputes immediately when visible again.
 */
function useMinuteClock(): Date {
  const [now, setNow] = React.useState(() => new Date())

  React.useEffect(() => {
    let timeout = 0
    let interval = 0
    const schedule = () => {
      timeout = window.setTimeout(() => {
        setNow(new Date())
        interval = window.setInterval(() => setNow(new Date()), 60_000)
      }, 60_000 - (Date.now() % 60_000) + 50)
    }
    const onVisibilityChange = () => {
      if (!document.hidden) setNow(new Date())
    }
    schedule()
    document.addEventListener("visibilitychange", onVisibilityChange)
    return () => {
      window.clearTimeout(timeout)
      window.clearInterval(interval)
      document.removeEventListener("visibilitychange", onVisibilityChange)
    }
  }, [])

  return now
}

const ENTRANCE =
  "motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1 motion-safe:duration-300 [animation-fill-mode:backwards]"

/**
 * Today — DentalLife's clinical command centre.
 *
 * Order: personalised greeting + daily briefing, compact quick actions,
 * Next Up timeline beside Today's Overview, then upcoming appointments
 * beside recent patients. All derived state comes from the pure model in
 * `model/today.ts`; this page only orchestrates data and dialogs.
 */
/**
 * Render-prop minute clock: only greeting/next-up derivations tick
 * every minute; the rest of the page (static sections keyed off the
 * snapshot) does not re-render on the minute boundary.
 */
function MinuteTick({ children }: { children: (now: Date) => React.ReactNode }) {
  const now = useMinuteClock()
  return <>{children(now)}</>
}

export function DashboardPage() {
  const { can, state: authState } = useAuth()
  const { settings: clinicSettings } = useClinicSettings()
  const canManagePatients = can("patients.manage")
  const canBookAppointments = can("appointments.view")
  const [todayKey, setTodayKey] = React.useState(() => getTodayInKolkata(new Date()))
  React.useEffect(() => {
    const id = window.setInterval(() => {
      const k = getTodayInKolkata(new Date())
      setTodayKey((prev) => (prev !== k ? k : prev))
    }, 30_000)
    return () => window.clearInterval(id)
  }, [])

  const [consultationAppt, setConsultationAppt] =
    React.useState<NormalizedAppointment | null>(null)
  const [detailsAppt, setDetailsAppt] =
    React.useState<NormalizedAppointment | null>(null)
  const [resolveAppt, setResolveAppt] =
    React.useState<NormalizedAppointment | null>(null)
  const [cancelAppt, setCancelAppt] =
    React.useState<NormalizedAppointment | null>(null)
  const [statusSaving, setStatusSaving] = React.useState(false)
  const [retryingInvitation, setRetryingInvitation] = React.useState(false)
  const [editingAppt, setEditingAppt] =
    React.useState<NormalizedAppointment | null>(null)
  const [walkInPickerOpen, setWalkInPickerOpen] = React.useState(false)
  const [walkInSearch, setWalkInSearch] = React.useState("")
  const [debouncedWalkInSearch, setDebouncedWalkInSearch] = React.useState("")
  const [walkInPatient, setWalkInPatient] = React.useState<ConsultationPatient | null>(null)
  const [followUpPatient, setFollowUpPatient] =
    React.useState<ConsultationPatient | null>(null)
  const [bookOpen, setBookOpen] = React.useState(false)
  const [dialogDate, setDialogDate] = React.useState(() => getTodayInKolkata())
  const [dialogTime, setDialogTime] = React.useState<string | undefined>(undefined)

  React.useEffect(() => {
    const timer = window.setTimeout(
      () => setDebouncedWalkInSearch(walkInSearch.trim()),
      walkInSearch.trim() ? 180 : 0,
    )
    return () => window.clearTimeout(timer)
  }, [walkInSearch])

  const identity = React.useMemo(
    () =>
      authState.status === "ready"
        ? { userId: authState.userId, role: authState.access.role }
        : ANONYMOUS_IDENTITY,
    [authState],
  )
  const snapshotQuery = useQuery({
    queryKey: dashboardKeys.snapshot(identity),
    queryFn: () => {
      if (!isSupabaseConfigured) throw new Error("Database client is not configured.")
      return loadDashboardSnapshot()
    },
    enabled: authState.status === "ready",
    ...dashboardPolicy,
  })

  const walkInSearchQuery = useQuery({
    queryKey: ["today-walkin-search", identity, debouncedWalkInSearch] as const,
    queryFn: () =>
      searchPatients<WalkInPatientOption>({
        query: debouncedWalkInSearch,
        limit: 8,
        select: "id, op_number, full_name, phone, email, medical_alerts",
      }),
    enabled:
      walkInPickerOpen &&
      can("patients.view") &&
      isSupabaseConfigured &&
      debouncedWalkInSearch.length >= 1,
    ...dashboardPolicy,
  })
  const walkInResults =
    debouncedWalkInSearch === walkInSearch.trim()
      ? (walkInSearchQuery.data?.rows ?? [])
      : []

  const snapshot = snapshotQuery.data ?? null
  const loading = authState.status === "ready" && snapshotQuery.isPending
  const loadFailed = snapshotQuery.isError && !snapshot
  const refreshFailed = Boolean(snapshotQuery.error) && Boolean(snapshot)

  const load = React.useCallback(() => {
    void snapshotQuery.refetch()
  }, [snapshotQuery])

  // Clinic-local midnight rollover (including after the tab was hidden):
  // refresh the date-scoped snapshot and recompute the greeting/schedule.
  const prevTodayKeyRef = React.useRef(todayKey)
  React.useEffect(() => {
    if (prevTodayKeyRef.current !== todayKey) {
      prevTodayKeyRef.current = todayKey
      load()
    }
  }, [todayKey, load])

  const headerConfig = React.useMemo(() => ({ title: "Today" }), [])
  useShellHeader(headerConfig)

  const derivedFor = (n: Date) =>
    snapshot
      ? deriveToday({
          now: n,
          today: snapshot.today,
          upcomingWeek: snapshot.upcomingWeek,
          visitAppointmentIds: snapshot.visitAppointmentIds,
        })
      : null
  // Day-level sections derive from the snapshot alone (render-time
  // `now`); minute-fresh greeting/next-up derivations run inside
  // MinuteTick below via derivedFor(tickNow).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const derived = React.useMemo(() => derivedFor(currentDate()), [snapshot])

  const consultationPatient = (appt: NormalizedAppointment): ConsultationPatient => ({
    id: appt.patient_id,
    full_name: appt.patient_name,
    op_number: appt.patient_op,
    phone: appt.patient_phone ?? null,
    email: appt.patient_email,
    medical_alerts: appt.patient_medical_alerts ?? null,
  })

  const openNewAppointment = () => {
    setFollowUpPatient(null)
    setEditingAppt(null)
    setDialogDate(getTodayInKolkata(new Date()))
    setDialogTime(undefined)
    setBookOpen(true)
  }

  const openReschedule = (appt: NormalizedAppointment) => {
    setDetailsAppt(null)
    setFollowUpPatient(null)
    setEditingAppt(appt)
    setDialogDate(appt.date)
    setDialogTime(undefined)
    setBookOpen(true)
  }

  const bookAgainFor = (appt: NormalizedAppointment) => {
    setDetailsAppt(null)
    setFollowUpPatient(consultationPatient(appt))
    setEditingAppt(null)
    setDialogDate(getTodayInKolkata(new Date()))
    setDialogTime(undefined)
    setBookOpen(true)
  }

  const openFollowUpBooking = (patient: ConsultationPatient) => {
    setEditingAppt(null)
    setFollowUpPatient(patient)
    setDialogDate(getTodayInKolkata(new Date()))
    setDialogTime(undefined)
    setBookOpen(true)
  }

  const openStartVisit = (appt: NormalizedAppointment) => {
    fireFirstWorkspaceAction(
      authState.status === "ready" ? authState.userId : null,
      "visit",
    )
    setDetailsAppt(null)
    setConsultationAppt(appt)
  }

  const selectWalkInPatient = (patient: WalkInPatientOption) => {
    if (authState.status === "ready") {
      recordRecentPatient(authState.userId, patient)
    }
    setWalkInPatient({
      id: patient.id,
      full_name: patient.full_name,
      op_number: patient.op_number,
      phone: patient.phone,
      email: patient.email,
      medical_alerts: patient.medical_alerts,
    })
    setWalkInPickerOpen(false)
    setWalkInSearch("")
    setDebouncedWalkInSearch("")
  }

  /** Shared status-transition path (resolve dialog, details, cancel). */
  const transitionAppt = React.useCallback(
    async (appt: NormalizedAppointment, status: AppointmentStatus) => {
      if (statusSaving) return false
      setStatusSaving(true)
      try {
        const result = await transitionAppointmentStatus(appt, status)
        if (!result.ok) {
          notifyError(
            result.stale
              ? "Appointment changed elsewhere. The day has been refreshed."
              : "Could not update this appointment.",
            result.stale ? undefined : { description: result.message },
          )
          load()
          return false
        }
        notifySuccess(
          status === "completed"
            ? "Appointment completed without a visit."
            : status === "no_show"
              ? "Appointment marked no-show."
              : "Appointment cancelled.",
        )
        load()
        return true
      } catch {
        notifyError(
          "Could not update this appointment. Check your connection and try again.",
        )
        load()
        return false
      } finally {
        setStatusSaving(false)
      }
    },
    [load, statusSaving],
  )

  const handleRetryInvitation = React.useCallback(async () => {
    if (!detailsAppt || retryingInvitation || statusSaving) return
    if (!isSupabaseConfigured) return
    setRetryingInvitation(true)
    try {
      const status = await supabaseAppointmentAdapter.invokeCalendarRetry({
        id: detailsAppt.id,
        updated_at: detailsAppt.updated_at,
      })
      if (status === "sent")
        notifySuccess("Google accepted the invitation request. Delivery is unconfirmed.")
      else if (status === "cancelled")
        notifySuccess("The Google Calendar event is cancelled.")
      else if (status === "not_sent")
        notifyError("No invitation was sent. Check the patient's email address.")
      else if (status === "busy")
        notifyError("A request is already in progress. Retry in a minute.")
      else if (status === "stale")
        notifyError("Appointment changed. Reopen it to see the latest details.")
      else notifyError("Request failed. Check the Google Calendar connection and retry.")
    } catch {
      notifyError("Google did not confirm the request. Reopen the appointment to retry.")
    } finally {
      load()
      setRetryingInvitation(false)
    }
  }, [detailsAppt, load, retryingInvitation, statusSaving])

  // Adaptive composition: when the schedule is completely clear
  // (nothing today, nothing in the next 7 days), Next Up + Upcoming
  // collapse into one combined empty state, and the overview/recent
  // cards only render when they carry distinct information.
  const scheduleTotallyEmpty = Boolean(
    derived &&
      derived.total === 0 &&
      !derived.nextFuture &&
      derived.upcomingGroups.length === 0,
  )
  const daySettledNoFuture = Boolean(
    derived &&
      derived.total > 0 &&
      derived.remaining === 0 &&
      !derived.nextFuture &&
      derived.upcomingGroups.length === 0,
  )
  const noPatientsYet = Boolean(
    snapshot && snapshot.recentRegistrations.length === 0,
  )
  const hideUpcoming = Boolean(
    derived &&
      ((derived.featuredFutureId && derived.upcomingGroups.length === 0) ||
        daySettledNoFuture),
  )

  const userId = authState.status === "ready" ? authState.userId : null
  const fullName =
    authState.status === "ready" ? authState.access.fullName : null
  const designation =
    authState.status === "ready" ? authState.access.designation : null

  return (
    <div className="@container">
      <div className="flex w-full flex-col gap-4 px-4 py-3.5 sm:px-6 sm:py-4 @lg:gap-5">
        <div className="flex flex-col gap-3">
        <MinuteTick>
          {(tickNow) => (
        <DashboardGreeting
          derived={derivedFor(tickNow) ?? derived}
          now={tickNow}
          userId={userId}
          fullName={fullName}
          designation={designation}
          openingMinutes={clinicSettings.openingMinutes}
          closingMinutes={clinicSettings.closingMinutes}
          loading={loading}
          dataUpdatedAt={snapshotQuery.dataUpdatedAt}
          isFetching={snapshotQuery.isFetching}
          refreshFailed={refreshFailed}
          onRefresh={load}
          className={cn(ENTRANCE)}
        />
          )}
        </MinuteTick>

        <div data-onboarding-target="dashboard.overview">
          <ClinicalQuickActions
            showNewPatient={canManagePatients}
            showNewAppointment={canBookAppointments}
            showNewVisit={canManagePatients}
            onNewAppointment={openNewAppointment}
            onNewVisit={() => setWalkInPickerOpen(true)}
            className={cn(ENTRANCE, "[animation-delay:40ms]")}
          />
        </div>
        </div>

        {loadFailed && (
          <Alert variant="destructive">
            <AlertCircle aria-hidden="true" />
            <AlertTitle>Today couldn’t be loaded</AlertTitle>
            <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
              <span>
                Could not load today’s work. Check your connection and try again.
              </span>
              <Button variant="secondary" size="sm" onClick={load}>
                Try again
              </Button>
            </AlertDescription>
          </Alert>
        )}

        {loading && !snapshot ? (
          <DashboardSkeleton />
        ) : snapshot && derived ? (
          <>
            {/*
              Two independently flowing columns (primary ~65%, secondary
              ~35%) so a tall overview never pushes upcoming appointments
              down. Column heights are never synchronised. Below @lg the
              wrappers become display:contents and the order utilities
              produce Next Up → Overview → Upcoming → Recent.
            */}
            <div className="flex flex-col gap-4 @lg:grid @lg:grid-cols-[13fr_7fr] @lg:gap-5">
              <div className="contents @lg:flex @lg:min-w-0 @lg:flex-col @lg:gap-5">
                {scheduleTotallyEmpty ? (
                  <EmptySchedule
                    hasPatients={!noPatientsYet}
                    canManagePatients={canManagePatients}
                    canBookAppointments={canBookAppointments}
                    onNewAppointment={openNewAppointment}
                    className={cn(ENTRANCE, "[animation-delay:80ms] order-1")}
                  />
                ) : (
                  <>
                <MinuteTick>
                  {(tickNow) => (
                <NextUpTimeline
                  derived={derivedFor(tickNow) ?? derived}
                  canManagePatients={canManagePatients}
                  canBookAppointments={canBookAppointments}
                  onViewDetails={setDetailsAppt}
                  onStartVisit={openStartVisit}
                  onResolve={setResolveAppt}
                  onReschedule={openReschedule}
                  onCancel={setCancelAppt}
                  onRecordVisit={setConsultationAppt}
                  onNewAppointment={openNewAppointment}
                  className={cn(ENTRANCE, "[animation-delay:80ms] order-1")}
                />
                  )}
                </MinuteTick>
                {/* When Next Up already features the only future
                    appointment (or the day is settled with nothing
                    ahead), its compact agenda footer replaces this
                    card entirely; the card returns when more exist. */}
                {!hideUpcoming && (
                  <UpcomingAppointments
                    groups={derived.upcomingGroups}
                    hasFeaturedFuture={derived.featuredFutureId !== null}
                    hasMoreUpcoming={derived.hasMoreUpcoming}
                    onSelect={setDetailsAppt}
                    className={cn(ENTRANCE, "[animation-delay:120ms] order-3")}
                  />
                )}
                  </>
                )}
              </div>
              <div className="contents @lg:flex @lg:min-w-0 @lg:flex-col @lg:gap-5">
                {/* Overview only repeats the empty-schedule message when
                    the schedule is totally clear — hide it there. */}
                {!scheduleTotallyEmpty && (
                  <TodayOverview
                    derived={derived}
                    visitAppointmentIds={snapshot.visitAppointmentIds}
                    canManagePatients={canManagePatients}
                    canBookAppointments={canBookAppointments}
                    onRecordVisit={setConsultationAppt}
                    onBookAgain={bookAgainFor}
                    className={cn(ENTRANCE, "[animation-delay:80ms] order-2")}
                  />
                )}
                {/* Brand-new clinic: the combined empty state already
                    carries the register-first-patient action. */}
                {!(scheduleTotallyEmpty && noPatientsYet) && (
                  <RecentPatients
                    patients={snapshot.recentRegistrations}
                    canManagePatients={canManagePatients}
                    className={cn(ENTRANCE, "[animation-delay:120ms] order-4")}
                  />
                )}
              </div>
            </div>
          </>
        ) : null}
      </div>

      <Dialog
        open={walkInPickerOpen}
        onOpenChange={(open) => {
          setWalkInPickerOpen(open)
          if (!open) {
            setWalkInSearch("")
            setDebouncedWalkInSearch("")
          }
        }}
      >
        <DialogContent mobileSheet className="max-w-md">
          <DialogHeader>
            <DialogTitle>New visit</DialogTitle>
            <DialogDescription>
              Choose an existing patient for an independent consultation
              today. No appointment is needed or changed.
            </DialogDescription>
          </DialogHeader>
          <div className="relative">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3.5 top-1/2 z-10 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              value={walkInSearch}
              onChange={(event) => setWalkInSearch(event.target.value)}
              placeholder="Search by name, phone, or OP number…"
              aria-label="Search for a patient for a walk-in visit"
              autoFocus
              className="h-11 bg-surface pl-10 pr-10 shadow-elev-1 placeholder:text-text-muted"
            />
            {walkInSearchQuery.isFetching && (
              <Spinner
                aria-hidden="true"
                className="absolute right-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              />
            )}
          </div>
          <div className="max-h-[50dvh] overflow-y-auto">
            {!debouncedWalkInSearch ? (
              <p className="py-3 text-sm text-muted-foreground">
                Start typing to find the patient.
              </p>
            ) : walkInResults.length > 0 ? (
              <ul className="divide-y divide-border" role="listbox" aria-label="Patients">
                {walkInResults.map((patient) => (
                  <li key={patient.id}>
                    <button
                      type="button"
                      onClick={() => selectWalkInPatient(patient)}
                      className="flex w-full items-center gap-3 rounded-md px-2 py-2.5 text-left transition-colors duration-150 hover:bg-hover-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <DicebearAvatar
                        id={patient.id}
                        name={patient.full_name}
                        className="size-8 shrink-0"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">
                          {patient.full_name}
                        </span>
                        {patient.phone && (
                          <span className="block truncate text-[13px] text-muted-foreground tabular-nums">
                            {patient.phone}
                          </span>
                        )}
                      </span>
                      <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                        {patient.op_number}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : walkInSearchQuery.isError || walkInSearchQuery.failureCount > 0 ? (
              <div className="py-3">
                <p role="alert" className="text-sm text-danger-text">
                  Couldn’t search patients right now.
                </p>
                <Button
                  variant="ghost"
                  size="sm"
                  className="mt-1.5 -ml-2"
                  onClick={() => void walkInSearchQuery.refetch()}
                >
                  Try again
                </Button>
              </div>
            ) : walkInSearchQuery.isFetching ? (
              <p className="py-3 text-sm text-muted-foreground">Searching…</p>
            ) : (
              <p className="py-3 text-sm text-muted-foreground">
                No patients match “{debouncedWalkInSearch}”.
              </p>
            )}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(detailsAppt)}
        onOpenChange={(open) => !open && !statusSaving && setDetailsAppt(null)}
      >
        <DialogContent mobileSheet className="max-w-md">
          {detailsAppt && (
            <>
              <DialogHeader>
                <DialogTitle>{detailsAppt.patient_name}</DialogTitle>
                <DialogDescription>
                  OP {detailsAppt.patient_op}
                  {detailsAppt.patient_phone ? ` · ${detailsAppt.patient_phone}` : ""}
                </DialogDescription>
              </DialogHeader>
              {detailsAppt.patient_medical_alerts && (
                <p className="rounded-lg border border-warning/50 bg-warning-soft px-3 py-2 text-[13px]">
                  <span className="font-semibold text-warning-text">Medical alerts: </span>
                  {detailsAppt.patient_medical_alerts}
                </p>
              )}
              <AppointmentDetailsContent
                appointment={detailsAppt}
                saving={statusSaving}
                onEdit={openReschedule}
                onStatusChange={(status) =>
                  void transitionAppt(detailsAppt, status).then((ok) => {
                    if (ok) setDetailsAppt(null)
                  })
                }
                onRetryInvitation={handleRetryInvitation}
                retryingInvitation={retryingInvitation}
                onStartVisit={openStartVisit}
                onBookFollowUp={bookAgainFor}
                onResolve={(appt) => {
                  setDetailsAppt(null)
                  setResolveAppt(appt)
                }}
                canStartVisit={canManagePatients}
                hasVisit={snapshotQuery.data?.visitAppointmentIds.includes(detailsAppt.id)}
              />
            </>
          )}
        </DialogContent>
      </Dialog>

      {walkInPatient && (
        <ClinicalVisitDialog
          open
          onOpenChange={(next) => !next && setWalkInPatient(null)}
          patient={walkInPatient}
          appointment={null}
          onSaved={() => load()}
          onBookFollowUp={openFollowUpBooking}
        />
      )}

      {consultationAppt && (
        <ClinicalVisitDialog
          open
          onOpenChange={(open) => !open && setConsultationAppt(null)}
          patient={consultationPatient(consultationAppt)}
          appointment={{
            id: consultationAppt.id,
            start_at: consultationAppt.start_at,
            reason: consultationAppt.reason,
            status: consultationAppt.status,
          }}
          onSaved={() => load()}
          onBookFollowUp={openFollowUpBooking}
        />
      )}

      <AppointmentResolveDialog
        appointment={resolveAppt}
        saving={statusSaving}
        onOpenChange={(open) => !open && setResolveAppt(null)}
        onRecordPastVisit={(appt) => {
          setResolveAppt(null)
          setConsultationAppt(appt)
        }}
        onReschedule={openReschedule}
        onStatusChange={(status) => {
          if (!resolveAppt) return
          void transitionAppt(resolveAppt, status).then((ok) => {
            if (ok) setResolveAppt(null)
          })
        }}
      />

      <ConfirmDialog
        open={Boolean(cancelAppt)}
        onOpenChange={(open) => !open && setCancelAppt(null)}
        title="Cancel appointment?"
        description={`This will cancel the appointment for ${cancelAppt?.patient_name ?? "this patient"}.`}
        confirmLabel="Cancel appointment"
        cancelLabel="Keep appointment"
        tone="danger"
        confirmDisabled={statusSaving}
        onConfirm={() => {
          if (!cancelAppt) return
          void transitionAppt(cancelAppt, "cancelled").then((ok) => {
            if (ok) setCancelAppt(null)
          })
        }}
      />

      <AppointmentDialog
        open={bookOpen}
        onOpenChange={(open) => {
          setBookOpen(open)
          if (!open) {
            setFollowUpPatient(null)
            setEditingAppt(null)
          }
        }}
        editingAppointment={editingAppt}
        initialDate={dialogDate}
        initialTime={dialogTime}
        prefillPatient={
          followUpPatient
            ? {
                id: followUpPatient.id,
                full_name: followUpPatient.full_name,
                op_number: followUpPatient.op_number,
                phone: followUpPatient.phone,
                email: followUpPatient.email ?? null,
              }
            : null
        }
        onSaved={load}
      />
    </div>
  )
}
