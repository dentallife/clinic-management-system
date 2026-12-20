import { supabase } from "../../../infrastructure/supabase/client.ts"
import { getTodayInKolkata, isoToKolkataParts } from "../../../shared/lib/date.ts"
import {
  classifyPatientQuery,
  patientQueryTokens,
  type PalettePatientRow,
} from "./patient-search-engine.ts"

export interface PatientSearchQuery {
  query?: string
  limit: number
  select?: string
  paginate?: boolean
  /** Server-side sort (patients table column); id ascending is the tiebreak. */
  sort?: { column: string; ascending: boolean }
  /** 0-based row offset for true pagination (implies a count query). */
  offset?: number
  /** ISO lower bound on created_at (inclusive). */
  createdAfter?: string
  /** ISO upper bound on created_at (inclusive). */
  createdBefore?: string
  sex?: string
  /** Restrict to these patient ids (quick-filter membership lists). */
  idIn?: string[]
}

export interface PatientSearchResult<T> {
  rows: T[]
  hasMore: boolean
  /** Exact matching-set size; only populated for offset pagination. */
  totalCount?: number
}

export interface PatientFilterParams {
  patterns: PatientSearchPatterns | null
  createdAfter?: string
  createdBefore?: string
  sex?: string
  idIn?: string[]
}

export interface PatientSearchTokenPattern {
  /** Name substring pattern for text tokens (absent for digit tokens). */
  name?: string
  /** OP/phone substring patterns for digit-bearing tokens. */
  codes: string[]
}

interface PatientSearchPatterns {
  /** One group per query token; groups are ANDed, patterns within a group ORed. */
  tokens: PatientSearchTokenPattern[]
}

export interface PatientListQueryParams {
  select: string
  limit: number
  patterns: PatientSearchPatterns | null
  sort?: { column: string; ascending: boolean }
  offset?: number
  createdAfter?: string
  createdBefore?: string
  sex?: string
  idIn?: string[]
}

export interface PatientSearchAdapter {
  queryActivePatients: <T>(params: PatientListQueryParams) => Promise<T[]>
  countActivePatients: (params: PatientFilterParams) => Promise<number>
}

const DEFAULT_SELECT =
  "id, op_number, full_name, date_of_birth, legacy_age_years, legacy_age_recorded_at, sex, phone, phone_secondary, created_at, updated_at"

function escapeSearchTerm(value: string): string {
  return value
    .replace(/[\\%_]/g, (ch) => `\\${ch}`)
    .trim()
}

/** Collapses internal whitespace and trims (search normalization). */
export function normalizeSearchText(value: string): string {
  return value.trim().replace(/\s+/g, " ")
}

/** Digits only — phone comparison ignores spaces, dashes and punctuation. */
export function phoneDigits(value: string): string {
  return value.replace(/\D/g, "")
}

/**
 * Builds token-AND search patterns: every query token must match some
 * field (order-independent, so surname-first typing works), while a
 * single token matches across fields. Digit-only queries take the
 * identifier path — OP/phone patterns only, never the name field, and
 * never fuzzy. Phone queries also match on stored shapes of the last
 * 10 digits so "+91 98840 22110", "98840 22110" and "09884022110"
 * find the same patient.
 */
function phoneCodeVariants(digits: string): string[] {
  const codes: string[] = []
  const push = (term: string) => {
    const pattern = `%${escapeSearchTerm(term)}%`
    if (!codes.includes(pattern)) codes.push(pattern)
  }
  push(digits)
  if (digits.length >= 10) {
    const base10 = digits.slice(-10)
    const grouped = `${base10.slice(0, 5)} ${base10.slice(5)}`
    for (const variant of [
      base10,
      `91${base10}`,
      `+91${base10}`,
      grouped,
      `91 ${grouped}`,
      `+91 ${grouped}`,
      `0${base10}`,
    ]) {
      push(variant)
    }
  }
  return codes
}

