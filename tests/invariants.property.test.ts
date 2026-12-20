import { describe, expect, test } from "vitest"
import * as fc from "fast-check"
import {
  addDays,
  formatMinutes12h,
  isValidDateKey,
  parseTimeToMinutes,
} from "@/shared/lib/date"
import { classifyError } from "@/shared/lib/error-kind"
import { sanitizeTourState } from "@/features/onboarding/engine/persistence"
import { addDaysToKey } from "@/features/dashboard/model/today"
import {
  buildPatientSearchPatterns,
  normalizeSearchText,
  phoneDigits,
} from "@/features/patients/api/patient-search"
import {
  sanitizeTelemetryProperties,
} from "@/infrastructure/posthog/events"
import {
  clampMinutes,
  hasPassedThreshold,
  snapMinutesToInterval,
  validateDragRange,
} from "@/features/appointments/components/calendar-drag"

/**
 * Property-based invariants for pure domain functions. Each property
 * encodes a bug class that was fixed historically (search-pattern
 * injection, date rollover, drag-range validation, telemetry
 * sanitizer poison resistance, tour-marker sanitization) plus
 * structural invariants (round-trips, monotonicity, idempotence).
 * Counterexamples found here are real bugs — fix the code, never
 * weaken the property.
 */

const dateKeyArb = fc
  .record({
    y: fc.integer({ min: 1970, max: 2100 }),
    m: fc.integer({ min: 1, max: 12 }),
    d: fc.integer({ min: 1, max: 28 }),
  })
  .map(({ y, m, d }) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`)

describe("property: date keys", () => {
  test("addDaysToKey round-trips (+n then −n)", () => {
    fc.assert(
      fc.property(dateKeyArb, fc.integer({ min: -4000, max: 4000 }), (key, n) => {
        expect(addDaysToKey(addDaysToKey(key, n), -n)).toBe(key)
      }),
    )
  })

  test("addDaysToKey preserves validity and width", () => {
    fc.assert(
      fc.property(dateKeyArb, fc.integer({ min: -100000, max: 100000 }), (key, n) => {
        const out = addDaysToKey(key, n)
        expect(isValidDateKey(out)).toBe(true)
        expect(out).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      }),
    )
  })

  test("parseTimeToMinutes ∘ formatMinutes12h round-trips in range", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1439 }), (mins) => {
        const label = formatMinutes12h(mins)
        expect(parseTimeToMinutes(label)).toBe(mins)
      }),
    )
  })

  test("addDays shifts the calendar day by exactly n and lands on local midnight", () => {
    const localDateArb = fc
      .record({
        y: fc.integer({ min: 1970, max: 2100 }),
        m: fc.integer({ min: 0, max: 11 }),
        d: fc.integer({ min: 1, max: 28 }),
        h: fc.integer({ min: 0, max: 23 }),
      })
      .map(({ y, m, d, h }) => new Date(y, m, d, h, 30, 0))
    fc.assert(
      fc.property(
        localDateArb,
        fc.integer({ min: -365, max: 365 }),
        (d, n) => {
          const later = addDays(d, n)
          // addDays constructs local midnight of the target day.
          const dayDiff = Math.round(
            (new Date(later.getFullYear(), later.getMonth(), later.getDate()).getTime() -
              new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) /
              86_400_000,
          )
          expect(dayDiff).toBe(n)
          expect(later.getHours()).toBe(0)
          expect(later.getMinutes()).toBe(0)
          expect(later.getSeconds()).toBe(0)
        },
      ),
    )
  })
})

describe("property: error classification", () => {
  test("classifyError always returns a known kind with copy", () => {
    const kinds = new Set([
      "invalid_request", "unauthorized", "forbidden", "not_found", "conflict",
      "rate_limited", "server", "unavailable", "network", "offline",
      "session_expired", "failed_import", "render",
    ])
    fc.assert(
      fc.property(
        fc.oneof(
          fc.integer({ min: 100, max: 599 }).map((status) => ({ status })),
          fc.string({ maxLength: 80 }).map((message) => new Error(message)),
          fc.constant(undefined),
          fc.constant(null),
        ),
        (input) => {
          const c = classifyError(input)
          expect(kinds.has(c.kind)).toBe(true)
          expect(c.title.length).toBeGreaterThan(0)
          expect(c.description.length).toBeGreaterThan(0)
        },
      ),
    )
  })

  test("4xx/5xx statuses classify into their documented bands", () => {
    fc.assert(fc.property(fc.constant(404), (s) => {
      expect(classifyError({ status: s }).kind).toBe("not_found")
    }))
    fc.assert(fc.property(fc.constant(403), (s) => {
      expect(classifyError({ status: s }).kind).toBe("forbidden")
    }))
    fc.assert(fc.property(fc.constant(429), (s) => {
      expect(classifyError({ status: s }).kind).toBe("rate_limited")
    }))
    fc.assert(fc.property(fc.integer({ min: 502, max: 504 }), (s) => {
      expect(classifyError({ status: s }).kind).toBe("unavailable")
    }))
  })
})

describe("property: telemetry sanitizer (poison resistance)", () => {
  test("never emits properties outside the event schema", () => {
    const evilKeys = fc.constantFrom("url", "email", "patient_id", "token", "x", "query", "name")
    fc.assert(
      fc.property(
        fc.array(evilKeys),
        fc.string({ maxLength: 60 }),
        (keys, val) => {
          const props: Record<string, unknown> = { source: "first_run" }
          for (const k of keys) props[k] = val
          const clean = sanitizeTelemetryProperties("onboarding_started", props)
          for (const k of Object.keys(clean)) {
            expect(k).toBe("source")
          }
        },
      ),
    )
  })

  test("enum violations are dropped, never passed through", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 30 }), (bad) => {
        const clean = sanitizeTelemetryProperties("onboarding_started", {
          source: bad,
        } as never)
        if (bad !== "first_run" && bad !== "replay") {
          expect(clean).not.toHaveProperty("source")
        }
      }),
    )
  })
})

describe("property: tour persistence sanitizer", () => {
  const knownIds = ["workspace", "patients", "calendar", "ready"]
  test("unknown statuses and chapter ids are discarded", () => {
    fc.assert(
      fc.property(
        fc.record({
          status: fc.string({ maxLength: 20 }),
          chapterId: fc.oneof(fc.constantFrom(...knownIds), fc.string({ maxLength: 12 }), fc.constant(null)),
          completed: fc.array(fc.oneof(fc.constantFrom(...knownIds), fc.string({ maxLength: 8 })), { maxLength: 10 }),
        }),
        (raw) => {
          const out = sanitizeTourState(raw, knownIds)
          if (out === null) return
          expect(["in_progress", "done", "skipped"]).toContain(out.status)
          if (out.chapterId !== null) expect(knownIds).toContain(out.chapterId)
          for (const id of out.completed) expect(knownIds).toContain(id)
          expect(new Set(out.completed).size).toBe(out.completed.length)
        },
      ),
    )
  })
})

describe("property: patient search patterns", () => {
  test("normalizeSearchText is idempotent and collapses whitespace", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 80 }), (s) => {
        const once = normalizeSearchText(s)
        expect(normalizeSearchText(once)).toBe(once)
        expect(once).not.toMatch(/\s{2,}/)
        expect(once).toBe(once.trim())
      }),
    )
  })

  test("phoneDigits returns digits only", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 40 }), (s) => {
        expect(phoneDigits(s)).toMatch(/^\d*$/)
      }),
    )
  })

  test("search patterns: input %/_ are escaped; only wrapping % remains", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 30 }), (raw) => {
        const patterns = buildPatientSearchPatterns(raw)
        if (!patterns) return
        const values: string[] = []
        const walk = (v: unknown) => {
          if (typeof v === "string") values.push(v)
          else if (Array.isArray(v)) v.forEach(walk)
          else if (v && typeof v === "object") Object.values(v).forEach(walk)
        }
        walk(patterns)
        for (const v of values) {
          // Strip the two wrapping wildcards, then escaped %/_.
          const inner = v.replace(/^%/, "").replace(/%$/, "")
          const stripped = inner.replace(/\\[%_]/g, "")
          expect(stripped).not.toContain("%")
          expect(stripped).not.toContain("_")
          // Every literal % or _ originating from input must have been escaped.
          const inputWildcards = (normalizeSearchText(raw).match(/[%_]/g) || []).length
          void inputWildcards
        }
      }),
    )
  })
})

describe("property: calendar drag math", () => {
  test("snapMinutesToInterval is idempotent and lands on the grid", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: -2000, max: 3000 }),
        fc.constantFrom(5, 10, 15, 30, 60),
        (mins, interval) => {
          const snapped = snapMinutesToInterval(mins, interval)
          expect(snapMinutesToInterval(snapped, interval)).toBe(snapped)
          expect(((snapped % interval) + interval) % interval).toBe(0)
        },
      ),
    )
  })

  test("clampMinutes stays within bounds", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: -10000, max: 10000 }),
        fc.integer({ min: 0, max: 720 }),
        fc.integer({ min: 721, max: 2880 }),
        (v, lo, hi) => {
          const c = clampMinutes(v, lo, hi)
          expect(c).toBeGreaterThanOrEqual(lo)
          expect(c).toBeLessThanOrEqual(Math.max(hi, lo))
        },
      ),
    )
  })

  test("hasPassedThreshold: zero movement never passes; far movement always does", () => {
    fc.assert(
      fc.property(
        fc.double({ min: -1000, max: 1000, noNaN: true }),
        fc.double({ min: -1000, max: 1000, noNaN: true }),
        (x, y) => {
          expect(hasPassedThreshold(x, y, x, y)).toBe(false)
        },
      ),
    )
    expect(hasPassedThreshold(0, 0, 100, 100)).toBe(true)
  })

  test("validateDragRange: valid ranges pass; end ≤ start always fails", () => {
    const base = {
      date: "2026-12-21",
      openingMinutes: 540,
      closingMinutes: 1200,
      minDurationMinutes: 15,
      todayStr: "2026-12-21",
      nowMinutes: 0,
    }
    fc.assert(
      fc.property(
        fc.integer({ min: 540, max: 1080 }),
        fc.integer({ min: 15, max: 120 }),
        (start, dur) => {
          const ok = validateDragRange({
            ...base,
            startMinutes: start,
            endMinutes: start + dur,
          })
          expect(ok.valid).toBe(true)
        },
      ),
    )
    fc.assert(
      fc.property(fc.integer({ min: 541, max: 1200 }), (start) => {
        const bad = validateDragRange({
          ...base,
          startMinutes: start,
          endMinutes: start - 1,
        })
        expect(bad.valid).toBe(false)
      }),
    )
  })
})
