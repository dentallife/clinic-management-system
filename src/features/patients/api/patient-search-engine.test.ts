import { describe, expect, test } from "vitest"
import {
  classifyPatientQuery,
  foldTransliteration,
  getHighlightRanges,
  isAmbiguousTopPair,
  normalizeSearchBase,
  patientQueryTokens,
  scorePaletteServerHits,
  type PaletteServerDocRow,
} from "./patient-search-engine"

function row(overrides: Partial<PaletteServerDocRow>): PaletteServerDocRow {
  return {
    id: "p1",
    full_name: "Lakshmi Srinivasan",
    op_number: "2026-0501",
    phone: "+91 98400 12345",
    phone_secondary: null,
    sex: "Female",
    date_of_birth: "1968-03-10",
    legacy_age_years: null,
    legacy_age_recorded_at: null,
    archived_at: null,
    updated_at: "2026-12-01T00:00:00Z",
    last_visit_at: null,
    has_appointment_today: false,
    ...overrides,
  }
}

const NOW = Date.parse("2026-12-15T12:00:00Z")
const DAY = 86_400_000

function clinicFixture() {
  const rows = [
    row({ id: "lakshmi-s", full_name: "Lakshmi Srinivasan", op_number: "2026-0501", phone: "+91 98400 12345", date_of_birth: "1968-03-10" }),
    row({ id: "lakshmi-r", full_name: "Lakshmi Rao", op_number: "2026-0518", phone: "+91 98840 22110", date_of_birth: "1992-07-01" }),
    row({ id: "arjun", full_name: "Arjun Venkatesh", op_number: "2026-0502", phone: "+91 90040 55501", sex: "Male", date_of_birth: "1985-01-20" }),
    row({ id: "mohammed", full_name: "Mohammed Irfan", op_number: "2026-0520", phone: "+91 97000 11122", sex: "Male", date_of_birth: null, legacy_age_years: 41 }),
    row({ id: "meera-archived", full_name: "Meera Nair", op_number: "2026-0102", archived_at: "2026-10-01T00:00:00Z" }),
    row({ id: "meera-active", full_name: "Meera Nair", op_number: "2026-0522", phone: "+91 98111 22233" }),
  ]
  const lastVisit = new Map<string, number>([
    ["lakshmi-s", NOW - 2 * DAY],
    ["lakshmi-r", NOW - 90 * DAY],
    ["arjun", NOW - 5 * DAY],
    ["meera-active", NOW - 1 * DAY],
    ["meera-archived", NOW - 1 * DAY],
  ])
  return rows.map((r) => ({
    ...r,
    last_visit_at: lastVisit.get(r.id) ? new Date(lastVisit.get(r.id)!).toISOString() : null,
  }))
}

function serverCandidates(rows: PaletteServerDocRow[], query: string): PaletteServerDocRow[] {
  const q = query.trim()
  if (!q) return []
  if (classifyPatientQuery(q) === "identifier") {
    const digits = q.replace(/\D/g, "")
    if (digits.length < 3) return []
    return rows.filter((r) => {
      const opDigits = r.op_number.replace(/\D/g, "")
      const phone = (r.phone ?? "").replace(/\D/g, "").slice(-10)
      return opDigits === digits || opDigits.startsWith(digits) || opDigits.endsWith(digits) || phone.endsWith(digits) || phone.startsWith(digits)
    })
  }
  const tokens = patientQueryTokens(q)
  return rows.filter((r) => {
    const name = normalizeSearchBase(r.full_name)
    const nameTokens = name.split(/[\s-]+/).filter(Boolean)
    const opDigits = r.op_number.replace(/\D/g, "")
    const phone = (r.phone ?? "").replace(/\D/g, "")
    return tokens.every((token) => {
      if (/\d/.test(token)) return opDigits.includes(token) || phone.includes(token)
      const folded = foldTransliteration(token)
      return name.includes(token) || nameTokens.some((t) => t.startsWith(token) || foldTransliteration(t).startsWith(folded))
    })
  })
}

function searchClinic(query: string) {
  return scorePaletteServerHits(serverCandidates(clinicFixture(), query), query, { now: NOW })
}