export function buildPatientSearchPatterns(rawQuery: string): PatientSearchPatterns | null {
  const trimmed = normalizeSearchText(rawQuery)
  if (!trimmed) return null

  if (classifyPatientQuery(trimmed) === "identifier") {
    const digits = phoneDigits(trimmed)
    const codes = phoneCodeVariants(digits)
    const rawPattern = `%${escapeSearchTerm(trimmed)}%`
    if (!codes.includes(rawPattern)) codes.push(rawPattern)
    return { tokens: [{ codes }] }
  }

  const tokens = patientQueryTokens(trimmed)
  if (tokens.length === 0) {
    return { tokens: [{ name: `%${escapeSearchTerm(trimmed)}%`, codes: [] }] }
  }
  return {
    tokens: tokens.map((token) => {
      const hasDigit = /\d/.test(token)
      const hasLetter = /[a-z]/.test(token)
      if (hasDigit && !hasLetter) {
        return { codes: phoneCodeVariants(phoneDigits(token)) }
      }
      if (hasDigit) {
        return { name: `%${escapeSearchTerm(token)}%`, codes: phoneCodeVariants(phoneDigits(token)) }
      }
      return { name: `%${escapeSearchTerm(token)}%`, codes: [] }
    }),
  }
}

/** Applies token groups as AND of per-token OR filters (PostgREST .or() chain). */
function applyPatientSearchPatterns<Q extends { or: (filters: string) => Q }>(
  query: Q,
  patterns: PatientSearchPatterns,
): Q {
  let result = query
  for (const token of patterns.tokens) {
    const filters: string[] = []
    if (token.name) filters.push(`full_name.ilike.${JSON.stringify(token.name)}`)
    for (const codePattern of token.codes) {
      const code = JSON.stringify(codePattern)
      filters.push(
        `op_number.ilike.${code}`,
        `phone.ilike.${code}`,
        `phone_secondary.ilike.${code}`,
      )
    }
    if (filters.length > 0) result = result.or(filters.join(","))
  }
  return result
}

function normalizedOp(value: string): string {
  return value.toUpperCase().replace(/[\s\-/]/g, "")
}

function phoneMatchesExactly(queryDigits: string, stored: string | null): boolean {
  if (!stored || !queryDigits) return false
  const storedDigits = phoneDigits(stored)
  if (storedDigits === queryDigits) return true
  return (
    queryDigits.length >= 10 &&
    storedDigits.length >= 10 &&
    queryDigits.slice(-10) === storedDigits.slice(-10)
  )
}

export interface RankablePatient {
  op_number: string
  full_name: string
  phone: string | null
  phone_secondary: string | null
}

/**
 * Deterministic relevance tiers over an already-fetched candidate set:
 * exact OP number, then exact phone (country-code-insensitive), then name
 * prefix, then name substring. Stable within a tier (input order kept).
 * No fuzzy matching — partial evidence never outranks exact identifiers.
 */
export function rankPatientSearchResults<T extends RankablePatient>(
  rows: T[],
  rawQuery: string,
): T[] {
  const query = normalizeSearchText(rawQuery)
  if (!query) return rows
  const queryOp = normalizedOp(query)
  const queryDigits = phoneDigits(query)
  const queryName = query.toLowerCase()
  const tierOf = (row: T): number => {
    if (queryOp && normalizedOp(row.op_number) === queryOp) return 0
    if (
      phoneMatchesExactly(queryDigits, row.phone) ||
      phoneMatchesExactly(queryDigits, row.phone_secondary)
    ) {
      return 1
    }
    const name = normalizeSearchText(row.full_name).toLowerCase()
    if (name.startsWith(queryName)) return 2
    const nameTokens = name.split(/[\s-]+/).filter(Boolean)
    const qTokens = patientQueryTokens(query)
    if (
      qTokens.length > 0 &&
      qTokens.every((token) =>
        /\d/.test(token)
          ? normalizedOp(row.op_number).includes(token) || (row.phone ? phoneDigits(row.phone).includes(token) : false)
          : nameTokens.some((nameToken) => nameToken.startsWith(token)),
      )
    ) {
      return 2
    }
    if (name.includes(queryName)) return 3
    return 4
  }
  return rows
    .map((row, index) => ({ row, index, tier: tierOf(row) }))
    .sort((a, b) => a.tier - b.tier || a.index - b.index)
    .map((entry) => entry.row)
}

export type PatientPrefillField = "phone" | "op_number" | "full_name"

/**
 * Classifies a patient search query into the most likely field for prefilling
 * a new patient registration form.
 */
