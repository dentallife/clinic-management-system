import MiniSearch from "minisearch"
import { parsePhoneNumberFromString } from "libphonenumber-js/min"

/**
 * Patient search engine for the command palette (Experience Polish):
 * intent routing -> inverted-index recall -> lexicographic tier ranking
 * with a bounded recency multiplier.
 *
 * Clinical-safety invariants:
 * - Digit-only queries NEVER fuzzy-match: OP numbers and phone digits
 *   match exact / prefix / suffix only, so a typo can never open the
 *   wrong record.
 * - Transliteration folding is retrieval-only; tier 2 uses unfolded
 *   prefix checks, so exact spellings always outrank folded ones.
 * - Non-Latin combining marks are preserved (only Latin diacritics in
 *   U+0300–U+036F are stripped), so Indic vowel signs survive.
 * - Archived patients are demoted, never hidden.
 */

export const SEARCH_HONORIFICS = new Set([
  "mr", "mrs", "ms", "miss", "dr", "smt", "thiru", "master", "mstr",
])

/** Query-time/index-time identical normalization. */
export function normalizeSearchBase(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()
}

/**
 * Deterministic transliteration folding for Indian names. Order matters:
 * ksh before sh. Retrieval-only (MiniSearch processTerm); ranking tiers
 * compare unfolded tokens so exact spellings win.
 */
export function foldTransliteration(value: string): string {
  return normalizeSearchBase(value)
    .replace(/ksh/g, "x")
    .replace(/sh/g, "s")
    .replace(/([tdkgb])h/g, "$1")
    .replace(/ee/g, "i")
    .replace(/oo/g, "u")
    .replace(/au/g, "o")
    .replace(/o/g, "u")
    .replace(/aa/g, "a")
    .replace(/w/g, "v")
    .replace(/([a-z])\1+/g, "$1")
}

/** Base tokens with honorifics dropped (shared by palette + directory). */
export function patientQueryTokens(raw: string): string[] {
  return normalizeSearchBase(raw)
    .split(/[\s-]+/)
    .filter((token) => token.length > 0 && !SEARCH_HONORIFICS.has(token))
}

export type PatientQueryIntent = "empty" | "identifier" | "text"

/**
 * Stage 1 routing: digits/hyphens/spaces/plus only -> identifier path.
 * Anything with letters goes to the text path (digit tokens inside it
 * still match exactly via the index's per-term fuzzy=0 rule).
 */
export function classifyPatientQuery(raw: string): PatientQueryIntent {
  const q = raw.trim()
  if (!q) return "empty"
  if (/^[\d\s+-]+$/.test(q) && q.replace(/\D/g, "").length >= 1) return "identifier"
  return "text"
}

/** IN-normalized national number via libphonenumber, digits fallback. */
export function nationalPhoneDigits(raw: string | null | undefined): string {
  if (!raw) return ""
  try {
    const parsed = parsePhoneNumberFromString(raw, "IN")
    if (parsed?.nationalNumber) return parsed.nationalNumber
  } catch {
    // fall through to digit extraction
  }
  return raw.replace(/\D/g, "").slice(-10)
}

export interface PalettePatientRow {
  id: string
  full_name: string
  op_number: string
  phone: string | null
  phone_secondary: string | null
  sex: string | null
  date_of_birth: string | null
  legacy_age_years: number | null
  legacy_age_recorded_at: string | null
  archived_at: string | null
  updated_at: string
}

export interface PatientSearchDoc {
  id: string
  name: string
  op: string
  opDigits: string
  phone10: string
  phoneTail: string
  nameTokens: string[]
  archived: boolean
  lastVisit: number
  secondaryLine: string
}

export interface ScoredPatientHit {
  doc: PatientSearchDoc
  tier: number
  score: number
}

export interface PatientSearchIndex {
  ms: MiniSearch<PatientSearchDoc>
  docs: PatientSearchDoc[]
  byId: Map<string, PatientSearchDoc>
}

