# Hardening review — items for owner decision (2026-12-21, updated by Breakpoint III)

**Resolved in Breakpoint II:** directory quick-filters now run
server-side (`patient_directory` RPC; boundary-verified exact vs
reference queries, pagination walked 3,647/3,647; default page
1,100→68 ms REST at 10k patients). Command palette searches
server-side (`patient_palette_search`, no 5,000 cap). 10 dead
barrel type re-exports removed after consumer verification
(`UseAuthResult` kept — real cross-feature consumer).
PatientsPage query orchestration extracted to
`hooks/usePatientDirectory.ts` (2,033 → 1,815 lines). Reusable
stress tooling: `scripts/stress-seed.py` +
`scripts/stress-benchmark.py` (loopback-guarded).
Interaction storm (local 10k dataset): 200 route clicks, 100
calendar view switches, 200 date navigations, 60 palette cycles,
50 feedback cycles, 200 directory filter changes — all completed,
0 uncaught errors. Concurrency smoke: 40 parallel directory
calls, 0 errors.

**Resolved in Breakpoint III** (candidate `v1.11.0`, undeployed):
palette transliteration folding restored server-side
(`patient_search_fold`, migration `20261221110000`; `laxmi` recall
verified live) and honorific-token parity in both search RPCs;
`patient_directory` generic-plan blowup fixed (IN semi-joins +
plpgsql literal-plan wrapper, `20261221120000` — past-due filter
7.4 s/timeout → 16 ms at 25k REST). Boundaries verified at exact
totals 0…5001 plus full 100k walks (`scripts/stress-boundaries.py`).
Scale tiers 25k/50k/100k seeded and benchmarked; capacity/cost model
in `docs/INFRASTRUCTURE_CAPACITY.md` with `audit:storage`,
`audit:capacity`, `forecast:costs` tooling. Mutation concurrency
(lost-update conflict, idempotent retry, slot exclusion) and offline
save recovery verified live. Dead MiniSearch client index removed
(~460 lines + dependency); initial JS unchanged vs v1.10.1
(244,167 vs 244,163 B gz).

**Open from Breakpoint III (needs your call):** production-build
retained-heap growth ≈ +15 MB per dense calendar cycle in local
WebKit (root cause unclassified — heap snapshots truncate in Ardia;
DOM/listeners/timers/query-cache excluded by measurement). At
production's current 21 appointments the retained tree is tiny;
risk grows with dense calendar days. Options: Safari heap-snapshot
session on a real profile, and/or virtualising the Agenda list
(27k DOM nodes seeded). Palette fold search latency at scale
(1.5 s @50k, 3.1 s @100k local) is the documented next optimisation
(two-phase literal-then-fold); irrelevant at current production size.

Everything below was **audited and deliberately not changed** —
each needs your call, not mine.

## Speed: why "100×" and "delete half" don't apply

- Initial JS is 273,853 B gzipped. React+ReactDOM+Supabase alone
  are ~123 KB gz of framework cost that cannot be deleted without
  breaking the app. A 100× cut (2.7 KB) is arithmetically
  impossible in this architecture; a 10× cut (27 KB) is below the
  framework floor too.
- Half the codebase (≈44k lines of TSX) is features: calendar
  (2,680-line page + 2,296-line views), patient record (2,393),
  patients (2,033), profile (1,966). Deleting any of it deletes
  product. Real dead code found across three passes: one orphaned
  component, two stale aliases, merged branches, unused language
  font files. The codebase is already near its floor.

## For your review (ranked)

1. **Giant page components** — CalendarPage (2,680), PatientRecord-
   Page (2,393), CalendarViews (2,296), PatientsPage (2,033),
   ProfilePage (1,966), ShellLayout (1,245). They work and are
   route-split, but they're the top maintenance risk. Splitting
   them is a multi-day refactor with regression risk; recommend
   doing it only when touching those features anyway.
2. **Unused barrel type exports (11)** — `UseAuthResult`,
   `PasskeyAdoptionState`, `PasskeyAdoptionPanelProps`,
   `PasskeyAdoptionModalProps`, `PasswordRequirement`,
   `ConsultationAppointment`, `StagedFilesController`,
   `ClinicSettingsInput`, `TelemetryErrorExtra`,
   `TelemetryLogExtra`, `FormSectionProps`. Inert (types cost
   nothing at runtime) but they read as public API. Removing them
   is safe; kept because external consumers/tests may reference
   them — your call.
3. **Client-capped id sets in directory quick-filters** —
   `loadUpcomingPatientIds` etc. fetch ≤2,000 ids and filter
   client-side; beyond 2,000 matching rows the quick filters can
   miss patients (correctness degrades silently at scale). The
   stats counts were fixed via RPC; the id-set filters were not
   (they'd need server-side filter params — a bigger change).
   At 10k patients the upcoming set is 3,625 ids → the "Upcoming"
   quick filter may omit some. Recommend a follow-up RPC.
4. **Palette index cap (5,000 patients)** — documented in code;
   beyond that the command palette searches the most-recently-
   updated slice only. Acceptable for a single clinic; server-side
   search would be the fix if you ever approach it.
5. **Two subagents hit the usage cap** during the audit
   (DB/perf investigations were completed by the lead instead).
   No evidence was skipped because of it — flagged for honesty.
6. **Pending owner actions from earlier passes** (unchanged):
   support-inbox secrets for email delivery, `logs:write` scope
   for log alerts, PAT rotation, real-iPad upload check,
   production load testing (needs a staging environment that
   doesn't exist yet).

## Invariants now formally tested (property suite)

- Date keys: `addDaysToKey` round-trips; validity/width preserved
  for ±100k days; `addDays` = local-midnight day shift.
- Error classification: exhaustive-kind coverage + documented
  status bands (403/404/429/502–504).
- Telemetry sanitizer: unknown keys dropped; enum violations
  dropped (poison resistance for every event).
- Tour persistence: unknown statuses/chapters discarded,
  duplicates removed.
- Search: normalization idempotent; phone digits-only; input
  `%`/`_` always escaped in LIKE patterns.
- Drag math: snapping idempotent + on-grid; clamping bounded;
  zero-movement never activates drag; valid ranges pass,
  end ≤ start always rejected.