export function classifyNewPatientPrefill(
  rawQuery: string
): { field: PatientPrefillField; value: string } | null {
  const q = rawQuery.trim()
  if (!q) return null
  if (/^\+?\d[\d\s-]{5,}$/.test(q)) {
    return { field: "phone", value: q }
  }
  if (/^[A-Za-z0-9\-/]*\d+[A-Za-z0-9\-/]*$/.test(q)) {
    return { field: "op_number", value: q }
  }
  return { field: "full_name", value: q }
}

export const supabasePatientSearchAdapter: PatientSearchAdapter = {
  async queryActivePatients<T>(params: PatientListQueryParams) {
    const {
      select,
      limit,
      patterns,
      sort,
      offset,
      createdAfter,
      createdBefore,
      sex,
      idIn,
    } = params
    if (!supabase) {
      throw new Error("Database client is not configured.")
    }
    if (idIn !== undefined && idIn.length === 0) return []
    let query = supabase.from("patients").select(select).is("archived_at", null)
    if (patterns) {
      query = applyPatientSearchPatterns(query, patterns)
    }
    if (sex) query = query.eq("sex", sex)
    if (createdAfter) query = query.gte("created_at", createdAfter)
    if (createdBefore) query = query.lte("created_at", createdBefore)
    if (idIn !== undefined) query = query.in("id", idIn.slice(0, 1000))
    if (sort) {
      query = query.order(sort.column, { ascending: sort.ascending }).order("id")
    } else {
      query = query.order("updated_at", { ascending: false }).order("id")
    }
    query = offset !== undefined ? query.range(offset, offset + limit - 1) : query.limit(limit)
    const { data, error } = await query
    if (error) throw error
    return data as T[]
  },

  async countActivePatients({ patterns, createdAfter, createdBefore, sex, idIn }) {
    if (!supabase) {
      throw new Error("Database client is not configured.")
    }
    if (idIn !== undefined && idIn.length === 0) return 0
    let query = supabase
      .from("patients")
      .select("id", { count: "exact", head: true })
      .is("archived_at", null)
    if (patterns) {
      query = applyPatientSearchPatterns(query, patterns)
    }
    if (sex) query = query.eq("sex", sex)
    if (createdAfter) query = query.gte("created_at", createdAfter)
    if (createdBefore) query = query.lte("created_at", createdBefore)
    if (idIn !== undefined) query = query.in("id", idIn.slice(0, 1000))
    const { count, error } = await query
    if (error) throw error
    return count ?? 0
  },
}

export interface PatientDirectoryExtras {
  last_visit_at: string | null
  next_start_at: string | null
  next_reason: string | null
  /** Earliest unresolved scheduled appointment already past (derived). */
  past_due_start_at: string | null
  /** Number of unresolved past appointments (derived; never a stored status). */
  past_due_count: number
  has_active_treatment: boolean
  active_treatment_type: string | null
}

/**
 * Batch directory enrichment (Phase 13.4.1): latest visit date and next
 * scheduled appointment per patient from two set-based queries total —
 * never per-row requests.
 */