function ageLabel(row: PalettePatientRow, now: Date): string | null {
  if (row.date_of_birth) {
    const dob = new Date(row.date_of_birth)
    if (!Number.isNaN(dob.getTime())) {
      let years = now.getFullYear() - dob.getFullYear()
      const monthDiff = now.getMonth() - dob.getMonth()
      if (monthDiff < 0 || (monthDiff === 0 && now.getDate() < dob.getDate())) years--
      if (years >= 0) return `${years}y`
    }
  }
  if (typeof row.legacy_age_years === "number") return `${row.legacy_age_years}y`
  return null
}

function sexLabel(sex: string | null): string | null {
  if (!sex) return null
  const s = sex.toLowerCase()
  if (s.startsWith("f")) return "Female"
  if (s.startsWith("m")) return "Male"
  return "Other"
}

function formatLastVisit(epochMs: number): string | null {
  if (!epochMs) return null
  return new Date(epochMs).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })
}

/** Server palette row (patient_palette_search RPC) → render doc. */
export interface PaletteServerDocRow {
  id: string
  op_number: string
  full_name: string
  phone: string | null
  phone_secondary: string | null
  sex: string | null
  date_of_birth: string | null
  legacy_age_years: number | null
  legacy_age_recorded_at: string | null
  archived_at: string | null
  updated_at: string
  last_visit_at: string | null
  has_appointment_today: boolean
}

export function paletteRowToDoc(row: PaletteServerDocRow, now = new Date()): PatientSearchDoc {
  const phone10 = nationalPhoneDigits(row.phone) || nationalPhoneDigits(row.phone_secondary)
  const lastVisit = row.last_visit_at ? Date.parse(row.last_visit_at) : 0
  const secondaryParts = [
    `OP ${row.op_number}`,
    [ageLabel(row, now), sexLabel(row.sex)].filter(Boolean).join(" "),
    phone10 ? `••••${phone10.slice(-4)}` : null,
    lastVisit ? `Last visit ${formatLastVisit(lastVisit)}` : "No visits yet",
  ].filter(Boolean)
  return {
    id: row.id,
    name: row.full_name,
    op: row.op_number,
    opDigits: row.op_number.replace(/\D/g, ""),
    phone10,
    phoneTail: phone10.slice(-4),
    nameTokens: normalizeSearchBase(row.full_name)
      .split(/[\s-]+/)
      .filter((token) => token.length > 0 && !SEARCH_HONORIFICS.has(token)),
    archived: Boolean(row.archived_at),
    lastVisit,
    secondaryLine: secondaryParts.join(" · "),
  }
}

/**
 * Score server palette rows with the same tiers/recency rules the
 * client index used. Server order is updated_at desc; tiers reorder
 * exact identifiers first, recency breaks ties within a tier.
 */
export function scorePaletteServerHits(
  rows: readonly PaletteServerDocRow[],
  rawQuery: string,
  opts: { todayIds?: ReadonlySet<string>; now?: number; limit?: number } = {},
): ScoredPatientHit[] {
  const now = opts.now ?? Date.now()
  const todayIds = opts.todayIds ?? new Set(rows.filter((r) => r.has_appointment_today).map((r) => r.id))
  const limit = opts.limit ?? 8
  const q = rawQuery.trim()
  if (!q) return []
  const digits = q.replace(/\D/g, "")
  const identifier = classifyPatientQuery(q) === "identifier"
  return rows
    .map((row, index) => {
      const doc = paletteRowToDoc(row, new Date(now))
      let tier: number
      if (identifier) {
        if (doc.opDigits === digits) tier = 0
        else if (doc.opDigits.startsWith(digits) || doc.opDigits.endsWith(digits) || doc.phone10.endsWith(digits)) tier = 1
        else if (doc.phone10.startsWith(digits)) tier = 2
        else tier = 3
      } else {
        const qTokens = patientQueryTokens(q)
        tier = qTokens.length > 0 && qTokens.every((t) => tokenCovered(t, doc)) ? 2 : 3
      }
      const archivedPenalty = doc.archived ? 0.5 : 1
      return { doc, tier, score: recencyBoost(doc, todayIds, now) * archivedPenalty, index }
    })
    .sort((a, b) => a.tier - b.tier || b.score - a.score || a.index - b.index)
    .slice(0, limit)
    .map(({ doc, tier, score }) => ({ doc, tier, score }))
}