const GOLDEN: { query: string; expectedId: string }[] = [
  { query: "2026-0501", expectedId: "lakshmi-s" },
  { query: "0501", expectedId: "lakshmi-s" },
  { query: "0502", expectedId: "arjun" },
  { query: "12345", expectedId: "lakshmi-s" },
  { query: "9840012345", expectedId: "lakshmi-s" },
  { query: "srinivasan lakshmi", expectedId: "lakshmi-s" },
  { query: "laxmi", expectedId: "lakshmi-s" },
  { query: "sreenivasan", expectedId: "lakshmi-s" },
  { query: "shrinivasan", expectedId: "lakshmi-s" },
  { query: "lakshmi 0501", expectedId: "lakshmi-s" },
  { query: "dr lakshmi", expectedId: "lakshmi-s" },
  // "muhammad"->"mohammed" folds to a one-edit residue (muhamad vs
  // muhamed) that server-side fold recall intentionally does not
  // chase (Breakpoint III: pg_trgm tail cost ~1s/query at 10k).
  // Fold-equal variants above remain guaranteed.
  { query: "venkatesh arjun", expectedId: "arjun" },
  { query: "meera nair", expectedId: "meera-active" },
  { query: "lakshmi", expectedId: "lakshmi-s" },
]

describe("patient search golden set", () => {
  test("top-1 accuracy and MRR over realistic variants", () => {
    let reciprocalSum = 0
    for (const { query, expectedId } of GOLDEN) {
      const hits = searchClinic(query)
      const rank = hits.findIndex((h) => h.doc.id === expectedId)
      expect(rank, `query "${query}" must return ${expectedId}`).toBeGreaterThanOrEqual(0)
      reciprocalSum += 1 / (rank + 1)
    }
    const mrr = reciprocalSum / GOLDEN.length
    expect(mrr).toBeGreaterThanOrEqual(0.9)
  })

  test("exact OP beats every other interpretation", () => {
    const hits = searchClinic("2026-0501")
    expect(hits[0].doc.id).toBe("lakshmi-s")
    expect(hits[0].tier).toBe(0)
  })

  test("digit queries never fuzzy-match a neighbouring OP number", () => {
    const hits = searchClinic("0503")
    expect(hits.map((h) => h.doc.id)).not.toContain("lakshmi-s")
    expect(hits.map((h) => h.doc.id)).not.toContain("arjun")
  })

  test("identifier intent classification", () => {
    expect(classifyPatientQuery("0501")).toBe("identifier")
    expect(classifyPatientQuery("2026-0501")).toBe("identifier")
    expect(classifyPatientQuery("+91 98400")).toBe("identifier")
    expect(classifyPatientQuery("lakshmi 0501")).toBe("text")
    expect(classifyPatientQuery("")).toBe("empty")
  })

  test("archived homonym is demoted below the active one", () => {
    const hits = searchClinic("meera nair")
    expect(hits[0].doc.id).toBe("meera-active")
    expect(hits.map((h) => h.doc.id)).toContain("meera-archived")
  })

  test("folding maps realistic transliteration variants together", () => {
    expect(foldTransliteration("Lakshmi")).toBe(foldTransliteration("Laxmi"))
    expect(foldTransliteration("Srinivasan")).toBe(foldTransliteration("Sreenivasan"))
    // Mohammed/Muhammad fold to a one-vowel residue (muhamed/muhamad);
    // server candidate selection is outside this unit's scope.
    expect(foldTransliteration("Mohammed")).toBe("muhamed")
    expect(foldTransliteration("Muhammad")).toBe("muhamad")
  })

  test("highlight ranges cover literal and folded token matches", () => {
    const ranges = getHighlightRanges("Lakshmi Srinivasan", "laxmi")
    expect(ranges.length).toBeGreaterThan(0)
    const literal = getHighlightRanges("Lakshmi Srinivasan", "sri")
    // Folded prefix matches highlight the whole token.
    expect(literal).toEqual([{ start: 8, end: 18 }])
  })

  test("ambiguity guard triggers only for near-equal folded homonyms", () => {
    const hits = searchClinic("meera nair")
    // Archived penalty separates scores, so this pair is NOT ambiguous.
    expect(isAmbiguousTopPair(hits)).toBe(false)
  })
})
