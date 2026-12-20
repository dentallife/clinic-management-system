import * as React from "react"
import { DicebearAvatar } from "@/shared/ui/primitives/dicebear-avatar"
import {
  CalendarDays,
  CalendarPlus,
  Compass,
  LayoutDashboard,
  Pencil,
  Phone,
  Mail,
  PanelLeft,
  Search,
  ShieldCheck,
  Stethoscope,
  User,
  UserPlus,
  Users,
} from "lucide-react"
import { useLocation, useNavigate } from "react-router"
import { isSupabaseConfigured } from "@/shared/config/env"
import {
  CommandDialog,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/shared/ui/primitives/command"
import { Kbd } from "@/shared/ui/primitives/kbd"
import { Spinner } from "@/shared/ui/primitives/spinner"
import { loadPatient } from "../api/patients"
import {
  getRecentPatients,
  loadPalettePatientSearch,
  loadTodayPaletteAppointments,
  recordPaletteSelection,
  recordRecentPatient,
  searchAppointmentsForPalette,
  searchClinicalText,
} from "../api/patient-search"
import {
  getHighlightRanges,
  isAmbiguousTopPair,
  scorePaletteServerHits,
  type ScoredPatientHit,
} from "../api/patient-search-engine"
import { Badge } from "@/shared/ui/primitives/badge"
import { patientsKeys, patientsListPolicy, patientRecordPolicy } from "../api/query-keys"
import { useAuth, type Capability } from "@/features/auth"
import { useQuery } from "@tanstack/react-query"
import { ANONYMOUS_IDENTITY } from "@/shared/lib/query-identity"
import { formatKolkataDateTime } from "@/shared/lib/date"

interface QuickPatientResult {
  id: string
  op_number: string
  full_name: string
  phone: string | null
}

interface PatientCommandPaletteProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onReplayTour?: () => void
}

type PaletteAction = "toggle-sidebar" | "focus-directory-search" | "replay-tour"

interface PaletteCommand {
  id: string
  label: string
  keywords: string
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>
  capability?: Capability
  group: "actions" | "navigation"
  shortcut?: string
  href?: string
  action?: PaletteAction
}

const PALETTE_COMMANDS: PaletteCommand[] = [
  {
    id: "new-patient",
    label: "New patient",
    keywords: "add create register patient signup",
    href: "/patients/new",
    icon: UserPlus,
    capability: "patients.manage",
    group: "actions",
  },
  {
    id: "book-appointment",
    label: "Open appointment calendar",
    keywords: "book schedule appointment slot calendar",
    href: "/calendar",
    icon: CalendarPlus,
    capability: "appointments.view",
    group: "actions",
  },
  {
    id: "toggle-sidebar",
    label: "Toggle sidebar",
    keywords: "collapse expand sidebar rail navigation",
    icon: PanelLeft,
    group: "actions",
    action: "toggle-sidebar",
    shortcut: "\\",
  },
  {
    id: "replay-tour",
    label: "Take the DentalLife tour again",
    keywords: "onboarding tour walkthrough guide tutorial replay help",
    icon: Compass,
    group: "actions",
    action: "replay-tour",
  },
  {
    id: "nav-today",
    label: "Today",
    keywords: "dashboard home overview summary today schedule",
    href: "/today",
    icon: LayoutDashboard,
    capability: "dashboard.view",
    group: "navigation",
  },
  {
    id: "nav-patients",
    label: "Patients",
    keywords: "directory records search patients list",
    href: "/patients",
    icon: Users,
    capability: "patients.view",
    group: "navigation",
  },
  {
    id: "nav-calendar",
    label: "Calendar",
    keywords: "appointments schedule visits diary",
    href: "/calendar",
    icon: CalendarDays,
    capability: "appointments.view",
    group: "navigation",
  },
  {
    id: "nav-profile",
    label: "My Profile",
    keywords: "account password avatar profile personal",
    href: "/profile",
    icon: User,
    capability: "profile.view",
    group: "navigation",
  },
  {
    id: "nav-team",
    label: "Team & Access",
    keywords: "staff users roles access requests members",
    href: "/team",
    icon: ShieldCheck,
    capability: "team.view",
    group: "navigation",
  },
  {
    id: "nav-administration",
    label: "Clinic administration",
    keywords: "admin clinic google calendar configuration settings",
    href: "/profile?tab=administration",
    icon: ShieldCheck,
    capability: "settings.manage",
    group: "navigation",
  },
]