export async function loadPatientDirectoryExtras(
  patientIds: string[],
): Promise<Map<string, PatientDirectoryExtras>> {
  const extras = new Map<string, PatientDirectoryExtras>()
  if (!supabase || patientIds.length === 0) return extras
  for (const id of patientIds) {
    extras.set(id, {
      last_visit_at: null,
      next_start_at: null,
      next_reason: null,
      past_due_start_at: null,
      past_due_count: 0,
      has_active_treatment: false,
      active_treatment_type: null,
    })
  }
  const nowIso = new Date().toISOString()
  const [visitsResult, appointmentsResult, pastResult, treatmentsResult] = await Promise.all([
    supabase
      .from("visits")
      .select("patient_id, visited_at")
      .in("patient_id", patientIds)
      .order("visited_at", { ascending: false })
      .limit(500),
    supabase
      .from("appointments")
      .select("patient_id, start_at, reason")
      .in("patient_id", patientIds)
      .eq("status", "scheduled")
      .gte("start_at", nowIso)
      .order("start_at", { ascending: true })
      .limit(500),
    supabase
      .from("appointments")
      .select("patient_id, start_at")
      .in("patient_id", patientIds)
      .eq("status", "scheduled")
      .lt("start_at", nowIso)
      .order("start_at", { ascending: true })
      .limit(500),
    supabase
      .from("treatments")
      .select("patient_id, treatment_type, status")
      .in("patient_id", patientIds)
      .neq("status", "completed")
      .limit(500),
  ])
  if (visitsResult.error) throw visitsResult.error
  if (appointmentsResult.error) throw appointmentsResult.error
  if (pastResult.error) throw pastResult.error
  if (treatmentsResult.error) throw treatmentsResult.error
  for (const row of visitsResult.data ?? []) {
    const entry = extras.get(row.patient_id)
    if (entry && entry.last_visit_at === null) entry.last_visit_at = row.visited_at
  }
  for (const row of appointmentsResult.data ?? []) {
    const entry = extras.get(row.patient_id)
    if (entry && entry.next_start_at === null) {
      entry.next_start_at = row.start_at
      entry.next_reason = row.reason
    }
  }
  for (const row of pastResult.data ?? []) {
    const entry = extras.get(row.patient_id)
    if (entry) {
      entry.past_due_count += 1
      if (entry.past_due_start_at === null) entry.past_due_start_at = row.start_at
    }
  }
  for (const row of treatmentsResult.data ?? []) {
    const entry = extras.get(row.patient_id)
    if (entry && !entry.has_active_treatment) {
      entry.has_active_treatment = true
      entry.active_treatment_type = row.treatment_type
    }
  }
  return extras
}

export interface PalettePatientResult {
  id: string
  op_number: string
  full_name: string
  phone: string | null
}

/**
 * Session-scoped recent patients for the Command Palette (Phase 13.5).
 * In-memory only, single signed-in user at a time: recording drops every
 * other user's entries so account switches cannot leak recents. Never
 * persisted to browser storage.
 */
const recentPatientsByUser = new Map<string, PalettePatientResult[]>()

export function recordRecentPatient(userId: string, patient: PalettePatientResult) {
  // Preserve the signed-in user's list; drop every other user's entries
  // so an account switch can never leak recents across users.
  const existing = recentPatientsByUser.get(userId) ?? []
  recentPatientsByUser.clear()
  const next = [patient, ...existing.filter((p) => p.id !== patient.id)].slice(0, 6)
  recentPatientsByUser.set(userId, next)
}

export function getRecentPatients(userId: string): PalettePatientResult[] {
  return recentPatientsByUser.get(userId) ?? []
}

export interface PaletteAppointmentResult {
  id: string
  patient_id: string
  patient_name: string
  date: string
  start_at: string
  reason: string | null
  status: string
}

/**
 * Bounded palette appointment search: patient name / OP / reason over a
 * recent+upcoming window in one joined query. Upcoming first, then most
 * recent past. Lives here (not the appointments feature) to keep the
 * palette's imports inside its own feature boundary.
 */
