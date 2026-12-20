import * as React from "react"
import { useQuery } from "@tanstack/react-query"
import { getTodayInKolkata } from "@/shared/lib/date"
import { getWorkspacePreferences, setWorkspacePreferences } from "@/shared/lib/preferences"
import { isSupabaseConfigured } from "@/shared/config/env"
import { useAuth } from "@/features/auth"
import { loadPatientDirectoryRpc, loadPatientDirectoryStats } from "../api/patient-search"
import { patientsKeys, patientsListPolicy } from "../api/query-keys"
import { patientSearchContext } from "../model/search-context"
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

export type QuickFilter = "all" | "recent" | "upcoming" | "active"
export type DirectorySortColumn =
  | "updated_at" | "full_name" | "op_number" | "created_at" | "last_visit_at" | "next_start_at"

export interface DirectoryQueryState {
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
  sortColumn: DirectorySortColumn
  sortDir: "asc" | "desc"
  page: number
  pageSize: number
}

/**
 * Directory state + server query orchestration, extracted from
 * PatientsPage (Breakpoint II decomposition, behaviour-identical):
 * session-context restore/persist, debounced search, workspace
 * sort/page-size persistence, stats query, and the paginated
 * directory RPC read. The page keeps rendering and row actions.
 */
export function usePatientDirectory() {
  const { state: authState } = useAuth()
  const identity = React.useMemo(
    () =>
      authState.status === "ready"
        ? { userId: authState.userId, role: authState.access.role }
        : { userId: "anonymous", role: "anonymous" as const },
    [authState],
  )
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
    sortColumn: (getWorkspacePreferences().patientSortColumn as DirectorySortColumn) || "updated_at",
    sortDir: getWorkspacePreferences().patientSortDir,
    page: initial.page,
    pageSize: getWorkspacePreferences().patientPageSize || 25,
  }))
  const updateDir = React.useCallback((patch: Partial<DirectoryQueryState>, resetPage = false) => {
    setDirState((prev) => ({ ...prev, ...patch, ...(resetPage ? { page: 0 } : {}) }))
  }, [])

  const today = getTodayInKolkata()
  const monthStartIso = `${today.slice(0, 8)}01T00:00:00+05:30`

  React.useEffect(() => {
    setWorkspacePreferences({ patientSortColumn: dir.sortColumn, patientSortDir: dir.sortDir })
  }, [dir.sortColumn, dir.sortDir])
  React.useEffect(() => {
    setWorkspacePreferences({ patientPageSize: dir.pageSize })
  }, [dir.pageSize])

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

  React.useEffect(() => {
    const q = dir.query.trim()
    if (q === dir.debouncedQuery) return
    const timer = window.setTimeout(() => {
      setDirState((prev) => ({ ...prev, debouncedQuery: q, page: 0 }))
    }, 250)
    return () => window.clearTimeout(timer)
  }, [dir.query, dir.debouncedQuery])

  const statsQuery = useQuery({
    queryKey: ["patients-directory-stats", identity, monthStartIso] as const,
    queryFn: () => {
      if (!isSupabaseConfigured) throw new Error("Database client is not configured.")
      return loadPatientDirectoryStats(monthStartIso)
    },
    enabled: authState.status === "ready",
    ...patientsListPolicy,
  })

  const patientsQuery = useQuery({
    queryKey: [
      ...patientsKeys.list(identity, dir.debouncedQuery, dir.pageSize),
      dir.quickFilter,
      dir.sex,
      dir.regFrom,
      dir.regTo,
      dir.sortColumn,
      dir.sortDir,
      dir.page * dir.pageSize,
      dir.ageMin,
      dir.ageMax,
      dir.lastVisitFrom,
      dir.lastVisitTo,
      dir.pastDueOnly,
      dir.noVisitsOnly,
    ] as const,
    queryFn: async () => {
      if (!isSupabaseConfigured) throw new Error("Database client is not configured.")
      const createdAfterRaw = dir.regFrom ? `${dir.regFrom}T00:00:00+05:30` : undefined
      const recentAfter = `${today.slice(0, 8)}01T00:00:00+05:30`
      const createdAfter =
        dir.quickFilter === "recent"
          ? [createdAfterRaw, recentAfter].filter(Boolean).sort().at(-1)
          : createdAfterRaw
      const ageMin = dir.ageMin.trim() === "" ? null : Number(dir.ageMin)
      const ageMax = dir.ageMax.trim() === "" ? null : Number(dir.ageMax)
      const result = await loadPatientDirectoryRpc({
        query: dir.debouncedQuery,
        quickFilter: dir.quickFilter,
        sex: dir.sex !== "any" ? dir.sex : undefined,
        createdAfter,
        createdBefore: dir.regTo ? `${dir.regTo}T23:59:59.999+05:30` : undefined,
        ageMin,
        ageMax,
        lastVisitFrom: dir.lastVisitFrom ? `${dir.lastVisitFrom}T00:00:00+05:30` : undefined,
        lastVisitTo: dir.lastVisitTo ? `${dir.lastVisitTo}T23:59:59.999+05:30` : undefined,
        pastDueOnly: dir.pastDueOnly,
        noVisitsOnly: dir.noVisitsOnly,
        sortColumn: dir.sortColumn,
        sortDir: dir.sortDir,
        limit: dir.pageSize,
        offset: dir.page * dir.pageSize,
      })
      return {
        rows: result.rows as PatientListRow[],
        totalCount: result.totalCount,
        hasMore: dir.page * dir.pageSize + result.rows.length < result.totalCount,
      }
    },
    enabled: authState.status === "ready",
    placeholderData: (previous) => previous,
    ...patientsListPolicy,
  })

  return { dir, setDirState, updateDir, today, monthStartIso, statsQuery, patientsQuery }
}