export function buildPatientIndex(
  rows: PalettePatientRow[],
  lastVisitById: Map<string, number>,
): PatientSearchIndex {
  const now = new Date()
  const docs: PatientSearchDoc[] = rows.map((row) => {
    const phone10 = nationalPhoneDigits(row.phone) || nationalPhoneDigits(row.phone_secondary)
    const lastVisit = lastVisitById.get(row.id) ?? 0
    const secondaryParts = [
      `OP ${row.op_number}`,
      [ageLabel(row, now), sexLabel(row.sex)].filter(Boolean).join(" "),
      phone10 ? `••••${phone10.slice(-4)}` : null,
      lastVisit ? `Last visit ${formatLastVisit(lastVisit)}` : "No visits yet",
    ].filter(Boolean)
    return {
      id: row.id,
      name: row.full_name,
      op: row.op_number,
      opDigits: row.op_number.replace(/\D/g, ""),
      phone10,
      phoneTail: phone10.slice(-4),
      nameTokens: normalizeSearchBase(row.full_name)
        .split(/[\s-]+/)
        .filter((token) => token.length > 0 && !SEARCH_HONORIFICS.has(token)),
      archived: Boolean(row.archived_at),
      lastVisit,
      secondaryLine: secondaryParts.join(" · "),
    }
  })

  const ms = new MiniSearch<PatientSearchDoc>({
    fields: ["name", "op", "phoneTail", "phone10"],
    storeFields: ["id"],
    processTerm: (term) => {
      const folded = foldTransliteration(term)
      return SEARCH_HONORIFICS.has(folded) ? null : folded
    },
    searchOptions: {
      prefix: (term) => term.length >= 2,
      fuzzy: (term) => (/\d/.test(term) ? 0 : term.length <= 3 ? 0 : term.length <= 7 ? 1 : 2),
      combineWith: "AND",
      boost: { op: 5, name: 2, phoneTail: 3, phone10: 3 },
    },
  })
  ms.addAll(docs)
  return { ms, docs, byId: new Map(docs.map((d) => [d.id, d])) }
}

const FOURTEEN_DAYS_MS = 14 * 86_400_000

function recencyBoost(doc: PatientSearchDoc, todayIds: ReadonlySet<string>, now: number): number {
  const alpha = todayIds.has(doc.id) ? 0.6 : 0.3
  if (!doc.lastVisit) return 1
  return 1 + alpha * Math.exp(-(now - doc.lastVisit) / FOURTEEN_DAYS_MS)
}

function tokenCovered(token: string, doc: PatientSearchDoc): boolean {
  if (/^\d+$/.test(token)) {
    return (
      doc.opDigits.includes(token) ||
      doc.phone10.includes(token) ||
      doc.op.toLowerCase().includes(token)
    )
  }
  return doc.nameTokens.some((nameToken) => nameToken.startsWith(token))
}