export async function searchAppointmentsForPalette(
  query: string,
): Promise<PaletteAppointmentResult[]> {
  if (!supabase) throw new Error("Database client is not configured.")
  const trimmed = query.trim()
  if (!trimmed) return []
  const safe = trimmed.replace(/[\\%_]/g, (ch) => `\\${ch}`)
  const since = new Date(Date.now() - 7 * 86_400_000).toISOString()
  const select =
    "id, patient_id, start_at, reason, status, patients(full_name, op_number)"

  // Matched patients first (bounded), then appointments by reason; merged
  // and deduped client-side. PostgREST rejects embedded-resource filters
  // inside or(), so this stays two set-based queries with no N+1.
  const matched = await searchPatients<{ id: string }>({
    query: trimmed,
    limit: 10,
    select: "id",
  })
  const matchedIds = matched.rows.map((r) => r.id)
  const byPatientPromise =
    matchedIds.length > 0
      ? supabase
          .from("appointments")
          .select(select)
          .in("patient_id", matchedIds)
          .gte("start_at", since)
          .order("start_at", { ascending: true })
          .limit(6)
      : Promise.resolve({ data: [] as never[], error: null })
  const [byPatient, byReason] = await Promise.all([
    byPatientPromise,
    supabase
      .from("appointments")
      .select(select)
      .ilike("reason", `%${safe}%`)
      .gte("start_at", since)
      .order("start_at", { ascending: true })
      .limit(6),
  ])
  if (byPatient.error) throw byPatient.error
  if (byReason.error) throw byReason.error

  const byId = new Map<string, PaletteAppointmentResult>()
  for (const row of [...(byPatient.data ?? []), ...(byReason.data ?? [])]) {
    const r = row as unknown as {
      id: string
      patient_id: string
      start_at: string
      reason: string | null
      status: string
      patients: { full_name: string } | { full_name: string }[] | null
    }
    if (byId.has(r.id)) continue
    const patient = Array.isArray(r.patients) ? r.patients[0] : r.patients
    byId.set(r.id, {
      id: r.id,
      patient_id: r.patient_id,
      patient_name: patient?.full_name ?? "Patient",
      date: isoToKolkataParts(r.start_at).date,
      start_at: r.start_at,
      reason: r.reason,
      status: r.status,
    })
  }
  const nowIso = new Date().toISOString()
  const rows = [...byId.values()]
  const upcoming = rows
    .filter((r) => r.start_at >= nowIso)
    .sort((a, b) => a.start_at.localeCompare(b.start_at))
  const past = rows
    .filter((r) => r.start_at < nowIso)
    .sort((a, b) => b.start_at.localeCompare(a.start_at))
  return [...upcoming, ...past].slice(0, 6)
}

/**
 * Queries active (non-archived) patients ordered by most recently updated,
 * handling search normalization and optional `limit + 1` pagination.
 */
export async function searchPatients<T>(
  options: PatientSearchQuery,
  adapter: PatientSearchAdapter = supabasePatientSearchAdapter
): Promise<PatientSearchResult<T>> {
  const patterns = buildPatientSearchPatterns(options.query ?? "")
  const filterParams: PatientFilterParams = {
    patterns,
    createdAfter: options.createdAfter,
    createdBefore: options.createdBefore,
    sex: options.sex,
    idIn: options.idIn,
  }

  if (options.offset !== undefined) {
    const [rows, totalCount] = await Promise.all([
      adapter.queryActivePatients<T>({
        select: options.select ?? DEFAULT_SELECT,
        limit: options.limit,
        patterns,
        sort: options.sort,
        offset: options.offset,
        createdAfter: options.createdAfter,
        createdBefore: options.createdBefore,
        sex: options.sex,
        idIn: options.idIn,
      }),
      adapter.countActivePatients(filterParams),
    ])
    return {
      rows,
      hasMore: options.offset + rows.length < totalCount,
      totalCount,
    }
  }

  const shouldPaginate = Boolean(options.paginate && !patterns)
  const fetchLimit = shouldPaginate ? options.limit + 1 : options.limit

  const rows = await adapter.queryActivePatients<T>({
    select: options.select ?? DEFAULT_SELECT,
    limit: fetchLimit,
    patterns,
    sort: options.sort,
    createdAfter: options.createdAfter,
    createdBefore: options.createdBefore,
    sex: options.sex,
    idIn: options.idIn,
  })

  if (shouldPaginate && rows.length > options.limit) {
    return {
      rows: rows.slice(0, options.limit),
      hasMore: true,
    }
  }

  return {
    rows,
    hasMore: false,
  }
}

export interface PatientDirectoryStats {
  total: number
  newThisMonth: number
  upcomingPatients: number
  activeTreatmentPatients: number
}

/**
 * Directory overview aggregates (Phase 13.6.2 follow-up): four bounded
 * count/distinct queries, no per-patient requests.
 */
export async function loadPatientDirectoryStats(
  monthStartIso: string,
): Promise<PatientDirectoryStats> {
  if (!supabase) throw new Error("Database client is not configured.")
  // Exact distinct counts from SQL (patient_directory_stats). The
  // previous client-side computation over .limit(2000) id fetches
  // silently undercounted once future bookings passed 2,000 rows.
  const { data, error } = await supabase.rpc("patient_directory_stats", {
    p_month_start: monthStartIso,
  })
  if (error) throw error
  const row = Array.isArray(data) ? data[0] : data
  if (!row) throw new Error("Database client is not configured.")
  return {
    total: Number(row.total ?? 0),
    newThisMonth: Number(row.new_this_month ?? 0),
    upcomingPatients: Number(row.upcoming_patients ?? 0),
    activeTreatmentPatients: Number(row.active_treatment_patients ?? 0),
  }
}

