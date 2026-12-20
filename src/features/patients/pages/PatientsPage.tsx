import * as React from "react"
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CalendarDays,
  CalendarPlus,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Columns3,
  Copy,
  Ellipsis,
  Eye,
  Pencil,
  Phone,
  Plus,
  Search,
  SlidersHorizontal,
  Stethoscope,
  UserPlus,
  Users,
  X,
} from "lucide-react"
import { Link, useNavigate } from "react-router"
import { Button } from "@/shared/ui/primitives/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/primitives/dialog"
import { useShellHeader } from "@/shared/ui/shell"
import { Alert, AlertDescription } from "@/shared/ui/primitives/alert"
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuLabel,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/shared/ui/composites"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/shared/ui/primitives/empty"
import { Input } from "@/shared/ui/primitives/input"
import { Kbd } from "@/shared/ui/primitives/kbd"
import { Skeleton } from "@/shared/ui/primitives/skeleton"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/ui/primitives/select"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/ui/primitives/table"
import { formatDateIN, formatKolkataDateTime, getTodayInKolkata, isoToKolkataParts } from "@/shared/lib/date"
import { cn } from "@/shared/lib/utils"
import { DicebearAvatar } from "@/shared/ui/primitives/dicebear-avatar"
import { notifySuccess } from "@/shared/lib/toast"
import { ageInYears, patientAgeLabel, SEX_OPTIONS } from "../model/demographics"
import {
  loadActiveTreatmentPatientIds,
  loadPastDuePatientIds,
  loadPatientDirectoryExtras,
  loadPatientDirectoryStats,
  loadPatientIdsWithVisitBetween,
  loadPatientIdsWithoutVisits,
  loadUpcomingPatientIds,
  rankPatientSearchResults,
  searchPatients,
} from "@/features/patients/api/patient-search"
import { loadPatient } from "../api/patients"
import { DateInputWithPicker } from "../components/DateInputWithPicker"
import { AppointmentDialog, type AppointmentPatientOption } from "@/features/appointments"
import { patientsKeys, patientsListPolicy, patientRecordPolicy } from "@/features/patients/api/query-keys"
import { useAuth } from "@/features/auth"
import { loadPatientVisitRecords, visitsKeys, visitsPolicy } from "@/features/clinical-records"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { ANONYMOUS_IDENTITY } from "@/shared/lib/query-identity"
import { patientSearchContext, type PatientDirectoryState } from "../model/search-context"
import {
  PATIENT_DIRECTORY_COLUMNS,
  getWorkspacePreferences,
  setWorkspacePreference,
  setWorkspacePreferences,
  useWorkspacePreferences,
} from "@/shared/lib/preferences"
import { isSupabaseConfigured } from "@/shared/config/env"
import { reportTelemetryEvent } from "@/shared/lib/telemetry-emit"

export interface PatientListRow {
  id: string
  op_number: string
  full_name: string
  date_of_birth: string | null
  legacy_age_years: number | null
  legacy_age_recorded_at: string | null
  sex: string | null
  phone: string | null
  phone_secondary: string | null
  created_at: string
  updated_at: string
  last_visit_at?: string | null
  next_start_at?: string | null
  next_reason?: string | null
  past_due_start_at?: string | null
  past_due_count?: number
  has_active_treatment?: boolean
  active_treatment_type?: string | null
}

type QuickFilter = PatientDirectoryState["quickFilter"]
type SortColumn =
  | "updated_at"
  | "full_name"
  | "op_number"
  | "created_at"
  | "last_visit_at"
  | "next_start_at"

/**
 * One authoritative directory-query state (V2): search, quick view,
 * advanced filters, sort and pagination derive from this object only.
 * Draft filter edits live in the Filters popover until Apply.
 */
interface DirectoryQueryState {
  query: string
  debouncedQuery: string
  quickFilter: QuickFilter
  sex: string
  regFrom: string
  regTo: string
  ageMin: string
  ageMax: string
  lastVisitFrom: string
  lastVisitTo: string
  pastDueOnly: boolean
  noVisitsOnly: boolean
  sortColumn: SortColumn
  sortDir: "asc" | "desc"
  page: number
  pageSize: number
}

type AdvancedFilters = Pick<
  DirectoryQueryState,
  | "sex"
  | "regFrom"
  | "regTo"
  | "ageMin"
  | "ageMax"
  | "lastVisitFrom"
  | "lastVisitTo"
  | "pastDueOnly"
  | "noVisitsOnly"
>

const EMPTY_ADVANCED: AdvancedFilters = {
  sex: "any",
  regFrom: "",
  regTo: "",
  ageMin: "",
  ageMax: "",
  lastVisitFrom: "",
  lastVisitTo: "",
  pastDueOnly: false,
  noVisitsOnly: false,
}

function countAdvanced(f: AdvancedFilters): number {
  return (
    (f.sex !== "any" ? 1 : 0) +
    (f.regFrom ? 1 : 0) +
    (f.regTo ? 1 : 0) +
    (f.ageMin.trim() ? 1 : 0) +
    (f.ageMax.trim() ? 1 : 0) +
    (f.lastVisitFrom ? 1 : 0) +
    (f.lastVisitTo ? 1 : 0) +
    (f.pastDueOnly ? 1 : 0) +
    (f.noVisitsOnly ? 1 : 0)
  )
}

function PatientAvatar({ id, name, className }: { id: string; name: string; className?: string }) {
  return <DicebearAvatar id={id} name={name} className={className} />
}

function relativeDayLabel(dateKey: string, todayKey: string): string | null {
  const toMs = (key: string) => {
    const [y, m, d] = key.split("-").map(Number)
    return Date.UTC(y, m - 1, d)
  }
  const diff = Math.round((toMs(todayKey) - toMs(dateKey)) / 86_400_000)
  if (diff < 0) return null
  if (diff === 0) return "Today"
  if (diff === 1) return "Yesterday"
  if (diff < 7) return `${diff} days ago`
  if (diff < 30) {
    const weeks = Math.floor(diff / 7)
    return `${weeks} week${weeks === 1 ? "" : "s"} ago`
  }
  const months = Math.floor(diff / 30)
  return `${months} month${months === 1 ? "" : "s"} ago`
}

function ageYearsOf(row: PatientListRow, today: string): number | null {
  if (row.date_of_birth) return ageInYears(row.date_of_birth, today)
  return row.legacy_age_years
}

const SORT_OPTIONS: { column: SortColumn; dir: "asc" | "desc"; label: string }[] = [
  { column: "updated_at", dir: "desc", label: "Recently updated" },
  { column: "full_name", dir: "asc", label: "Name (A–Z)" },
  { column: "full_name", dir: "desc", label: "Name (Z–A)" },
  { column: "op_number", dir: "asc", label: "OP number" },
  { column: "created_at", dir: "desc", label: "Recently registered" },
  { column: "last_visit_at", dir: "desc", label: "Last visit" },
  { column: "next_start_at", dir: "asc", label: "Next appointment" },
]

const QUICK_VIEW_TITLES: Record<QuickFilter, string> = {
  all: "All patients",
  recent: "New this month",
  upcoming: "Upcoming appointments",
  active: "Active treatments",
}