function queryTokens(raw: string): string[] {
  return raw.trim().toLowerCase().split(/\s+/).filter(Boolean)
}

/** Local command filtering with small deterministic ranking tiers. */
function filterCommands(commands: PaletteCommand[], rawQuery: string): PaletteCommand[] {
  const tokens = queryTokens(rawQuery)
  if (tokens.length === 0) return commands
  const lowered = rawQuery.trim().toLowerCase()
  const isSubsequence = (needle: string, haystack: string) => {
    let i = 0
    for (const ch of haystack) {
      if (ch === needle[i]) i++
      if (i === needle.length) return true
    }
    return needle.length === 0
  }
  return commands
    .map((cmd, index) => {
      const label = cmd.label.toLowerCase()
      const haystack = `${cmd.label} ${cmd.keywords}`.toLowerCase()
      const compactLabel = label.replace(/[^a-z0-9]/g, "")
      const substring = tokens.every((t) => haystack.includes(t))
      const subsequence = tokens.every((t) => isSubsequence(t, compactLabel))
      if (!substring && !subsequence) return null
      const tier = label.startsWith(tokens[0])
        ? 0
        : label.includes(lowered)
          ? 1
          : substring
            ? 2
            : 3
      return { cmd, index, tier }
    })
    .filter((entry): entry is { cmd: PaletteCommand; index: number; tier: number } => entry !== null)
    .sort((a, b) => a.tier - b.tier || a.index - b.index)
    .map((entry) => entry.cmd)
}

/** Safe React-composed multi-token highlighting (literal + folded matches). */
function Highlighted({ text, query }: { text: string; query: string }) {
  const ranges = getHighlightRanges(text, query)
  if (ranges.length === 0) return <>{text}</>
  const parts: React.ReactNode[] = []
  let cursor = 0
  ranges.forEach((range, i) => {
    if (range.start > cursor) parts.push(text.slice(cursor, range.start))
    parts.push(
      <mark key={`${range.start}-${i}`} className="rounded-[3px] bg-primary-soft px-0.5 text-primary-hover">
        {text.slice(range.start, range.end)}
      </mark>,
    )
    cursor = range.end
  })
  if (cursor < text.length) parts.push(text.slice(cursor))
  return <>{parts}</>
}

// Recent patients live in patient-search.ts (session-scoped, in memory
// only, single signed-in user) so the record page can register visits
// without importing this component.

/**
 * Application-wide Command Palette (⌘K / Ctrl+K):
 * capability-gated navigation + quick actions (local fuzzy filtering),
 * debounced server-side patient search with exact-identifier ranking,
 * bounded upcoming-appointment search, contextual current-patient
 * commands, and session-only recent records. cmdk filtering is disabled
 * (`shouldFilter={false}`) so valid remote results are never removed by
 * a second local filter — local commands are ranked here instead.
 */