export interface DirectoryPatientRow {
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
  last_visit_at: string | null
  next_start_at: string | null
  next_reason: string | null
  past_due_start_at: string | null
  past_due_count: number
  has_active_treatment: boolean
  active_treatment_type: string | null
}

export interface DirectoryRowResult extends DirectoryPatientRow {
  total_count: number
}

/**
 * Server-side directory query (Breakpoint II): all filters, ranking,
 * extras and the exact total in one RPC round trip. Replaces the
 * capped client id-lists and the 200-row client window — matching
 * patients are never truncated by an intermediate collection.
 */
export async function loadPatientDirectoryRpc(params: {
  query?: string
  quickFilter?: string
  sex?: string
  createdAfter?: string
  createdBefore?: string
  ageMin?: number | null
  ageMax?: number | null
  lastVisitFrom?: string
  lastVisitTo?: string
  pastDueOnly?: boolean
  noVisitsOnly?: boolean
  sortColumn?: string
  sortDir?: "asc" | "desc"
  limit: number
  offset: number
}): Promise<{ rows: DirectoryPatientRow[]; totalCount: number }> {
  if (!supabase) throw new Error("Database client is not configured.")
  const { data, error } = await supabase.rpc("patient_directory", {
    p_query: params.query?.trim() ? params.query : null,
    p_quick_filter: params.quickFilter ?? "all",
    p_sex: params.sex ?? null,
    p_created_after: params.createdAfter ?? null,
    p_created_before: params.createdBefore ?? null,
    p_age_min: params.ageMin ?? null,
    p_age_max: params.ageMax ?? null,
    p_last_visit_from: params.lastVisitFrom ?? null,
    p_last_visit_to: params.lastVisitTo ?? null,
    p_past_due_only: params.pastDueOnly ?? false,
    p_no_visits_only: params.noVisitsOnly ?? false,
    p_sort: params.sortColumn ?? "updated_at",
    p_sort_dir: params.sortDir ?? "desc",
    p_limit: params.limit,
    p_offset: params.offset,
  })
  if (error) throw error
  const typed = (data ?? []) as unknown as DirectoryRowResult[]
  const totalCount = Number(typed.find((r) => r.total_count != null)?.total_count ?? 0)
  const rows = typed
    .filter((r) => r.id != null)
    .map(({ total_count: _t, ...row }) => row as DirectoryPatientRow)
  return { rows, totalCount }
}

/** Patient ids with an upcoming (future scheduled) appointment, bounded. */
export async function loadUpcomingPatientIds(): Promise<string[]> {
  if (!supabase) return []
  const { data, error } = await supabase
    .from("appointments")
    .select("patient_id")
    .eq("status", "scheduled")
    .gte("start_at", new Date().toISOString())
    .limit(2000)
  if (error) throw error
  return [...new Set((data ?? []).map((r) => r.patient_id))]
}

/** Patient ids with a non-completed treatment, bounded. */
export async function loadActiveTreatmentPatientIds(): Promise<string[]> {
  if (!supabase) return []
  const { data, error } = await supabase
    .from("treatments")
    .select("patient_id")
    .neq("status", "completed")
    .limit(2000)
  if (error) throw error
  return [...new Set((data ?? []).map((r) => r.patient_id))]
}

/** Patient ids with an unresolved past (scheduled, already due) appointment, bounded. */
export async function loadPastDuePatientIds(): Promise<string[]> {
  if (!supabase) return []
  const { data, error } = await supabase
    .from("appointments")
    .select("patient_id")
    .eq("status", "scheduled")
    .lt("start_at", new Date().toISOString())
    .limit(2000)
  if (error) throw error
  return [...new Set((data ?? []).map((r) => r.patient_id))]
}