export function searchPatientIndex(
  index: PatientSearchIndex,
  rawQuery: string,
  opts: { todayIds?: ReadonlySet<string>; now?: number; limit?: number } = {},
): ScoredPatientHit[] {
  const now = opts.now ?? Date.now()
  const todayIds = opts.todayIds ?? new Set<string>()
  const limit = opts.limit ?? 8
  const q = rawQuery.trim()
  if (!q) return []

  // Stage 1 — identifier path: exact/prefix/suffix only, never fuzzy.
  if (classifyPatientQuery(q) === "identifier") {
    const digits = q.replace(/\D/g, "")
    if (digits.length < 3) return []
    const hits: ScoredPatientHit[] = []
    for (const doc of index.docs) {
      let tier = 9
      if (doc.opDigits === digits) tier = 0
      else if (doc.opDigits.startsWith(digits) || doc.opDigits.endsWith(digits)) tier = 1
      else if (doc.phone10.endsWith(digits)) tier = 1
      else if (doc.phone10.startsWith(digits)) tier = 2
      if (tier >= 9) continue
      const archivedPenalty = doc.archived ? 0.5 : 1
      hits.push({ doc, tier, score: recencyBoost(doc, todayIds, now) * archivedPenalty })
    }
    return hits
      .sort((a, b) => a.tier - b.tier || b.score - a.score || b.doc.lastVisit - a.doc.lastVisit)
      .slice(0, limit)
  }

  // Stage 2 — recall via the inverted index (AND, folded, length-scaled fuzzy).
  const minisearchHits = index.ms.search(q)
  if (minisearchHits.length === 0) return []

  // Stage 3 — lexicographic tiers, then bounded-recency score.
  const qTokens = patientQueryTokens(q)
  return minisearchHits
    .map((hit) => {
      const doc = index.byId.get(hit.id)
      if (!doc) return null
      const everyTokenPrefix = qTokens.length > 0 && qTokens.every((token) => tokenCovered(token, doc))
      const tier = everyTokenPrefix ? 2 : 3
      const archivedPenalty = doc.archived ? 0.5 : 1
      return { doc, tier, score: hit.score * recencyBoost(doc, todayIds, now) * archivedPenalty }
    })
    .filter((hit): hit is ScoredPatientHit => hit !== null)
    .sort((a, b) => a.tier - b.tier || b.score - a.score)
    .slice(0, limit)
}

/**
 * Highlight ranges for a name/value: literal token substrings plus
 * whole-token folded-prefix matches. Ranges are [start, end) pairs in
 * the ORIGINAL string, merged and sorted.
 */
export function getHighlightRanges(text: string, rawQuery: string): { start: number; end: number }[] {
  const tokens = patientQueryTokens(rawQuery)
  if (tokens.length === 0) return []
  const lower = text.toLowerCase()
  const ranges: { start: number; end: number }[] = []
  for (const token of tokens) {
    const idx = lower.indexOf(token)
    if (idx >= 0) ranges.push({ start: idx, end: idx + token.length })
  }
  // Folded whole-token matches (e.g. query "laxmi" against "Lakshmi").
  const wordRe = /[^\s-]+/g
  let match: RegExpExecArray | null
  const foldedTokens = tokens.map((t) => foldTransliteration(t))
  while ((match = wordRe.exec(text)) !== null) {
    const foldedWord = foldTransliteration(match[0])
    if (foldedTokens.some((ft) => ft.length > 0 && foldedWord.startsWith(ft))) {
      ranges.push({ start: match.index, end: match.index + match[0].length })
    }
  }
  ranges.sort((a, b) => a.start - b.start)
  const merged: { start: number; end: number }[] = []
  for (const range of ranges) {
    const last = merged[merged.length - 1]
    if (last && range.start < last.end) last.end = Math.max(last.end, range.end)
    else merged.push({ ...range })
  }
  return merged
}

/** Two hits are ambiguous for auto-open when names fold-equal and scores are within ~10%. */
export function isAmbiguousTopPair(hits: readonly ScoredPatientHit[]): boolean {
  if (hits.length < 2) return false
  const [a, b] = hits
  if (!a || !b) return false
  if (foldTransliteration(a.doc.name) !== foldTransliteration(b.doc.name)) return false
  const top = Math.max(a.score, b.score)
  if (top <= 0) return false
  return Math.min(a.score, b.score) / top >= 0.9
}