export function PatientCommandPalette({
  open,
  onOpenChange,
  onReplayTour,
}: PatientCommandPaletteProps) {
  const navigate = useNavigate()
  const location = useLocation()
  const { state: authState, can } = useAuth()
  const canViewPatients = can("patients.view")
  const canViewAppointments = can("appointments.view")
  const identity = React.useMemo(
    () =>
      authState.status === "ready"
        ? {
            userId: authState.userId,
            role: authState.access.role,
          }
        : ANONYMOUS_IDENTITY,
    [authState],
  )
  const userId = authState.status === "ready" ? authState.userId : "anonymous"
  const [query, setQuery] = React.useState("")
  const [debouncedQuery, setDebouncedQuery] = React.useState("")
  const [composing, setComposing] = React.useState(false)
  const [lastCommittedQuery, setLastCommittedQuery] = React.useState("")
  const [selectedValue, setSelectedValue] = React.useState("")
  const [pendingConfirm, setPendingConfirm] = React.useState<{ id: string; query: string } | null>(null)
  const queryStartedAtRef = React.useRef<number | null>(null)

  const [prevOpen, setPrevOpen] = React.useState(open)
  if (open !== prevOpen) {
    // Reset local search state on close (render-adjust pattern).
    setPrevOpen(open)
    if (!open) {
      setQuery("")
      setDebouncedQuery("")
      setLastCommittedQuery("")
      setSelectedValue("")
      setPendingConfirm(null)
    }
  }
  React.useEffect(() => {
    if (!open) queryStartedAtRef.current = null
  }, [open])

  // Client index searches run on the committed query (immediate, except
  // during IME composition — never fire searches mid-composition).
  const committedQuery = composing ? lastCommittedQuery : query.trim()
  const pendingConfirmId =
    pendingConfirm && pendingConfirm.query === committedQuery ? pendingConfirm.id : null

  // Server paths (appointments + clinical text) debounce 150 ms and are
  // latest-request-wins via React Query keys + AbortSignal.
  React.useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(committedQuery), committedQuery ? 150 : 0)
    return () => window.clearTimeout(timer)
  }, [committedQuery])

  React.useEffect(() => {
    if (query && queryStartedAtRef.current === null) queryStartedAtRef.current = Date.now()
    if (!query) queryStartedAtRef.current = null
  }, [query])

  // Server-side patient search (Breakpoint II): debounced query
  // keyed reads — React Query aborts/supersedes stale requests, so
  // rapid typing never shows stale results. No client index cap.
  const patientSearchQuery = useQuery({
    queryKey: ["command-palette", "patient-search", identity, debouncedQuery],
    queryFn: ({ signal }) => loadPalettePatientSearch(debouncedQuery, signal),
    enabled: open && canViewPatients && isSupabaseConfigured && debouncedQuery.trim().length >= 1,
    ...patientsListPolicy,
  })

  const hits: ScoredPatientHit[] = React.useMemo(() => {
    if (!debouncedQuery || debouncedQuery !== committedQuery) return []
    const rows = patientSearchQuery.data ?? []
    return scorePaletteServerHits(rows, committedQuery)
  }, [patientSearchQuery.data, debouncedQuery, committedQuery])

  const todayQuery = useQuery({
    queryKey: ["command-palette", "today-appointments", identity],
    queryFn: ({ signal }) => loadTodayPaletteAppointments(signal),
    enabled: open && canViewAppointments && isSupabaseConfigured && !committedQuery,
    staleTime: 60_000,
  })

  const clinicalQuery = useQuery({
    queryKey: ["command-palette", "clinical", identity, debouncedQuery],
    queryFn: ({ signal }) => searchClinicalText(debouncedQuery, signal),
    enabled:
      open &&
      canViewPatients &&
      isSupabaseConfigured &&
      debouncedQuery.trim().length >= 3,
    ...patientsListPolicy,
  })

  const appointmentsQuery = useQuery({
    queryKey: ["command-palette", "appointments", identity, debouncedQuery] as const,
    queryFn: () => searchAppointmentsForPalette(debouncedQuery),
    enabled: open && canViewAppointments && isSupabaseConfigured && debouncedQuery.trim().length >= 2,
    ...patientsListPolicy,
  })

  const currentPatientMatch = location.pathname.match(/^\/patients\/([^/]+)(?:\/edit)?$/)
  const currentPatientId =
    currentPatientMatch && currentPatientMatch[1] !== "new" ? currentPatientMatch[1] : null
  const currentPatientQuery = useQuery({
    queryKey: patientsKeys.record(identity, currentPatientId ?? ""),
    queryFn: () => loadPatient(currentPatientId as string),
    enabled: open && canViewPatients && isSupabaseConfigured && !!currentPatientId,
    ...patientRecordPolicy,
  })
  const currentPatient = currentPatientQuery.data?.patient

  // Server-backed groups belong to the debounced query; while typing, the
  // previous query's clinical/appointment rows are already obsolete.
  const serverSettled = debouncedQuery === committedQuery
  const clinicalRows = serverSettled ? (clinicalQuery.data ?? []) : []
  const appointmentRows = serverSettled ? (appointmentsQuery.data ?? []) : []
  const todayRows = !committedQuery ? (todayQuery.data ?? []) : []
  const recentPatients =
    authState.status === "ready" && !committedQuery ? getRecentPatients(authState.userId) : []

  const error = patientSearchQuery.isError
    ? "Could not search. Check your connection — commands below still work."
    : null


  const coarsePointer = React.useMemo(
    () =>
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(pointer: coarse)").matches,
    [],
  )

  const authorizedActions = React.useMemo(
    () =>
      filterCommands(
        PALETTE_COMMANDS.filter(
          (cmd) =>
            cmd.group === "actions" &&
            (!cmd.capability || can(cmd.capability)) &&
            // Sidebar toggling is a desktop affordance; hide it on touch.
            !(cmd.id === "toggle-sidebar" && coarsePointer),
        ),
        query,
      ),
    [can, coarsePointer, query],
  )

  const authorizedNav = React.useMemo(
    () =>
      filterCommands(
        PALETTE_COMMANDS.filter(
          (cmd) =>
            cmd.group === "navigation" && (!cmd.capability || can(cmd.capability)),
        ),
        query,
      ),
    [can, query],
  )

  const isMac = React.useMemo(
    () =>
      typeof navigator !== "undefined" &&
      /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent),
    [],
  )

  const selectDestination = (href: string) => {
    onOpenChange(false)
    navigate(href)
  }

  const selectPatient = (patient: QuickPatientResult, rank = -1) => {
    if (authState.status === "ready") {
      recordRecentPatient(authState.userId, patient)
      recordPaletteSelection(userId, {
        len: committedQuery.length,
        rank,
        ms: queryStartedAtRef.current ? Date.now() - queryStartedAtRef.current : 0,
      })
    }
    onOpenChange(false)
    navigate(`/patients/${patient.id}`)
  }

  const selectHit = (hit: ScoredPatientHit, rank: number) => {
    // Homonym guard: when the top two results are near-equal matches with
    // the same folded name, the first activation only focuses the row
    // (highlighting the ambiguity); a second activation opens it. A
    // wrong-patient open is the expensive failure mode here.
    if (isAmbiguousTopPair(hits) && rank <= 1 && pendingConfirmId !== hit.doc.id) {
      setPendingConfirm({ id: hit.doc.id, query: committedQuery })
      setSelectedValue(`patient-${hit.doc.id}`)
      return
    }
    selectPatient(
      {
        id: hit.doc.id,
        op_number: hit.doc.op,
        full_name: hit.doc.name,
        phone: hit.doc.phone10 || null,
      },
      rank,
    )
  }

  const selectAppointment = (appointmentId: string, date: string) => {
    try {
      window.sessionStorage.setItem(`dentallife:calendar-date:${userId}`, date)
    } catch {
      // Ignore storage access errors; calendar still opens at today.
    }
    onOpenChange(false)
    navigate("/calendar")
    void appointmentId
  }

  const onActionCommand = (action: PaletteAction) => {
    onOpenChange(false)
    if (action === "toggle-sidebar") {
      window.dispatchEvent(new CustomEvent("dentallife:toggle-sidebar"))
    } else if (action === "focus-directory-search") {
      window.setTimeout(() => {
        document.getElementById("patients-search-input")?.focus()
      }, 50)
    } else if (action === "replay-tour") {
      onReplayTour?.()
    }
  }

  const onCommandSelect = (cmd: PaletteCommand) => {
    if (cmd.action) onActionCommand(cmd.action)
    else if (cmd.href) selectDestination(cmd.href)
  }

  const showContextual = Boolean(currentPatientId && currentPatient)
  const firstName = currentPatient?.full_name.split(" ")[0]
  const hasAnyResults =
    hits.length > 0 ||
    clinicalRows.length > 0 ||
    todayRows.length > 0 ||
    appointmentRows.length > 0 ||
    authorizedActions.length > 0 ||
    authorizedNav.length > 0 ||
    recentPatients.length > 0 ||
    showContextual
  const remoteSearching =
    !serverSettled ||
    clinicalQuery.isFetching ||
    appointmentsQuery.isFetching ||
    (patientSearchQuery.isFetching && committedQuery.length > 0)

  const availableValues = [
    ...(showContextual && currentPatient
      ? [
          `current-view-${currentPatient.id}`,
          ...(can("patients.manage")
            ? [`current-start-visit-${currentPatient.id}`, `current-edit-${currentPatient.id}`]
            : []),
          ...(currentPatient.phone ? [`current-call-${currentPatient.id}`] : []),
          ...(currentPatient.email ? [`current-email-${currentPatient.id}`] : []),
        ]
      : []),
    ...todayRows.map((a) => `appointment-${a.id}`),
    ...recentPatients.map((p) => `recent-${p.id}`),
    ...hits.map((h) => `patient-${h.doc.id}`),
    ...clinicalRows.map((c, i) => `clinical-${c.patient_id}-${i}`),
    ...appointmentRows.map((a) => `appointment-${a.id}`),
    ...(location.pathname === "/patients" && canViewPatients ? ["focus-directory-search"] : []),
    ...authorizedActions.map((c) => `command-${c.id}`),
    ...authorizedNav.map((c) => `nav-${c.id}`),
  ]
  // Selection stability: keep the user's row while it still exists.
  const stableValue =
    selectedValue && availableValues.includes(selectedValue) ? selectedValue : undefined

  return (
    <CommandDialog
      mobileSheet
      shouldFilter={false}
      value={stableValue}
      onValueChange={setSelectedValue}
      open={open}
      onOpenChange={onOpenChange}
      title="Command palette"
      description="Search patients, appointments, commands, or clinical notes"
      className="sm:max-w-xl"
    >
      <CommandInput
        placeholder="Search patients, appointments, or commands…"
        value={query}
        onValueChange={setQuery}
        onCompositionStart={() => setComposing(true)}
        onCompositionEnd={(e) => {
          setComposing(false)
          setLastCommittedQuery(e.currentTarget.value.trim())
        }}
        aria-label="Search patients, appointments, or commands"
      />
      <CommandList>
        {error && (
          <p role="alert" className="px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}
        {pendingConfirmId && (
          <p role="status" className="px-3 py-1.5 text-xs text-warning-text">
            Two patients match this name — select the right record to open it.
          </p>
        )}

        {showContextual && currentPatient && (
          <CommandGroup heading={`Current patient · ${currentPatient.full_name}`}>
            <CommandItem
              value={`current-view-${currentPatient.id}`}
              onSelect={() => selectDestination(`/patients/${currentPatient.id}`)}
            >
              <DicebearAvatar id={currentPatient.id} name={currentPatient.full_name} className="mr-2 size-6 shrink-0" />
              <span>View record</span>
              <span className="ml-auto text-xs tabular-nums text-text-muted">
                {currentPatient.op_number}
              </span>
            </CommandItem>
            {can("patients.manage") && (
              <CommandItem
                value={`current-start-visit-${currentPatient.id}`}
                onSelect={() => {
                  onOpenChange(false)
                  window.dispatchEvent(
                    new CustomEvent("dentallife:start-visit", {
                      detail: { patientId: currentPatient.id },
                    }),
                  )
                }}
              >
                <Stethoscope className="mr-2 size-4 text-text-muted" aria-hidden={true} />
                <span>New visit</span>
                <span className="ml-auto text-xs text-text-muted">Independent consultation</span>
              </CommandItem>
            )}
            {can("patients.manage") && (
              <CommandItem
                value={`current-edit-${currentPatient.id}`}
                onSelect={() => selectDestination(`/patients/${currentPatient.id}/edit`)}
              >
                <Pencil className="mr-2 size-4 text-text-muted" aria-hidden={true} />
                <span>Edit details</span>
              </CommandItem>
            )}
            {currentPatient.phone && (
              <CommandItem
                value={`current-call-${currentPatient.id}`}
                onSelect={() => {
                  onOpenChange(false)
                  window.location.href = `tel:${currentPatient.phone?.replace(/[^+\d]/g, "")}`
                }}
              >
                <Phone className="mr-2 size-4 text-text-muted" aria-hidden={true} />
                <span>Call {firstName}</span>
              </CommandItem>
            )}
            {currentPatient.email && (
              <CommandItem
                value={`current-email-${currentPatient.id}`}
                onSelect={() => {
                  onOpenChange(false)
                  window.location.href = `mailto:${currentPatient.email}`
                }}
              >
                <Mail className="mr-2 size-4 text-text-muted" aria-hidden={true} />
                <span>Email {firstName}</span>
              </CommandItem>
            )}
          </CommandGroup>
        )}

        {!committedQuery && todayRows.length > 0 && (
          <CommandGroup heading="Today's appointments">
            {todayRows.map((appt) => (
              <CommandItem
                key={`today-appt-${appt.id}`}
                value={`appointment-${appt.id}`}
                onSelect={() => selectAppointment(appt.id, appt.date)}
              >
                <CalendarDays className="mr-2 size-4 text-text-muted" aria-hidden={true} />
                <span className="truncate font-medium">{appt.patient_name}</span>
                {appt.reason && (
                  <span className="ml-2 hidden text-xs text-text-muted sm:inline">{appt.reason}</span>
                )}
                <span className="ml-auto text-xs whitespace-nowrap tabular-nums text-text-muted">
                  {formatKolkataDateTime(appt.start_at)}
                </span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}

        {recentPatients.length > 0 && (
          <CommandGroup heading="Recent patients">
            {recentPatients.map((p) => (
              <CommandItem
                key={`recent-${p.id}`}
                value={`recent-${p.id}`}
                onSelect={() => selectPatient(p)}
              >
                <DicebearAvatar id={p.id} name={p.full_name} className="mr-2 size-6 shrink-0" />
                <span className="truncate font-medium">{p.full_name}</span>
                <span className="ml-auto text-xs tabular-nums text-text-muted">
                  {p.op_number}
                </span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}

        {hits.length > 0 && (
          <CommandGroup heading="Matching patients">
            {hits.map((hit, rank) => (
              <CommandItem
                key={hit.doc.id}
                value={`patient-${hit.doc.id}`}
                className="min-h-11"
                onSelect={() => selectHit(hit, rank)}
              >
                <DicebearAvatar id={hit.doc.id} name={hit.doc.name} className="mr-2 size-7 shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate font-medium">
                      <Highlighted text={hit.doc.name} query={committedQuery} />
                    </span>
                    {hit.doc.archived && <Badge variant="secondary">Archived</Badge>}
                  </span>
                  <span className="block truncate text-xs tabular-nums text-text-muted">
                    <Highlighted text={hit.doc.secondaryLine} query={committedQuery} />
                  </span>
                </span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}

        {clinicalRows.length > 0 && (
          <CommandGroup heading="Visits & treatments">
            {clinicalRows.map((hitRow, i) => (
              <CommandItem
                key={`clinical-${hitRow.patient_id}-${i}`}
                value={`clinical-${hitRow.patient_id}-${i}`}
                className="min-h-11"
                onSelect={() =>
                  selectPatient(
                    {
                      id: hitRow.patient_id,
                      op_number: hitRow.op_number,
                      full_name: hitRow.patient_name,
                      phone: null,
                    },
                    -1,
                  )
                }
              >
                <Stethoscope className="mr-2 size-4 shrink-0 text-text-muted" aria-hidden={true} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">
                    <Highlighted text={hitRow.patient_name} query={committedQuery} />
                  </span>
                  <span className="block truncate text-xs text-text-muted">
                    {hitRow.source}: {hitRow.snippet}
                  </span>
                </span>
                <span className="ml-auto text-xs tabular-nums text-text-muted">{hitRow.op_number}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}

        {appointmentRows.length > 0 && (
          <CommandGroup heading="Appointments">
            {appointmentRows.map((appt) => (
              <CommandItem
                key={`appt-${appt.id}`}
                value={`appointment-${appt.id}`}
                onSelect={() => selectAppointment(appt.id, appt.date)}
              >
                <CalendarDays className="mr-2 size-4 text-text-muted" aria-hidden={true} />
                <span className="truncate font-medium">
                  <Highlighted text={appt.patient_name} query={debouncedQuery} />
                </span>
                <span className="ml-2 hidden text-xs text-text-muted sm:inline">
                  {appt.reason}
                </span>
                <span className="ml-auto text-xs whitespace-nowrap tabular-nums text-text-muted">
                  {formatKolkataDateTime(appt.start_at)}
                </span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}

        {location.pathname === "/patients" && canViewPatients && (
          <CommandGroup heading="This workspace">
            <CommandItem
              value="focus-directory-search"
              onSelect={() => onActionCommand("focus-directory-search")}
            >
              <Search className="mr-2 size-4 text-text-muted" aria-hidden={true} />
              <span>Focus patient search</span>
              <span className="ml-auto">
                <Kbd>/</Kbd>
              </span>
            </CommandItem>
          </CommandGroup>
        )}

        {authorizedActions.length > 0 && (
          <>
            <CommandSeparator />
            <CommandGroup heading="Quick actions">
              {authorizedActions.map((cmd) => (
                <CommandItem
                  key={cmd.id}
                  value={`command-${cmd.id}`}
                  onSelect={() => onCommandSelect(cmd)}
                >
                  <cmd.icon className="mr-2 size-4 text-text-muted" aria-hidden={true} />
                  <span>
                    <Highlighted text={cmd.label} query={query} />
                  </span>
                  {cmd.shortcut && (
                    <span className="ml-auto">
                      <Kbd>{isMac ? `⌘${cmd.shortcut}` : `Ctrl+${cmd.shortcut}`}</Kbd>
                    </span>
                  )}
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        )}

        {authorizedNav.length > 0 && (
          <>
            <CommandSeparator />
            <CommandGroup heading="Navigation">
              {authorizedNav.map((cmd) => (
                <CommandItem
                  key={cmd.id}
                  value={`nav-${cmd.id}`}
                  onSelect={() => onCommandSelect(cmd)}
                >
                  <cmd.icon className="mr-2 size-4 text-text-muted" aria-hidden={true} />
                  <span>
                    <Highlighted text={cmd.label} query={query} />
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        )}

        {query.trim() && !hasAnyResults && (
          <div className="px-3 py-6 text-center">
            {remoteSearching ? (
              <span className="inline-flex items-center gap-2 text-sm text-text-muted">
                <Spinner className="size-3.5" aria-hidden="true" />
                Searching…
              </span>
            ) : (
              <p className="text-sm text-text-muted">No matches for “{query.trim()}”</p>
            )}
          </div>
        )}
        {remoteSearching && hasAnyResults && (
          <p className="flex items-center gap-2 px-3 py-1.5 text-xs text-text-muted">
            <Spinner className="size-3" aria-hidden="true" />
            Searching…
          </p>
        )}
      </CommandList>
      <div className="hidden items-center gap-4 border-t border-border px-3 py-2 text-xs text-text-muted sm:flex">
        <span className="inline-flex items-center gap-1.5">
          <Kbd>↑↓</Kbd> Navigate
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Kbd>↵</Kbd> Open
        </span>
        <span className="ml-auto inline-flex items-center gap-1.5">
          <Kbd>{isMac ? "⌘K" : "Ctrl+K"}</Kbd> Toggle
        </span>
      </div>
    </CommandDialog>
  )
}