export function PatientsPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { state: authState, can } = useAuth()
  const identity = React.useMemo(
    () =>
      authState.status === "ready"
        ? { userId: authState.userId, role: authState.access.role }
        : ANONYMOUS_IDENTITY,
    [authState],
  )
  // Prefetch-on-intent: hovering a row for ~120ms (or tabbing focus onto it)
  // warms only the patient record + visits queries the record page opens
  // with, under the same identity-fenced keys and policies. Files,
  // amendments, appointments and treatments stay lazy on the record page.
  // No scroll prefetching, no storage.
  const prefetchTimersRef = React.useRef(new Map<string, number>())
  const copiedOpTimerRef = React.useRef<number | null>(null)
  const authStatusRef = React.useRef(authState.status)
  React.useEffect(() => {
    authStatusRef.current = authState.status
    if (authState.status !== "ready") {
      prefetchTimersRef.current.forEach((timer) => window.clearTimeout(timer))
      prefetchTimersRef.current.clear()
    }
  }, [authState.status])
  const prefetchPatientRecord = React.useCallback(
    (patientId: string) => {
      if (authStatusRef.current !== "ready") return
      void queryClient.prefetchQuery({
        queryKey: patientsKeys.record(identity, patientId),
        queryFn: () => loadPatient(patientId),
        ...patientRecordPolicy,
      })
      void queryClient.prefetchQuery({
        queryKey: visitsKeys.patient(identity, patientId),
        queryFn: () => loadPatientVisitRecords(patientId),
        ...visitsPolicy,
      })
    },
    [identity, queryClient],
  )
  const schedulePatientPrefetch = React.useCallback(
    (patientId: string) => {
      if (authState.status !== "ready" || prefetchTimersRef.current.has(patientId)) return
      const timer = window.setTimeout(() => {
        prefetchTimersRef.current.delete(patientId)
        prefetchPatientRecord(patientId)
      }, 120)
      prefetchTimersRef.current.set(patientId, timer)
    },
    [authState.status, prefetchPatientRecord],
  )
  const cancelPatientPrefetch = React.useCallback((patientId: string) => {
    const timer = prefetchTimersRef.current.get(patientId)
    if (timer !== undefined) {
      window.clearTimeout(timer)
      prefetchTimersRef.current.delete(patientId)
    }
  }, [])
  React.useEffect(
    () => () => {
      prefetchTimersRef.current.forEach((timer) => window.clearTimeout(timer))
      prefetchTimersRef.current.clear()
      if (copiedOpTimerRef.current !== null) window.clearTimeout(copiedOpTimerRef.current)
    },
    [],
  )
  const searchRef = React.useRef<HTMLInputElement>(null)
  const previewReturnRef = React.useRef<HTMLButtonElement | null>(null)
  const initial = React.useMemo(() => patientSearchContext.getState(), [])
  const [dir, setDirState] = React.useState<DirectoryQueryState>(() => ({
    query: initial.query,
    debouncedQuery: initial.query,
    quickFilter: initial.quickFilter,
    sex: initial.sex,
    regFrom: initial.regFrom,
    regTo: initial.regTo,
    ageMin: initial.ageMin,
    ageMax: initial.ageMax,
    lastVisitFrom: initial.lastVisitFrom,
    lastVisitTo: initial.lastVisitTo,
    pastDueOnly: initial.pastDueOnly,
    noVisitsOnly: initial.noVisitsOnly,
    sortColumn: (getWorkspacePreferences().patientSortColumn as SortColumn) || "updated_at",
    sortDir: getWorkspacePreferences().patientSortDir,
    page: initial.page,
    pageSize: getWorkspacePreferences().patientPageSize || 25,
  }))
  const updateDir = React.useCallback((patch: Partial<DirectoryQueryState>, resetPage = false) => {
    setDirState((prev) => ({ ...prev, ...patch, ...(resetPage ? { page: 0 } : {}) }))
  }, [])

  const workspace = useWorkspacePreferences()
  const hiddenCols = workspace.patientHiddenCols
  const density = workspace.density
  const [previewId, setPreviewId] = React.useState<string | null>(null)
  const [bookPatient, setBookPatient] = React.useState<AppointmentPatientOption | null>(null)
  const [bookOpen, setBookOpen] = React.useState(false)
  const [copiedOpId, setCopiedOpId] = React.useState<string | null>(null)
  const [filtersOpen, setFiltersOpen] = React.useState(false)
  const [mobileFiltersOpen, setMobileFiltersOpen] = React.useState(false)
  const [mobileSortOpen, setMobileSortOpen] = React.useState(false)
  const [draftFilters, setDraftFilters] = React.useState<AdvancedFilters>(EMPTY_ADVANCED)

  const today = getTodayInKolkata()
  const monthStartIso = `${today.slice(0, 8)}01T00:00:00+05:30`

  // Persist directory defaults (sort/page size) through the shared workspace
  // store so Profile defaults and this table never diverge.
  React.useEffect(() => {
    setWorkspacePreferences({ patientSortColumn: dir.sortColumn, patientSortDir: dir.sortDir })
  }, [dir.sortColumn, dir.sortDir])
  React.useEffect(() => {
    setWorkspacePreferences({ patientPageSize: dir.pageSize })
  }, [dir.pageSize])

  // Session context (never URL/storage): restore list state on back-nav.
  React.useEffect(() => {
    patientSearchContext.setState({
      query: dir.query,
      quickFilter: dir.quickFilter,
      sex: dir.sex,
      regFrom: dir.regFrom,
      regTo: dir.regTo,
      ageMin: dir.ageMin,
      ageMax: dir.ageMax,
      lastVisitFrom: dir.lastVisitFrom,
      lastVisitTo: dir.lastVisitTo,
      pastDueOnly: dir.pastDueOnly,
      noVisitsOnly: dir.noVisitsOnly,
      sortColumn: dir.sortColumn,
      sortDir: dir.sortDir,
      page: dir.page,
      pageSize: dir.pageSize,
    })
  }, [dir])

  // Debounced search: 250ms, pagination reset, stale keys never render
  // (React Query keyed by debouncedQuery + placeholderData).
  React.useEffect(() => {
    const q = dir.query.trim()
    if (q === dir.debouncedQuery) return
    const timer = window.setTimeout(() => {
      setDirState((prev) => ({ ...prev, debouncedQuery: q, page: 0 }))
    }, 250)
    return () => window.clearTimeout(timer)
  }, [dir.query, dir.debouncedQuery])

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === "/" &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        document.activeElement?.tagName !== "INPUT" &&
        document.activeElement?.tagName !== "TEXTAREA"
      ) {
        e.preventDefault()
        searchRef.current?.focus()
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [])

  const statsQuery = useQuery({
    queryKey: ["patients-directory-stats", identity, monthStartIso] as const,
    queryFn: () => {
      if (!isSupabaseConfigured) throw new Error("Database client is not configured.")
      return loadPatientDirectoryStats(monthStartIso)
    },
    enabled: authState.status === "ready",
    ...patientsListPolicy,
  })

  const advanced: AdvancedFilters = {
    sex: dir.sex,
    regFrom: dir.regFrom,
    regTo: dir.regTo,
    ageMin: dir.ageMin,
    ageMax: dir.ageMax,
    lastVisitFrom: dir.lastVisitFrom,
    lastVisitTo: dir.lastVisitTo,
    pastDueOnly: dir.pastDueOnly,
    noVisitsOnly: dir.noVisitsOnly,
  }
  const advancedCount = countAdvanced(advanced)
  const ageFilterActive = dir.ageMin.trim() !== "" || dir.ageMax.trim() !== ""
  const extrasSortActive = dir.sortColumn === "last_visit_at" || dir.sortColumn === "next_start_at"
  const searchActive = dir.debouncedQuery !== ""
  // Bounded client-window modes: age filtering, extras sorting and ranked
  // search operate over a fetched candidate window (200) instead of the
  // whole dataset; everything else paginates server-side.
  const clientWindow = extrasSortActive || ageFilterActive || searchActive
  const fetchLimit = clientWindow ? 200 : dir.pageSize
  const fetchOffset = clientWindow ? 0 : dir.page * dir.pageSize

  const patientsQuery = useQuery({
    queryKey: [
      ...patientsKeys.list(identity, dir.debouncedQuery, fetchLimit),
      dir.quickFilter,
      dir.sex,
      dir.regFrom,
      dir.regTo,
      dir.sortColumn,
      dir.sortDir,
      fetchOffset,
      dir.ageMin,
      dir.ageMax,
      dir.lastVisitFrom,
      dir.lastVisitTo,
      dir.pastDueOnly,
      dir.noVisitsOnly,
    ] as const,
    queryFn: async () => {
      if (!isSupabaseConfigured) throw new Error("Database client is not configured.")
      // Membership lists compose with AND semantics across categories.
      const listRequests: Promise<string[]>[] = []
      if (dir.quickFilter === "upcoming") listRequests.push(loadUpcomingPatientIds())
      if (dir.quickFilter === "active") listRequests.push(loadActiveTreatmentPatientIds())
      if (dir.pastDueOnly) listRequests.push(loadPastDuePatientIds())
      if (dir.lastVisitFrom || dir.lastVisitTo) {
        listRequests.push(
          loadPatientIdsWithVisitBetween(
            dir.lastVisitFrom ? `${dir.lastVisitFrom}T00:00:00+05:30` : new Date(0).toISOString(),
            dir.lastVisitTo ? `${dir.lastVisitTo}T23:59:59.999+05:30` : new Date().toISOString(),
          ),
        )
      }
      if (dir.noVisitsOnly) listRequests.push(loadPatientIdsWithoutVisits())
      let idIn: string[] | undefined
      if (listRequests.length > 0) {
        const lists = await Promise.all(listRequests)
        idIn = lists.reduce<string[]>((acc, list) => acc.filter((id) => list.includes(id)), lists[0])
      }
      const createdAfterRaw = dir.regFrom ? `${dir.regFrom}T00:00:00+05:30` : undefined
      const recentAfter = `${today.slice(0, 8)}01T00:00:00+05:30`
      const createdAfter =
        dir.quickFilter === "recent"
          ? [createdAfterRaw, recentAfter].filter(Boolean).sort().at(-1)
          : createdAfterRaw
      const serverSort = ["full_name", "op_number", "created_at", "updated_at"].includes(dir.sortColumn)
        ? { column: dir.sortColumn, ascending: dir.sortDir === "asc" }
        : undefined
      const result = await searchPatients<PatientListRow>({
        query: dir.debouncedQuery,
        limit: fetchLimit,
        offset: fetchOffset,
        sort: serverSort,
        createdAfter,
        createdBefore: dir.regTo ? `${dir.regTo}T23:59:59.999+05:30` : undefined,
        sex: dir.sex !== "any" ? dir.sex : undefined,
        idIn,
      })
      if (result.rows.length === 0) return { ...result, rows: [] as PatientListRow[] }
      const extras = await loadPatientDirectoryExtras(result.rows.map((r) => r.id))
      const merged = result.rows.map((row) => ({
        ...row,
        ...(extras.get(row.id) ?? {
          last_visit_at: null,
          next_start_at: null,
          next_reason: null,
          past_due_start_at: null,
          past_due_count: 0,
          has_active_treatment: false,
          active_treatment_type: null,
        }),
      }))
      if (!clientWindow) return { ...result, rows: merged }
      let processed = merged
      if (ageFilterActive) {
        const min = dir.ageMin.trim() === "" ? null : Number(dir.ageMin)
        const max = dir.ageMax.trim() === "" ? null : Number(dir.ageMax)
        processed = processed.filter((row) => {
          const age = ageYearsOf(row, today)
          if (age === null) return false
          if (min !== null && age < min) return false
          if (max !== null && age > max) return false
          return true
        })
      }
      if (extrasSortActive) {
        const key = dir.sortColumn as "last_visit_at" | "next_start_at"
        processed = [...processed].sort((a, b) => {
          const av = a[key] ?? (dir.sortDir === "asc" ? "9999" : "")
          const bv = b[key] ?? (dir.sortDir === "asc" ? "9999" : "")
          return dir.sortDir === "asc" ? av.localeCompare(bv) : bv.localeCompare(av)
        })
      } else if (searchActive) {
        processed = rankPatientSearchResults(processed, dir.debouncedQuery)
      }
      const totalCount = processed.length
      return {
        rows: processed.slice(dir.page * dir.pageSize, dir.page * dir.pageSize + dir.pageSize),
        hasMore: dir.page * dir.pageSize + dir.pageSize < totalCount,
        totalCount,
      }
    },
    enabled: authState.status === "ready",
    placeholderData: (previous) => previous,
    ...patientsListPolicy,
  })

  const patients = patientsQuery.data?.rows ?? []

  // Analytics: one search-performed event per settled directory
  // search, bucketed by result count (never the term itself).
  const lastSearchEventRef = React.useRef<string | null>(null)
  React.useEffect(() => {
    const q = dir.debouncedQuery
    const data = patientsQuery.data
    if (!q || !data) return
    const total = data.totalCount ?? 0
    const bucket =
      total <= 0 ? "zero" : total <= 10 ? "1_to_10" : "11_plus"
    const key = `${q}|${bucket}`
    if (lastSearchEventRef.current === key) return
    lastSearchEventRef.current = key
    reportTelemetryEvent("patient_search_performed", {
      result_bucket: bucket,
      source: "directory",
    })
  }, [dir.debouncedQuery, patientsQuery.data])
  // Rows that unmount mid-dwell (filter/page change) never fire pointer-leave
  // or blur, so cancel their dwell timers here instead of letting them fire
  // prefetches for patients no longer on screen.
  const patientIdsKey = patients.map((row) => row.id).join("\u0000")
  React.useEffect(() => {
    if (prefetchTimersRef.current.size === 0) return
    const visibleIds = new Set(patientIdsKey ? patientIdsKey.split("\u0000") : [])
    prefetchTimersRef.current.forEach((timer, patientId) => {
      if (!visibleIds.has(patientId)) {
        window.clearTimeout(timer)
        prefetchTimersRef.current.delete(patientId)
      }
    })
  }, [patientIdsKey])
  const totalCount = patientsQuery.data?.totalCount ?? patients.length
  const pageCount = Math.max(1, Math.ceil(totalCount / dir.pageSize))
  const loading = patientsQuery.isPending || patientsQuery.isFetching
  // Skeletons only while the first page is genuinely unavailable; with
  // placeholderData a background refetch keeps the previous rows on screen.
  const initialLoading = patientsQuery.isPending && patientsQuery.data === undefined
  const error = patientsQuery.isError
    ? "Could not load patients. Check your connection and try again."
    : null
  const fetchPatients = () => {
    void patientsQuery.refetch()
  }

  const previewQuery = useQuery({
    queryKey: patientsKeys.record(identity, previewId ?? ""),
    queryFn: () => loadPatient(previewId as string),
    enabled: Boolean(previewId) && authState.status === "ready",
    ...patientRecordPolicy,
  })
  const previewPatient = previewId
    ? (patients.find((row) => row.id === previewId) ?? null)
    : null
  const previewRecord = previewQuery.data?.patient

  const closePreview = React.useCallback(() => {
    setPreviewId(null)
    window.requestAnimationFrame(() => previewReturnRef.current?.focus())
  }, [])

  React.useEffect(() => {
    if (!previewId) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") closePreview()
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [previewId, closePreview])

  const handleNewFromEmpty = () => {
    navigate("/patients/new", {
      state: { prefillQuery: dir.query.trim() },
    })
  }

  const onListKeyDown = React.useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return
      const links = Array.from(
        e.currentTarget.querySelectorAll<HTMLAnchorElement>("[data-patient-link]"),
      )
      const index = links.indexOf(document.activeElement as HTMLAnchorElement)
      if (index < 0) return
      e.preventDefault()
      const next =
        e.key === "ArrowDown"
          ? Math.min(index + 1, links.length - 1)
          : Math.max(index - 1, 0)
      links[next]?.focus()
    },
    [],
  )

  const setQuick = (value: QuickFilter) => {
    if (value !== dir.quickFilter) {
      reportTelemetryEvent("patient_filter_applied", { filter: value })
    }
    updateDir({ quickFilter: value }, true)
  }

  const toggleSort = (column: SortColumn) => {
    if (dir.sortColumn === column) {
      updateDir({ sortDir: dir.sortDir === "asc" ? "desc" : "asc" }, true)
    } else {
      updateDir(
        {
          sortColumn: column,
          sortDir: column === "full_name" || column === "op_number" ? "asc" : "desc",
        },
        true,
      )
    }
  }

  const isColumnVisible = (id: string) => !hiddenCols.includes(id)
  const visibleOptionalCount = PATIENT_DIRECTORY_COLUMNS.filter((c) => isColumnVisible(c.id)).length
  const toggleColumn = (id: string) => {
    if (isColumnVisible(id) && visibleOptionalCount <= 1) return
    setWorkspacePreference(
      "patientHiddenCols",
      isColumnVisible(id) ? [...hiddenCols, id] : hiddenCols.filter((c) => c !== id),
    )
  }

  // "Clear all" on the filter chips resets advanced filters only. Search
  // text, quick view and sort are unrelated directory state with their own
  // controls (search-input clear, overview cards, Sort menu) and are kept.
  const clearAdvanced = () => updateDir({ ...EMPTY_ADVANCED }, true)

  const clearSearchAndFilters = () => {
    updateDir({ query: "", debouncedQuery: "", quickFilter: "all", ...EMPTY_ADVANCED }, true)
  }

  const activeChips: { label: string; clear: () => void }[] = [
    ...(dir.sex !== "any"
      ? [{ label: `Sex: ${dir.sex}`, clear: () => updateDir({ sex: "any" }, true) }]
      : []),
    ...(dir.regFrom || dir.regTo
      ? [
          {
            label: `Registered ${dir.regFrom ? formatDateIN(dir.regFrom) : "…"} – ${dir.regTo ? formatDateIN(dir.regTo) : "…"}`,
            clear: () => updateDir({ regFrom: "", regTo: "" }, true),
          },
        ]
      : []),
    ...(ageFilterActive
      ? [
          {
            label: `Age ${dir.ageMin.trim() || "0"}–${dir.ageMax.trim() || "∞"} years`,
            clear: () => updateDir({ ageMin: "", ageMax: "" }, true),
          },
        ]
      : []),
    ...(dir.lastVisitFrom || dir.lastVisitTo
      ? [
          {
            label: `Last visit ${dir.lastVisitFrom ? formatDateIN(dir.lastVisitFrom) : "…"} – ${dir.lastVisitTo ? formatDateIN(dir.lastVisitTo) : "…"}`,
            clear: () => updateDir({ lastVisitFrom: "", lastVisitTo: "" }, true),
          },
        ]
      : []),
    ...(dir.pastDueOnly
      ? [{ label: "Past-due appointment", clear: () => updateDir({ pastDueOnly: false }, true) }]
      : []),
    ...(dir.noVisitsOnly
      ? [{ label: "No previous visits", clear: () => updateDir({ noVisitsOnly: false }, true) }]
      : []),
  ]

  const openBooking = (row: PatientListRow) => {
    setBookPatient({
      id: row.id,
      full_name: row.full_name,
      op_number: row.op_number,
      phone: row.phone,
    })
    setPreviewId(null)
    setBookOpen(true)
  }

  const copyOp = (row: PatientListRow) => {
    void navigator.clipboard?.writeText(row.op_number).then(() => {
      setCopiedOpId(row.id)
      notifySuccess("OP number copied.")
      // Clear any previous flash timer so a stale timeout cannot clear
      // this newer confirmation early.
      if (copiedOpTimerRef.current !== null) window.clearTimeout(copiedOpTimerRef.current)
      copiedOpTimerRef.current = window.setTimeout(() => setCopiedOpId(null), 1600)
    })
  }

  const copyPhone = (phone: string) => {
    void navigator.clipboard?.writeText(phone).then(() => notifySuccess("Phone number copied."))
  }

  const hasActiveContext = searchActive || dir.quickFilter !== "all" || advancedCount > 0
  const statusText =
    error && patients.length === 0
      ? "Could not load patients."
      : initialLoading
        ? "Opening the patient directory."
        : patients.length === 0
          ? hasActiveContext
            ? "Nothing quite matches."
            : "Every patient has a story."
          : `${totalCount} matching patient${totalCount === 1 ? "" : "s"}.`

  const stats = statsQuery.data
  const overviewMetrics: {
    label: string
    value: number | undefined
    icon: React.ElementType
    iconClass: string
    selectedClass: string
    barClass: string
    filter: QuickFilter
  }[] = [
    {
      label: "All patients",
      value: stats?.total,
      icon: Users,
      iconClass: "bg-primary-soft text-primary-hover",
      selectedClass: "bg-primary-soft",
      barClass: "bg-primary",
      filter: "all",
    },
    {
      label: "New this month",
      value: stats?.newThisMonth,
      icon: UserPlus,
      iconClass: "bg-cat-teal-soft text-cat-teal",
      selectedClass: "bg-cat-teal-soft",
      barClass: "bg-cat-teal",
      filter: "recent",
    },
    {
      label: "Upcoming",
      value: stats?.upcomingPatients,
      icon: CalendarDays,
      iconClass: "bg-cat-violet-soft text-cat-violet",
      selectedClass: "bg-cat-violet-soft",
      barClass: "bg-cat-violet",
      filter: "upcoming",
    },
    {
      label: "Active treatments",
      value: stats?.activeTreatmentPatients,
      icon: ClipboardList,
      iconClass: "bg-cat-violet-soft text-cat-violet",
      selectedClass: "bg-cat-violet-soft",
      barClass: "bg-cat-violet",
      filter: "active",
    },
  ]

  const sortHeaderIcon = (column: SortColumn) => {
    if (dir.sortColumn !== column) return null
    return dir.sortDir === "asc" ? (
      <ArrowUp aria-hidden="true" className="size-3.5 text-primary" />
    ) : (
      <ArrowDown aria-hidden="true" className="size-3.5 text-primary" />
    )
  }

  const cellPad =
    density === "compact"
      ? "py-1.5"
      : density === "balanced"
        ? "py-2.5"
        : density === "spacious"
          ? "py-4"
          : "py-3"

  // The one directory search, rendered into the application header slot.
  // Inline JSX (not a component) so keystrokes never remount the input.
  const renderSearchInput = (variant: "header" | "mobile") => (
    <div className="group relative w-full" data-onboarding-target="patients.search">
      <Search
        className="pointer-events-none absolute top-1/2 left-3 size-[17px] -translate-y-1/2 text-text-muted transition-colors duration-150 group-focus-within:text-primary-hover"
        strokeWidth={2.2}
        aria-hidden="true"
      />
      <Input
        ref={variant === "header" ? searchRef : undefined}
        id={variant === "header" ? "patients-header-search" : "patients-mobile-search"}
        type="search"
        defaultValue={initial.query}
        autoFocus={variant === "header"}
        value={dir.query}
        onChange={(e) => updateDir({ query: e.target.value })}
        onKeyDown={(e) => {
          if (e.key === "Escape" && dir.query) {
            e.stopPropagation()
            updateDir({ query: "" }, true)
          }
        }}
        placeholder="Search name, OP or phone…"
        aria-label="Search patients by name, OP number or phone"
        className="h-9 rounded-lg bg-surface pl-9 pr-9 shadow-elev-1"
      />
      {dir.query ? (
        <button
          type="button"
          aria-label="Clear search"
          onClick={(e) => {
            updateDir({ query: "" }, true)
            e.currentTarget.parentElement?.querySelector<HTMLInputElement>("input")?.focus()
          }}
          className="absolute top-1/2 right-1.5 flex size-7 -translate-y-1/2 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-hover-subtle hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
        >
          <X aria-hidden="true" className="size-4" />
        </button>
      ) : variant === "header" ? (
        <Kbd
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 right-2.5 hidden -translate-y-1/2 pointer-coarse:hidden sm:block"
        >
          /
        </Kbd>
      ) : null}
    </div>
  )

  const headerConfig = React.useMemo(
    () => ({
      title: "Patients",
      headerActions: (
        <Button
          variant="primary"
          size="md"
          data-onboarding-target="patients.create"
          onClick={() => navigate("/patients/new")}
        >
          <Plus aria-hidden="true" />
          <span>New Patient</span>
        </Button>
      ),
      headerSearch: <div className="w-full max-w-[620px]">{renderSearchInput("header")}</div>,
    }),
    // renderSearchInput closes over dir.query; memo deps intentionally track it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [navigate, dir.query],
  )
  useShellHeader(headerConfig)

  const seedDraftFilters = () => {
    setDraftFilters({
      sex: dir.sex,
      regFrom: dir.regFrom,
      regTo: dir.regTo,
      ageMin: dir.ageMin,
      ageMax: dir.ageMax,
      lastVisitFrom: dir.lastVisitFrom,
      lastVisitTo: dir.lastVisitTo,
      pastDueOnly: dir.pastDueOnly,
      noVisitsOnly: dir.noVisitsOnly,
    })
  }

  const applyDraftFilters = () => {
    updateDir({ ...draftFilters }, true)
    setFiltersOpen(false)
    setMobileFiltersOpen(false)
  }

  const draftToggle = (key: "pastDueOnly" | "noVisitsOnly") => {
    setDraftFilters((prev) => ({ ...prev, [key]: !prev[key] }))
  }

  const renderFilterToggle = (key: "pastDueOnly" | "noVisitsOnly", label: string, hint: string) => {
    const checked = draftFilters[key]
    return (
      <button
        type="button"
        role="checkbox"
        aria-checked={checked}
        onClick={() => draftToggle(key)}
        className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-hover-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span
          aria-hidden="true"
          className={cn(
            "flex size-4 shrink-0 items-center justify-center rounded border",
            checked ? "border-primary bg-primary text-on-primary" : "border-border bg-surface",
          )}
        >
          {checked && <Check className="size-3" />}
        </span>
        <span>
          <span className="block text-sm">{label}</span>
          <span className="block text-xs text-text-muted">{hint}</span>
        </span>
      </button>
    )
  }

  const filtersPanel = (
        <div className="flex flex-col gap-4">
          <div className="flex items-baseline justify-between">
            <h3 className="text-sm font-semibold">Filters</h3>
            <span className="text-xs text-text-muted">
              {advancedCount > 0 ? `${advancedCount} active` : "None active"}
            </span>
          </div>
          <div>
            <label htmlFor="draft-filter-sex" className="text-[13px] font-medium">Sex</label>
            <Select
              value={draftFilters.sex}
              onValueChange={(v) => setDraftFilters((prev) => ({ ...prev, sex: v }))}
            >
              <SelectTrigger id="draft-filter-sex" className="mt-1.5 h-9 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="any">Any sex</SelectItem>
                {SEX_OPTIONS.map((option) => (
                  <SelectItem key={option} value={option}>
                    {option}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <span className="text-[13px] font-medium">Registered between</span>
            <div className="mt-1.5 grid grid-cols-2 gap-2">
              <DateInputWithPicker
                id="draft-filter-reg-from"
                value={draftFilters.regFrom}
                placeholder="From"
                onChange={(v) => setDraftFilters((prev) => ({ ...prev, regFrom: v }))}
              />
              <DateInputWithPicker
                id="draft-filter-reg-to"
                value={draftFilters.regTo}
                placeholder="To"
                onChange={(v) => setDraftFilters((prev) => ({ ...prev, regTo: v }))}
              />
            </div>
          </div>
          <div>
            <span className="text-[13px] font-medium">Age (years)</span>
            <div className="mt-1.5 grid grid-cols-2 gap-2">
              <Input
                inputMode="numeric"
                value={draftFilters.ageMin}
                onChange={(e) =>
                  setDraftFilters((prev) => ({
                    ...prev,
                    ageMin: e.target.value.replace(/[^\d]/g, ""),
                  }))
                }
                placeholder="Min"
                aria-label="Minimum age in years"
                className="h-9"
              />
              <Input
                inputMode="numeric"
                value={draftFilters.ageMax}
                onChange={(e) =>
                  setDraftFilters((prev) => ({
                    ...prev,
                    ageMax: e.target.value.replace(/[^\d]/g, ""),
                  }))
                }
                placeholder="Max"
                aria-label="Maximum age in years"
                className="h-9"
              />
            </div>
          </div>
          <div>
            <span className="text-[13px] font-medium">Last visit between</span>
            <div className="mt-1.5 grid grid-cols-2 gap-2">
              <DateInputWithPicker
                id="draft-filter-visit-from"
                value={draftFilters.lastVisitFrom}
                placeholder="From"
                onChange={(v) => setDraftFilters((prev) => ({ ...prev, lastVisitFrom: v }))}
              />
              <DateInputWithPicker
                id="draft-filter-visit-to"
                value={draftFilters.lastVisitTo}
                placeholder="To"
                onChange={(v) => setDraftFilters((prev) => ({ ...prev, lastVisitTo: v }))}
              />
            </div>
          </div>
          <div className="flex flex-col gap-1 border-t border-border-subtle pt-3">
            {renderFilterToggle("pastDueOnly", "Past-due appointment only", "Scheduled appointments already past their time")}
            {renderFilterToggle("noVisitsOnly", "No previous visits", "Patients with no recorded visit")}
          </div>
          <div className="flex items-center justify-between gap-2 border-t border-border-subtle pt-3">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-primary"
              disabled={countAdvanced(draftFilters) === 0}
              onClick={() => setDraftFilters({ ...EMPTY_ADVANCED })}
            >
              Reset
            </Button>
            <Button type="button" size="sm" onClick={applyDraftFilters}>
              Apply filters
            </Button>
          </div>
        </div>
    )

  return (
    <div className="flex min-w-0 flex-col px-4 pt-5 pb-6 sm:px-6" aria-busy={initialLoading}>
      <p role="status" aria-live="polite" className="sr-only">
        {statusText}
      </p>

      {/* Compact heading (single New Patient action lives in the app header);
          hidden on mobile where the app bar already carries the title */}
      <div className="hidden items-center gap-3 sm:flex">
        <span
          aria-hidden="true"
          className="flex size-10 items-center justify-center rounded-lg bg-primary-soft text-primary-hover"
        >
          <Users className="size-5" />
        </span>
        <div className="min-w-0">
          <h1 className="font-heading text-[22px] leading-7 font-semibold tracking-[-0.02em]">Patients</h1>
          <p className="text-sm text-text-muted">Manage patient records, appointments and clinical history.</p>
        </div>
      </div>

      {/* Overview cards double as quick-view selectors (no second filter nav) */}
      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4" role="group" aria-label="Patient overview and quick views">
        {overviewMetrics.map((metric) => {
          const Icon = metric.icon
          const isActive = dir.quickFilter === metric.filter
          return (
            <button
              key={metric.label}
              type="button"
              onClick={() => setQuick(metric.filter)}
              aria-pressed={isActive}
              className={cn(
                "relative flex items-center gap-2.5 overflow-hidden rounded-xl border border-border bg-surface px-3 py-3 text-left shadow-elev-1 transition-colors duration-[var(--motion-press)] ease-[var(--ease-out)] hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:gap-3 sm:px-4 sm:py-3.5",
                isActive && metric.selectedClass,
              )}
            >
              <span
                aria-hidden="true"
                className={`flex size-9 shrink-0 items-center justify-center rounded-lg ${metric.iconClass}`}
              >
                <Icon className="size-[18px]" />
              </span>
              <span className="min-w-0">
                <span
                  className={cn(
                    "block text-xs leading-tight",
                    isActive ? "font-semibold text-text" : "font-medium text-text-muted",
                  )}
                >
                  {metric.label}
                </span>
                <span className="block font-heading text-[22px] leading-6 font-semibold tabular-nums">
                  {metric.value == null ? "—" : metric.value.toLocaleString("en-IN")}
                </span>
              </span>
              {isActive && (
                <span aria-hidden="true" className={cn("absolute inset-x-4 bottom-0 h-0.5 rounded-full", metric.barClass)} />
              )}
            </button>
          )
        })}
      </div>

      {/* Mobile-only search row (header search slot is hidden below md) */}
      <div className="mt-4 md:hidden">{renderSearchInput("mobile")}</div>

      {/* Table surface: unified toolbar + chips + table + footer */}
      <div className="mt-5 overflow-hidden rounded-xl border border-border bg-surface shadow-elev-1">
        <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3">
          <p className="text-sm">
            <span className="font-semibold text-text">{QUICK_VIEW_TITLES[dir.quickFilter]}</span>{" "}
            <span className="text-text-muted tabular-nums">
              · {patientsQuery.data ? `${totalCount} result${totalCount === 1 ? "" : "s"}` : "—"}
            </span>
          </p>

          <div className="ml-auto flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 gap-1.5 md:hidden"
              aria-label="Sort patients"
              onClick={() => setMobileSortOpen(true)}
            >
              <ArrowUpDown aria-hidden="true" className="size-4" />
              Sort
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 gap-1.5 md:hidden"
              aria-label="Advanced filters"
              onClick={() => {
                seedDraftFilters()
                setMobileFiltersOpen(true)
              }}
            >
              <SlidersHorizontal aria-hidden="true" className="size-4" />
              Filters
              {advancedCount > 0 && (
                <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[11px] font-bold text-on-primary">
                  {advancedCount}
                </span>
              )}
            </Button>
            <Menu>
              <MenuTrigger asChild>
                <Button variant="outline" size="sm" className="h-9 gap-1.5 max-md:hidden" aria-label="Sort patients">
                  <ArrowUpDown aria-hidden="true" className="size-4" />
                  <span className="hidden sm:inline">Sort</span>
                  <ChevronDown aria-hidden="true" className="size-3.5 text-text-muted" />
                </Button>
              </MenuTrigger>
              <MenuContent align="end" className="w-56 p-1.5">
                <MenuLabel>Sort by</MenuLabel>
                <MenuRadioGroup
                  value={`${dir.sortColumn}:${dir.sortDir}`}
                  onValueChange={(value) => {
                    const [column, dirn] = value.split(":") as [SortColumn, "asc" | "desc"]
                    updateDir({ sortColumn: column, sortDir: dirn }, true)
                  }}
                >
                  {SORT_OPTIONS.map((option) => (
                    <MenuRadioItem
                      key={`${option.column}:${option.dir}`}
                      value={`${option.column}:${option.dir}`}
                      className="min-h-10 text-sm"
                    >
                      {option.label}
                    </MenuRadioItem>
                  ))}
                </MenuRadioGroup>
              </MenuContent>
            </Menu>

            <Popover
              open={filtersOpen}
              onOpenChange={(open) => {
                if (open) seedDraftFilters()
                setFiltersOpen(open)
              }}
            >
              <PopoverTrigger asChild>
                <Button variant="outline" size="sm" className="h-9 gap-1.5 max-md:hidden" aria-label="Advanced filters">
                  <SlidersHorizontal aria-hidden="true" className="size-4" />
                  <span className="hidden sm:inline">Filters</span>
                  {advancedCount > 0 && (
                    <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[11px] font-bold text-on-primary">
                      {advancedCount}
                    </span>
                  )}
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="max-h-[75vh] w-80 overflow-y-auto p-4">
                {filtersPanel}
              </PopoverContent>
            </Popover>

            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline" size="sm" className="h-9 gap-1.5 max-md:hidden" aria-label="Table view options">
                  <Columns3 aria-hidden="true" className="size-4" />
                  <span className="hidden sm:inline">View</span>
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-64 p-3">
                <p className="text-[13px] font-semibold">Visible columns</p>
                <ul className="mt-2 space-y-1">
                  {PATIENT_DIRECTORY_COLUMNS.map((column) => {
                    const visible = isColumnVisible(column.id)
                    const isLastVisible = visible && visibleOptionalCount <= 1
                    return (
                      <li key={column.id}>
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={visible}
                          aria-disabled={isLastVisible}
                          title={isLastVisible ? "At least one column must stay visible" : undefined}
                          onClick={() => toggleColumn(column.id)}
                          className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-hover-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-disabled:opacity-50"
                        >
                          <span
                            aria-hidden="true"
                            className={`flex size-4 items-center justify-center rounded border ${
                              visible ? "border-primary bg-primary text-on-primary" : "border-border bg-surface"
                            }`}
                          >
                            {visible && <Check className="size-3" />}
                          </span>
                          {column.label}
                        </button>
                      </li>
                    )
                  })}
                </ul>
                <p className="mt-3 text-[13px] font-semibold">Density</p>
                <div className="mt-1.5 flex gap-1 rounded-lg border border-border bg-surface-low p-1" role="group" aria-label="Table density">
                  {(["comfortable", "compact"] as const).map((d) => (
                    <button
                      key={d}
                      type="button"
                      aria-pressed={density === d}
                      onClick={() => setWorkspacePreference("density", d)}
                      className={`h-8 flex-1 rounded-md text-[13px] font-medium capitalize transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                        density === d
                          ? "bg-surface text-foreground shadow-elev-1"
                          : "text-text-muted hover:text-foreground"
                      }`}
                    >
                      {d}
                    </button>
                  ))}
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  className="mt-2 self-start text-primary"
                  onClick={() => {
                    setWorkspacePreferences({ patientHiddenCols: [], density: "comfortable" })
                  }}
                >
                  Restore defaults
                </Button>
              </PopoverContent>
            </Popover>
          </div>
        </div>

        {activeChips.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 border-b border-border bg-surface-low/60 px-4 py-2">
            {activeChips.map((chip) => (
              <span
                key={chip.label}
                className="inline-flex items-center gap-1 rounded-full border border-border bg-surface py-0.5 pr-1.5 pl-2.5 text-xs font-medium"
              >
                {chip.label}
                <button
                  type="button"
                  aria-label={`Remove filter ${chip.label}`}
                  onClick={chip.clear}
                  className="inline-flex min-h-6 min-w-6 items-center justify-center rounded-full p-0.5 text-text-muted transition-colors hover:bg-hover-subtle hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11 pointer-coarse:min-w-11"
                >
                  <X aria-hidden="true" className="size-3" />
                </button>
              </span>
            ))}
            <button
              type="button"
              onClick={clearAdvanced}
              className="inline-flex items-center text-xs font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11"
            >
              Clear all
            </button>
          </div>
        )}

        {error && (
          <div className="px-4 py-3">
            <Alert variant="destructive">
              <AlertCircle aria-hidden="true" />
              <AlertDescription className="flex items-center justify-between gap-3">
                <span>{error}</span>
                <Button variant="secondary" size="sm" onClick={fetchPatients}>
                  Retry
                </Button>
              </AlertDescription>
            </Alert>
          </div>
        )}

        {initialLoading ? (
          <div aria-busy="true">
            <span className="sr-only">Opening the patient directory…</span>
            <div aria-hidden="true" className="flex flex-col divide-y divide-border-subtle">
              {/* Table-header placeholder (desktop) mirroring the real
                  header row: px-4 py-3.5 cells, colgroup proportions, and
                  the same workspace column-visibility choices. */}
              <div className="hidden items-center gap-4 bg-surface-low px-4 py-3.5 md:flex">
                <Skeleton className="h-4 w-16 basis-[23%]" />
                {isColumnVisible("demographics") && <Skeleton className="h-4 w-20 basis-[11%]" />}
                {isColumnVisible("contact") && <Skeleton className="h-4 w-14 basis-[14%]" />}
                {isColumnVisible("last_visit") && <Skeleton className="h-4 w-20 basis-[12%]" />}
                {isColumnVisible("next_appointment") && <Skeleton className="h-4 w-28 basis-[20%]" />}
                {isColumnVisible("registered") && <Skeleton className="h-4 w-20 basis-[9%]" />}
                <Skeleton className="ml-auto h-4 w-12 basis-[11%]" />
              </div>
              {Array.from({ length: 6 }).map((_, idx) => (
                <div key={idx} className={cn("flex items-center gap-4 px-4", cellPad)}>
                  <div className="flex min-w-0 items-center gap-3 md:basis-[23%]">
                    <Skeleton className="size-10 shrink-0 rounded-full" />
                    <div className="min-w-0 space-y-2">
                      <Skeleton className="h-4 w-44 max-w-full" />
                      <Skeleton className="h-3 w-20" />
                      {/* Third line exists only in the mobile stacked row */}
                      <Skeleton className="h-3 w-32 md:hidden" />
                    </div>
                  </div>
                  {isColumnVisible("demographics") && (
                    <Skeleton className="hidden h-4 w-24 basis-[11%] md:block" />
                  )}
                  {isColumnVisible("contact") && (
                    <Skeleton className="hidden h-4 w-28 basis-[14%] md:block" />
                  )}
                  {isColumnVisible("last_visit") && (
                    <Skeleton className="hidden h-4 w-24 basis-[12%] md:block" />
                  )}
                  {isColumnVisible("next_appointment") && (
                    <Skeleton className="hidden h-4 w-32 basis-[20%] md:block" />
                  )}
                  {isColumnVisible("registered") && (
                    <Skeleton className="hidden h-4 w-20 basis-[9%] md:block" />
                  )}
                  <Skeleton className="ml-auto hidden h-9 w-24 shrink-0 basis-[11%] md:block" />
                  <Skeleton className="ml-auto size-4 shrink-0 md:hidden" />
                </div>
              ))}
            </div>
          </div>
        ) : patients.length === 0 ? (
          error ? null : (
            <div className="px-4 py-14">
              <Empty>
                <EmptyHeader>
                  <EmptyTitle>
                    {hasActiveContext ? "Nothing quite matches." : "Every patient has a story."}
                  </EmptyTitle>
                  <EmptyDescription>
                    {hasActiveContext
                      ? searchActive
                        ? `No patients match “${dir.debouncedQuery}”. Try a different search or clear your filters.`
                        : "No patients match your search and filters. Try clearing them."
                      : "Add your first patient to start keeping their care organised in one place."}
                  </EmptyDescription>
                </EmptyHeader>
                <EmptyContent>
                  {hasActiveContext ? (
                    <Button variant="secondary" size="md" onClick={clearSearchAndFilters}>
                      Clear search and filters
                    </Button>
                  ) : (
                    <Button variant="primary" size="md" onClick={handleNewFromEmpty}>
                      <Plus aria-hidden="true" />
                      New Patient
                    </Button>
                  )}
                </EmptyContent>
              </Empty>
            </div>
          )
        ) : (
          <>
            <div onKeyDown={onListKeyDown}>
              {/* Desktop / tablet table */}
              <div className="hidden overflow-x-auto md:block">
                <Table className="min-w-[1024px] table-fixed">
                  <caption className="sr-only">Patients list</caption>
                  <colgroup>
                    <col style={{ width: "23%" }} />
                    {isColumnVisible("demographics") && <col style={{ width: "11%" }} />}
                    {isColumnVisible("contact") && <col style={{ width: "14%" }} />}
                    {isColumnVisible("last_visit") && <col style={{ width: "12%" }} />}
                    {isColumnVisible("next_appointment") && <col style={{ width: "20%" }} />}
                    {isColumnVisible("registered") && <col style={{ width: "9%" }} />}
                    <col style={{ width: "11%" }} />
                  </colgroup>
                  <TableHeader className="sticky top-0 z-10 bg-surface-low">
                    <TableRow className="hover:bg-transparent">
                      <TableHead scope="col" className="px-4 text-[13px] font-medium text-text-muted" aria-sort={dir.sortColumn === "full_name" ? (dir.sortDir === "asc" ? "ascending" : "descending") : undefined}>
                        <button type="button" onClick={() => toggleSort("full_name")} className="inline-flex items-center gap-1.5 rounded px-1 py-1 font-medium hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                          Patient {sortHeaderIcon("full_name")}
                        </button>
                      </TableHead>
                      {isColumnVisible("demographics") && (
                        <TableHead scope="col" className="px-4 text-[13px] font-medium text-text-muted">
                          Age &amp; sex
                        </TableHead>
                      )}
                      {isColumnVisible("contact") && (
                        <TableHead scope="col" className="px-4 text-[13px] font-medium text-text-muted">
                          Contact
                        </TableHead>
                      )}
                      {isColumnVisible("last_visit") && (
                        <TableHead scope="col" className="px-4 text-[13px] font-medium text-text-muted" aria-sort={dir.sortColumn === "last_visit_at" ? (dir.sortDir === "asc" ? "ascending" : "descending") : undefined}>
                          <button type="button" onClick={() => toggleSort("last_visit_at")} className="inline-flex items-center gap-1.5 rounded px-1 py-1 font-medium hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                            Last visit {sortHeaderIcon("last_visit_at")}
                          </button>
                        </TableHead>
                      )}
                      {isColumnVisible("next_appointment") && (
                        <TableHead scope="col" className="px-4 text-[13px] font-medium text-text-muted" aria-sort={dir.sortColumn === "next_start_at" ? (dir.sortDir === "asc" ? "ascending" : "descending") : undefined}>
                          <button type="button" onClick={() => toggleSort("next_start_at")} className="inline-flex items-center gap-1.5 rounded px-1 py-1 font-medium hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                            Appointment {sortHeaderIcon("next_start_at")}
                          </button>
                        </TableHead>
                      )}
                      {isColumnVisible("registered") && (
                        <TableHead scope="col" className="px-4 text-[13px] font-medium text-text-muted" aria-sort={dir.sortColumn === "created_at" ? (dir.sortDir === "asc" ? "ascending" : "descending") : undefined}>
                          <button type="button" onClick={() => toggleSort("created_at")} className="inline-flex items-center gap-1.5 rounded px-1 py-1 font-medium hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                            Registered {sortHeaderIcon("created_at")}
                          </button>
                        </TableHead>
                      )}
                      <TableHead scope="col" className="px-4 text-right text-[13px] font-medium text-text-muted">
                        <span className="sr-only">Actions</span>
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {patients.map((row) => {
                      const phone = row.phone ?? row.phone_secondary
                      const age = ageYearsOf(row, today)
                      const recordedAge = !row.date_of_birth && row.legacy_age_years != null
                      const nextParts = row.next_start_at ? isoToKolkataParts(row.next_start_at) : null
                      const pastDueParts = row.past_due_start_at ? isoToKolkataParts(row.past_due_start_at) : null
                      const pastDueCount = row.past_due_count ?? 0
                      const lastVisitKey = row.last_visit_at ? isoToKolkataParts(row.last_visit_at).date : null
                      const relative = lastVisitKey ? relativeDayLabel(lastVisitKey, today) : null
                      return (
                        <TableRow
                          key={row.id}
                          onPointerEnter={() => schedulePatientPrefetch(row.id)}
                          onPointerLeave={() => cancelPatientPrefetch(row.id)}
                          onFocus={() => schedulePatientPrefetch(row.id)}
                          onBlur={() => cancelPatientPrefetch(row.id)}
                          onClick={(e) => {
                            // Menu/dialog clicks bubble through the React tree
                            // via portals — never treat them as row navigation.
                            if (
                              (e.target as HTMLElement).closest(
                                "a, button, [role='menuitem'], [role='dialog']",
                              )
                            ) {
                              return
                            }
                            navigate(`/patients/${row.id}`)
                          }}
                          className="group cursor-pointer transition-colors hover:bg-hover-subtle focus-within:bg-hover-subtle"
                        >
                          <TableCell className={cn("px-4", cellPad)}>
                            <div className="flex items-center gap-3">
                              <PatientAvatar id={row.id} name={row.full_name} />
                              <div className="min-w-0">
                                <Link
                                  to={`/patients/${row.id}`}
                                  data-patient-link=""
                                  title={row.full_name}
                                  className="block truncate text-sm font-semibold text-text underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 hover:underline"
                                >
                                  {row.full_name}
                                </Link>
                                <span className="flex items-center gap-1 text-xs leading-4 text-text-muted">
                                  <span className="tabular-nums">{row.op_number}</span>
                                  <button
                                    type="button"
                                    aria-label={`Copy OP number ${row.op_number}`}
                                    title="Copy OP number"
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      copyOp(row)
                                    }}
                                    className={cn(
                                      "rounded p-0.5 text-text-muted transition-opacity hover:bg-hover-subtle hover:text-foreground focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                      copiedOpId === row.id ? "opacity-100" : "opacity-0 group-hover:opacity-100",
                                    )}
                                  >
                                    {copiedOpId === row.id ? (
                                      <Check aria-hidden="true" className="size-3 text-success" />
                                    ) : (
                                      <Copy aria-hidden="true" className="size-3" />
                                    )}
                                  </button>
                                </span>
                              </div>
                            </div>
                          </TableCell>
                          {isColumnVisible("demographics") && (
                            <TableCell className={cn("px-4", cellPad)}>
                              {age !== null || row.sex ? (
                                <>
                                  <span
                                    className="block text-sm leading-snug text-text tabular-nums"
                                    title={age !== null ? `${age} years${recordedAge ? " (recorded)" : ""}` : undefined}
                                  >
                                    {age !== null ? `${age} years` : "—"}
                                    {recordedAge && age !== null && (
                                      <span className="ml-1 text-xs font-normal text-text-muted">(recorded)</span>
                                    )}
                                  </span>
                                  <span className="sr-only">{patientAgeLabel(row, today)}</span>
                                  {row.sex && <span className="block truncate text-xs text-text-muted">{row.sex}</span>}
                                </>
                              ) : (
                                <span className="text-sm text-text-muted">—</span>
                              )}
                            </TableCell>
                          )}
                          {isColumnVisible("contact") && (
                            <TableCell className={cn("px-4", cellPad)}>
                              {phone ? (
                                <a
                                  href={`tel:${phone.replace(/[^+\d]/g, "")}`}
                                  title={phone}
                                  aria-label={`Call ${row.full_name} at ${phone}`}
                                  onClick={(e) => e.stopPropagation()}
                                  className="block truncate text-sm text-text tabular-nums underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                                >
                                  {phone}
                                </a>
                              ) : (
                                <span className="text-sm text-text-muted">No phone</span>
                              )}
                            </TableCell>
                          )}
                          {isColumnVisible("last_visit") && (
                            <TableCell className={cn("px-4 tabular-nums", cellPad)}>
                              {row.last_visit_at ? (
                                <>
                                  <span className="block text-sm text-text">{formatDateIN(row.last_visit_at)}</span>
                                  {relative && <span className="block text-xs text-text-muted">{relative}</span>}
                                </>
                              ) : (
                                <span className="text-sm text-text-muted">No visits</span>
                              )}
                            </TableCell>
                          )}
                          {isColumnVisible("next_appointment") && (
                            <TableCell className={cn("px-4", cellPad)}>
                              {nextParts ? (
                                <span className="flex items-start gap-2">
                                  <CalendarDays aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary-hover" />
                                  <span className="min-w-0">
                                    <span className="block truncate text-sm font-medium text-text tabular-nums">
                                      {formatDateIN(nextParts.date)} · {nextParts.timeLabel}
                                    </span>
                                    <span className="block truncate text-xs text-text-muted">
                                      {nextParts.date === today ? "Today · " : ""}
                                      {row.next_reason || "Appointment"}
                                    </span>
                                    {pastDueParts && (
                                      <span className="flex items-center gap-1.5 text-xs text-warning-text tabular-nums">
                                        <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-warning" />
                                        Past due {formatDateIN(pastDueParts.date)}
                                        {pastDueCount > 1 ? ` · ${pastDueCount} unresolved` : ""}
                                      </span>
                                    )}
                                  </span>
                                </span>
                              ) : pastDueParts ? (
                                <span className="flex items-start gap-2">
                                  <span aria-hidden="true" className="mt-[7px] size-2 shrink-0 rounded-full bg-warning" />
                                  <span className="min-w-0">
                                    <span className="flex flex-wrap items-baseline gap-x-1.5">
                                      <span className="text-sm font-medium text-warning-text">Past due</span>
                                      <span className="text-xs text-text-muted tabular-nums">
                                        {formatDateIN(pastDueParts.date)}
                                      </span>
                                    </span>
                                    {pastDueCount > 1 && (
                                      <span className="block text-xs text-warning-text">
                                        {pastDueCount} unresolved appointments
                                      </span>
                                    )}
                                  </span>
                                </span>
                              ) : (
                                <span className="text-sm text-text-muted">Not scheduled</span>
                              )}
                            </TableCell>
                          )}
                          {isColumnVisible("registered") && (
                            <TableCell className={cn("px-4 whitespace-nowrap tabular-nums text-text-muted", cellPad)}>
                              {formatDateIN(row.created_at)}
                            </TableCell>
                          )}
                          <TableCell className={cn("px-4", cellPad)}>
                            <div className="flex items-center justify-end gap-1.5">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-9 gap-1.5 px-2.5 shadow-none"
                                aria-label={`Book appointment for ${row.full_name}`}
                                onClick={(e) => {
                                  e.stopPropagation()
                                  openBooking(row)
                                }}
                              >
                                <CalendarPlus aria-hidden="true" className="size-4" />
                                <span className="hidden xl:inline">Book</span>
                              </Button>
                              <Menu>
                                <MenuTrigger asChild>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    className="size-9 text-text-muted"
                                    aria-label={`Actions for ${row.full_name}`}
                                    title="More actions"
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      previewReturnRef.current = e.currentTarget
                                    }}
                                  >
                                    <Ellipsis aria-hidden="true" />
                                  </Button>
                                </MenuTrigger>
                                <MenuContent align="end" className="w-56 p-1.5">
                                  <MenuLabel>Patient</MenuLabel>
                                  <MenuItem className="min-h-10 text-sm" onSelect={() => setPreviewId(row.id)}>
                                    <Eye aria-hidden="true" /> Quick preview
                                  </MenuItem>
                                  {can("patients.manage") && (
                                    <>
                                      <MenuItem
                                        className="min-h-10 text-sm"
                                        onSelect={() => navigate(`/patients/${row.id}?startVisit=1`)}
                                      >
                                        <Stethoscope aria-hidden="true" /> New visit
                                      </MenuItem>
                                      <MenuItem className="min-h-10 text-sm" onSelect={() => navigate(`/patients/${row.id}/edit`)}>
                                        <Pencil aria-hidden="true" /> Edit patient
                                      </MenuItem>
                                    </>
                                  )}
                                  {(row.past_due_start_at || phone) && <MenuSeparator />}
                                  {row.past_due_start_at && (
                                    <MenuItem
                                      className="min-h-10 text-sm text-warning-text"
                                      onSelect={() => navigate(`/patients/${row.id}`)}
                                    >
                                      <CalendarDays aria-hidden="true" /> Resolve past-due appointment
                                    </MenuItem>
                                  )}
                                  {phone && (
                                    <MenuItem
                                      className="min-h-10 text-sm"
                                      onSelect={() => {
                                        window.location.href = `tel:${phone.replace(/[^+\d]/g, "")}`
                                      }}
                                    >
                                      <Phone aria-hidden="true" /> Call patient
                                    </MenuItem>
                                  )}
                                  <MenuSeparator />
                                  <MenuItem className="min-h-10 text-sm" onSelect={() => copyOp(row)}>
                                    <Copy aria-hidden="true" /> Copy OP number
                                  </MenuItem>
                                  {phone && (
                                    <MenuItem className="min-h-10 text-sm" onSelect={() => copyPhone(phone)}>
                                      <Copy aria-hidden="true" /> Copy phone number
                                    </MenuItem>
                                  )}
                                </MenuContent>
                              </Menu>
                            </div>
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </div>

              {/* Mobile stacked list (< md) */}
              <div className="flex flex-col divide-y divide-border md:hidden">
                {patients.map((row) => {
                  const age = ageYearsOf(row, today)
                  return (
                    <Link
                      key={row.id}
                      to={`/patients/${row.id}`}
                      data-patient-link=""
                      onPointerEnter={() => schedulePatientPrefetch(row.id)}
                      onPointerLeave={() => cancelPatientPrefetch(row.id)}
                      onFocus={() => schedulePatientPrefetch(row.id)}
                          onBlur={() => cancelPatientPrefetch(row.id)}
                      className="group block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                    >
                      <div className="flex items-center gap-3 px-4 py-3 transition-colors group-hover:bg-hover-subtle">
                        <PatientAvatar id={row.id} name={row.full_name} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-text" title={row.full_name}>
                            {row.full_name}
                          </p>
                          <p className="truncate text-xs text-text-muted tabular-nums">
                            {row.op_number}
                            {age !== null ? ` · ${age} years` : ""}
                            {row.sex ? ` · ${row.sex}` : ""}
                          </p>
                          <p className="truncate text-xs tabular-nums">
                            {row.next_start_at ? (
                              <span className="text-text-muted">
                                Next {formatDateIN(isoToKolkataParts(row.next_start_at).date)} ·{" "}
                                {isoToKolkataParts(row.next_start_at).timeLabel}
                              </span>
                            ) : row.past_due_start_at ? (
                              <span className="font-medium text-warning-text">
                                Past due {formatDateIN(isoToKolkataParts(row.past_due_start_at).date)}
                              </span>
                            ) : (
                              <span className="text-text-muted">{row.phone ?? "No phone"}</span>
                            )}
                          </p>
                        </div>
                        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-text-muted" />
                      </div>
                    </Link>
                  )
                })}
              </div>
            </div>

            {/* Footer: range always; controls only when paginated */}
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-border px-4 py-2.5">
              <p className="text-[13px] text-text-muted tabular-nums" aria-live="polite">
                Showing {totalCount === 0 ? "0" : `${dir.page * dir.pageSize + 1}–${Math.min(totalCount, dir.page * dir.pageSize + patients.length)}`} of {totalCount} patients
              </p>
              {pageCount > 1 && (
                <div className="flex items-center gap-2">
                  <label className="flex items-center gap-1.5 text-[13px] text-text-muted">
                    Rows
                    <Select
                      value={String(dir.pageSize)}
                      onValueChange={(value) => updateDir({ pageSize: Number(value) }, true)}
                    >
                      <SelectTrigger aria-label="Rows per page" className="h-8 w-[70px]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="25">25</SelectItem>
                        <SelectItem value="50">50</SelectItem>
                        <SelectItem value="100">100</SelectItem>
                      </SelectContent>
                    </Select>
                  </label>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 gap-1"
                    disabled={dir.page <= 0 || loading}
                    aria-label="Previous page"
                    onClick={() => updateDir({ page: Math.max(0, dir.page - 1) })}
                  >
                    <ChevronLeft aria-hidden="true" className="size-4" /> Prev
                  </Button>
                  <span className="text-[13px] text-text-muted tabular-nums">
                    Page {dir.page + 1} of {pageCount}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 gap-1"
                    disabled={dir.page + 1 >= pageCount || loading}
                    aria-label="Next page"
                    onClick={() => updateDir({ page: Math.min(pageCount - 1, dir.page + 1) })}
                  >
                    Next <ChevronRight aria-hidden="true" className="size-4" />
                  </Button>
                </div>
              )}
            </div>
          </>
        )}
      </div>

      <Dialog open={mobileFiltersOpen} onOpenChange={setMobileFiltersOpen}>
        <DialogContent mobileSheet aria-describedby={undefined}>
          <DialogHeader className="sr-only">
            <DialogTitle>Filters</DialogTitle>
            <DialogDescription>
              {advancedCount > 0 ? `${advancedCount} active` : "None active"}
            </DialogDescription>
          </DialogHeader>
          {filtersPanel}
        </DialogContent>
      </Dialog>

      <Dialog open={mobileSortOpen} onOpenChange={setMobileSortOpen}>
        <DialogContent mobileSheet aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>Sort by</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col" role="radiogroup" aria-label="Sort by">
            {SORT_OPTIONS.map((option) => {
              const value = `${option.column}:${option.dir}`
              const selected = `${dir.sortColumn}:${dir.sortDir}` === value
              return (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => {
                    updateDir({ sortColumn: option.column, sortDir: option.dir }, true)
                    setMobileSortOpen(false)
                  }}
                  className={cn(
                    "flex min-h-12 w-full items-center justify-between rounded-lg px-3 text-left text-sm outline-none transition-colors duration-150 hover:bg-hover-subtle focus-visible:ring-2 focus-visible:ring-ring",
                    selected ? "font-semibold text-primary-hover" : "text-text-muted",
                  )}
                >
                  {option.label}
                  {selected && <Check aria-hidden="true" className="size-4 shrink-0" />}
                </button>
              )
            })}
          </div>
        </DialogContent>
      </Dialog>

      {/* Patient preview drawer */}
      {previewPatient && (
        <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label={`Preview ${previewPatient.full_name}`}>
          <button
            type="button"
            aria-label="Close patient preview"
            className="absolute inset-0 bg-black/40 motion-safe:animate-in motion-safe:fade-in-0"
            onClick={closePreview}
          />
          <aside className="absolute inset-y-0 right-0 flex w-full max-w-[400px] flex-col bg-surface shadow-elev-4 motion-safe:animate-in motion-safe:slide-in-from-right-4 motion-safe:fade-in-0 motion-safe:duration-200">
            <div className="flex items-start gap-3 border-b border-border px-5 py-4">
              <PatientAvatar id={previewPatient.id} name={previewPatient.full_name} className="size-11 text-sm" />
              <div className="min-w-0 flex-1">
                <h2 className="truncate font-heading text-lg font-semibold">{previewPatient.full_name}</h2>
                <p className="text-[13px] text-text-muted tabular-nums">
                  OP {previewPatient.op_number}
                  {ageYearsOf(previewPatient, today) !== null ? ` · ${ageYearsOf(previewPatient, today)} years` : ""}
                  {previewPatient.sex ? ` · ${previewPatient.sex}` : ""}
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Close preview"
                onClick={closePreview}
              >
                <X aria-hidden="true" className="size-4" />
              </Button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
              {previewQuery.isPending ? (
                <div className="space-y-3" aria-busy="true">
                  <span className="sr-only">Opening patient preview…</span>
                  <div aria-hidden="true" className="space-y-3">
                    <Skeleton className="h-4 w-3/4" />
                    <Skeleton className="h-4 w-1/2" />
                    <Skeleton className="h-20 w-full" />
                  </div>
                </div>
              ) : previewRecord ? (
                <dl className="space-y-3 text-sm">
                  <div>
                    <dt className="text-xs font-medium text-text-muted">Contact</dt>
                    <dd className="mt-0.5 tabular-nums">
                      {previewRecord.phone ?? "No phone"}
                      {previewRecord.email ? (
                        <span className="block truncate text-text-muted">{previewRecord.email}</span>
                      ) : null}
                    </dd>
                  </div>
                  {previewRecord.medical_alerts && (
                    <div className="rounded-lg border border-warning/50 bg-warning-soft px-3 py-2">
                      <dt className="text-xs font-semibold text-warning-text">Medical alerts</dt>
                      <dd className="mt-0.5 whitespace-pre-wrap">{previewRecord.medical_alerts}</dd>
                    </div>
                  )}
                  <div>
                    <dt className="text-xs font-medium text-text-muted">Last visit</dt>
                    <dd className="mt-0.5 tabular-nums">
                      {previewPatient.last_visit_at
                        ? formatDateIN(previewPatient.last_visit_at)
                        : "No visits recorded"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium text-text-muted">Appointment</dt>
                    <dd className="mt-0.5 tabular-nums">
                      {previewPatient.next_start_at
                        ? `${formatKolkataDateTime(previewPatient.next_start_at)}${previewPatient.next_reason ? ` · ${previewPatient.next_reason}` : ""}`
                        : "Not scheduled"}
                    </dd>
                  </div>
                  {(previewPatient.past_due_count ?? 0) > 0 && previewPatient.past_due_start_at && (
                    <div>
                      <dt className="text-xs font-medium text-text-muted">Unresolved appointments</dt>
                      <dd className="mt-0.5 font-medium text-warning-text tabular-nums">
                        Past due · {formatDateIN(isoToKolkataParts(previewPatient.past_due_start_at).date)}
                        {(previewPatient.past_due_count ?? 0) > 1
                          ? ` · ${previewPatient.past_due_count} appointments`
                          : ""}
                      </dd>
                    </div>
                  )}
                  <div>
                    <dt className="text-xs font-medium text-text-muted">Active treatment</dt>
                    <dd className="mt-0.5 capitalize">
                      {previewPatient.active_treatment_type
                        ? previewPatient.active_treatment_type.replaceAll("_", " ")
                        : "None active"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium text-text-muted">Registered</dt>
                    <dd className="mt-0.5 tabular-nums">{formatDateIN(previewRecord.created_at)}</dd>
                  </div>
                </dl>
              ) : (
                <p className="text-sm text-text-muted">Could not load this patient preview.</p>
              )}
            </div>
            <div className="flex flex-wrap gap-2 border-t border-border px-5 py-3">
              <Button asChild size="sm" className="flex-1">
                <Link to={`/patients/${previewPatient.id}`}>Open profile</Link>
              </Button>
              {can("appointments.view") && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="flex-1"
                  onClick={() => openBooking(previewPatient)}
                >
                  <CalendarPlus data-icon="inline-start" aria-hidden="true" /> Book
                </Button>
              )}
              {can("patients.manage") && (
                <>
                  <Button asChild variant="outline" size="sm" className="flex-1">
                    <Link to={`/patients/${previewPatient.id}/edit`}>Edit</Link>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="flex-1"
                    onClick={() => navigate(`/patients/${previewPatient.id}?startVisit=1`)}
                  >
                    <Stethoscope data-icon="inline-start" aria-hidden="true" /> New visit
                  </Button>
                </>
              )}
            </div>
          </aside>
        </div>
      )}

      <AppointmentDialog
        open={bookOpen}
        onOpenChange={setBookOpen}
        prefillPatient={bookPatient}
        onSaved={() => {
          void patientsQuery.refetch()
          void statsQuery.refetch()
        }}
      />
    </div>
  )
}