/** Distinct patient ids with a visit inside [fromIso, toIso] (inclusive), bounded. */
export async function loadPatientIdsWithVisitBetween(
  fromIso: string,
  toIso: string,
): Promise<string[]> {
  if (!supabase) return []
  const { data, error } = await supabase
    .from("visits")
    .select("patient_id")
    .gte("visited_at", fromIso)
    .lte("visited_at", toIso)
    .limit(2000)
  if (error) throw error
  return [...new Set((data ?? []).map((r) => r.patient_id))]
}

/**
 * Active patient ids with no recorded visit (bounded id-only scans).
 * Returns the complement set used as an idIn membership filter.
 */
export async function loadPatientIdsWithoutVisits(): Promise<string[]> {
  if (!supabase) return []
  const [patientsResult, visitsResult] = await Promise.all([
    supabase.from("patients").select("id").is("archived_at", null).limit(5000),
    supabase.from("visits").select("patient_id").limit(5000),
  ])
  if (patientsResult.error) throw patientsResult.error
  if (visitsResult.error) throw visitsResult.error
  const visited = new Set((visitsResult.data ?? []).map((r) => r.patient_id))
  return (patientsResult.data ?? []).map((r) => r.id).filter((id) => !visited.has(id))
}

// ---------------------------------------------------------------------------
// Command-palette patient index + clinical text search (search refactor).
// The palette builds a MiniSearch index client-side from this minimal,
// bounded dataset; visits/diagnoses are searched server-side via
// pg_trgm (search_clinical_text RPC), keeping PHI-heavy text off the
// client index.
// ---------------------------------------------------------------------------

const PALETTE_PATIENT_SELECT =
  "id, full_name, op_number, phone, phone_secondary, sex, date_of_birth, legacy_age_years, legacy_age_recorded_at, archived_at, updated_at"

export interface PaletteIndexData {
  rows: PalettePatientRow[]
  lastVisitById: Map<string, number>
  todayPatientIds: Set<string>
}

function kolkataTodayBounds(): { startIso: string; endIso: string } {
  const today = getTodayInKolkata()
  const startIso = `${today}T00:00:00+05:30`
  const endIso = new Date(Date.parse(startIso) + 86_400_000).toISOString()
  return { startIso, endIso }
}

export interface PaletteServerRow extends PalettePatientRow {
  last_visit_at: string | null
  has_appointment_today: boolean
}

/**
 * Server-side palette patient search (Breakpoint II): bounded
 * 25-row matches from SQL — no more 5,000-patient client index cap.
 * Empty queries return the most-recently-updated slice (the
 * palette's recents/today groups still render from their own
 * sources; this list only feeds patient hits).
 */
export async function loadPalettePatientSearch(
  query: string,
  signal?: AbortSignal,
): Promise<PaletteServerRow[]> {
  if (!supabase) throw new Error("Database client is not configured.")
  let rpc = supabase.rpc("patient_palette_search", { p_query: query || null })
  if (signal) rpc = rpc.abortSignal(signal)
  const { data, error } = await rpc
  if (error) throw error
  return (data ?? []) as unknown as PaletteServerRow[]
}

/**
 * Minimal patient dataset for the in-memory palette index, plus latest
 * visit per patient and today's scheduled-appointment patient ids.
 * Bounded at 5,000 patients (single-clinic scale); beyond that the
 * palette index covers the most recently updated slice.
 * @deprecated Palette UI now uses loadPalettePatientSearch; kept for
 * the recents/today warm path tests only.
 */
export async function loadPalettePatientIndex(signal?: AbortSignal): Promise<PaletteIndexData> {
  if (!supabase) throw new Error("Database client is not configured.")
  const rows: PalettePatientRow[] = []
  for (let offset = 0; offset < 5000; offset += 1000) {
    let query = supabase
      .from("patients")
      .select(PALETTE_PATIENT_SELECT)
      .order("updated_at", { ascending: false })
      .order("id")
      .range(offset, offset + 999)
    if (signal) query = query.abortSignal(signal)
    const { data, error } = await query
    if (error) throw error
    rows.push(...((data ?? []) as PalettePatientRow[]))
    if (!data || data.length < 1000) break
  }

  const { startIso, endIso } = kolkataTodayBounds()
  let visitsQuery = supabase
    .from("visits")
    .select("patient_id, visited_at")
    .order("visited_at", { ascending: false })
    .limit(5000)
  if (signal) visitsQuery = visitsQuery.abortSignal(signal)
  let todayQuery = supabase
    .from("appointments")
    .select("patient_id")
    .eq("status", "scheduled")
    .gte("start_at", startIso)
    .lt("start_at", endIso)
    .limit(2000)
  if (signal) todayQuery = todayQuery.abortSignal(signal)
  const [visitsResult, todayResult] = await Promise.all([visitsQuery, todayQuery])
  if (visitsResult.error) throw visitsResult.error
  if (todayResult.error) throw todayResult.error

  const lastVisitById = new Map<string, number>()
  for (const row of visitsResult.data ?? []) {
    if (!lastVisitById.has(row.patient_id)) {
      lastVisitById.set(row.patient_id, Date.parse(row.visited_at))
    }
  }
  return {
    rows,
    lastVisitById,
    todayPatientIds: new Set((todayResult.data ?? []).map((r) => r.patient_id)),
  }
}

/** Today's appointments for the palette's empty-query group. */
export async function loadTodayPaletteAppointments(signal?: AbortSignal): Promise<PaletteAppointmentResult[]> {
  if (!supabase) throw new Error("Database client is not configured.")
  const { startIso, endIso } = kolkataTodayBounds()
  let query = supabase
    .from("appointments")
    .select("id, patient_id, start_at, reason, status, patients(full_name, op_number)")
    .gte("start_at", startIso)
    .lt("start_at", endIso)
    .order("start_at", { ascending: true })
    .limit(6)
  if (signal) query = query.abortSignal(signal)
  const { data, error } = await query
  if (error) throw error
  return (data ?? []).map((row) => {
    const r = row as unknown as {
      id: string
      patient_id: string
      start_at: string
      reason: string | null
      status: string
      patients: { full_name: string } | { full_name: string }[] | null
    }
    const patient = Array.isArray(r.patients) ? r.patients[0] : r.patients
    return {
      id: r.id,
      patient_id: r.patient_id,
      patient_name: patient?.full_name ?? "Patient",
      date: isoToKolkataParts(r.start_at).date,
      start_at: r.start_at,
      reason: r.reason,
      status: r.status,
    }
  })
}

export interface ClinicalTextHit {
  patient_id: string
  patient_name: string
  op_number: string
  snippet: string
  source: string
  score: number
}

/** Server-side pg_trgm search over visit diagnoses/complaints and treatments. */
export async function searchClinicalText(
  query: string,
  signal?: AbortSignal,
): Promise<ClinicalTextHit[]> {
  if (!supabase) throw new Error("Database client is not configured.")
  const trimmed = query.trim()
  if (trimmed.length < 3) return []
  let builder = supabase.rpc("search_clinical_text", { p_query: trimmed })
  if (signal) builder = builder.abortSignal(signal)
  const { data, error } = await builder
  if (error) throw error
  return (data ?? []) as ClinicalTextHit[]
}

// ---------------------------------------------------------------------------
// Search-selection telemetry: query LENGTH, chosen rank, and time-to-select
// only — never the query text (it can contain phone fragments). Stored
// locally per signed-in user, capped at 100, dropped on user switch.
// ---------------------------------------------------------------------------

const SELECTION_LOG_KEY = "dentallife:search-selections"

export interface PaletteSelectionEntry {
  /** Query length in characters (content never stored). */
  len: number
  /** Zero-based rank of the selected result, or -1 for non-patient picks. */
  rank: number
  /** Milliseconds from first keystroke to selection. */
  ms: number
}

export function recordPaletteSelection(userId: string, entry: PaletteSelectionEntry): void {
  if (!userId || userId === "anonymous") return
  try {
    const raw = window.localStorage.getItem(SELECTION_LOG_KEY)
    const parsed = raw ? (JSON.parse(raw) as { userId?: string; entries?: PaletteSelectionEntry[] }) : null
    const entries =
      parsed?.userId === userId && Array.isArray(parsed.entries) ? parsed.entries : []
    entries.push(entry)
    window.localStorage.setItem(
      SELECTION_LOG_KEY,
      JSON.stringify({ userId, entries: entries.slice(-100) }),
    )
  } catch {
    // Storage unavailable — telemetry is best-effort only.
  }
}
