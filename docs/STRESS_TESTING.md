# Operation Breakpoint — stress & resilience record (v1.9.9)

Adversarial pass against DentalLife, executed 2026-12-20. Safety rules
honoured throughout: **no load testing or synthetic records against
production** (single primary database), volume/concurrency work only on a
local Supabase stack, read-only `EXPLAIN ANALYZE` elsewhere, non-mutating
interaction storms in the signed-in browser, synthetic identities only
(`@example.com`, local stack only).

## Environments

- Production build `c7671c3` (tag `v1.9.9`), Cloudflare Pages.
- Local stack: Supabase CLI + Podman machine (Docker socket shim) —
  `supabase start` in a worktree; API on the printed loopback port.
  Vite dev server pointed at it via process env (never committed env).
- Browser: Ardia (WebKit) signed-in profile for prod; local stack admin
  (`stress.admin@example.com`, local-only) for volume tests.
- Dev-mode timings are labelled dev; production bundle checks are from
  `dist/` (precache validator + chunk inventory).

## Synthetic dataset (local only, deterministic `setseed(0.42)`)

10,000 patients (2% archived), 89,832 appointments (85k historical
past/present statuses + 4,532 future scheduled in sequential unique
15-min slots over 120 Mon–Sat days + 300 extra completed overlaps on
2026-12-21 → 344 appointments that IST day), 8,000 visits, 6,000
treatments, one heavy patient with 323 appointments / 202 visits.

Seed must respect DB invariants (discovered via trigger
`internal.enforce_appointment_invariants`): Mon–Sat, 09:00–20:00
Kolkata, 15-minute alignment from opening, same-day start/end, no
archived patients, and the `appointments_no_scheduled_overlap`
exclusion constraint (clinic-wide single-chair: max 44 scheduled
15-min slots/day — a 1,000-appointment *scheduled* day is impossible
by design; completed/cancelled rows are exempt).

## Measured results (local stack, EXPLAIN ANALYZE)

| Query | Plan | Time |
| --- | --- | --- |
| Today range (all statuses) | Index Scan `appointments_patient_start_idx` + Sort | 3.2 ms |
| Upcoming week (scheduled, limit 50) | Index Scan (GiST overlap index) | 0.7 ms |
| Dense day 2026-12-21 (344 rows) | Index Scan + Sort | 3.2 ms |
| Calendar month range (~5k rows) | Index Scan + Sort | 5.6 ms |
| Patient search (name/op ilike, limit 25) | Index Scan `patients_active_recent_idx` | 0.3–0.8 ms |
| Palette index page (offset 4000) | Seq Scan + Sort (no archived filter by design) | 2.9 ms |
| Visits for patient | Bitmap Index Scan `visits_patient_date_idx` | 0.1 ms |
| Distinct future-scheduled patients | Aggregate over index scan | 1.7 ms |

## Browser evidence

- **Responsive sweep** (CDP device metrics + touch emulation):
  320 / 375 / 390 / 430 / 768 / 1024 / 1280 / 1440 — zero horizontal
  overflow on Today, Patients, Calendar; feedback modal fits 375×667.
- **Interaction storm** (prod, non-mutating): 45 rapid nav clicks,
  15 palette open/Escape cycles, 10 feedback open/Escape cycles —
  0 uncaught errors, 0 stuck dialogs, DOM 439 → 445 nodes.
- **Dense calendar day** (local, dev build): 344 appointments render
  as 291 cards / 27,529 DOM nodes in ~2.7 s to first cards (dev-mode
  figures; production chunk is lazy-loaded calendar route).
- **Heavy patient record** (323 appts / 202 visits): 2,143 DOM nodes —
  section rendering is bounded, no eager full-history dump.
- **Patients at 10k**: 25-row pagination, search-to-results ~1.1 s
  wall (dev + loopback), stats exact via new RPC (see below).
- **Tour**: full replay walk prod — guided nav auto-advances, palette
  open/Escape auto-advance, practice isolation, clean finish.

## Issues found & fixed (v1.9.9 unless noted)

| Sev | Issue | Fix |
| --- | --- | --- |
| P2 | Directory stats distinct-counts capped at 2,000-row client fetches: reported 1,815 vs exact 3,625 upcoming patients at 10k scale | `patient_directory_stats` SQL RPC (migration `20261220120000`), exact counts; locale-formatted stat numbers |
| P2 | Walk-in patient search reported “No patients match” on network failure (incl. retry-backoff window) | Distinct error branch with retry, triggered on first failure (`failureCount`) |
| P2 | Quick-action tiles overflowed at 320px (“Appointment” spilled its card) | Stack full-width rows below 384px container; tiles 3-col ≥384px, desktop ≥@lg |
| P2 | Team → Requests tab rendered completely blank when no requests existed | Proper `EmptyState` (“No access requests”) |
| P3 | Patient-record amendment history failed/slow silently (no pending/error UI) | Skeleton + error-with-retry row on expand |
| P3 | Greeting briefing status dot (decorative pulse) | Removed (unslop pass); freshness dot kept static |

## Audited clean (no change)

- Double-submit guards on every mutation form (ref-guards + disabled
  states; patient save additionally idempotent via `operationId` +
  revision checks; appointment/visit saves ref-guarded).
- No `transition-all`, no explicit `any`, no TODO/console debris,
  no unused dependencies; dead code removed in v1.9.8 pass.
- DB invariants enforced server-side (hours/alignment/overlap/
  archived-patient/status-transition rules in triggers + constraints).
- 418 unit tests, arch/lint/typecheck, precache 2,623/3,072 KiB,
  `npm audit` 0, CI + CodeQL green, migrations 53/53 in sync,
  6/6 Edge Functions ACTIVE.

## Known limits / not tested

- 100k patients / 1M appointments: not run (no staging environment;
  local machine ceiling + diminishing returns — query plans at 90k
  appointments show index-bound growth, so the design scales there;
  re-run this programme on a provisioned staging stack before
  claiming the infamous dataset tiers).
- Multi-session concurrency: audited via revision/optimistic-lock
  code paths, not live simultaneous-session load.
- 2-hour soak: replaced by interaction storm + repeated tour replays;
  no listener/timer growth observed in-session.
- Real iPad upload verification: outstanding owner-side gate.
- Ardia WebKit ≠ Safari iOS: touch/pointer emulation verified via CDP
  (`pointer: coarse` flips), real-device check still advised.
- CDP network throttling is inert in Ardia's WebKit bridge (3G test
  inconclusive); offline resilience verified via CDP offline +
  deterministic local grant-revoke instead.


## Breakpoint III addendum (2026-12-21, candidate v1.11.0)

Scale tiers actually seeded and measured on the local stack (REST medians,
directory default 25-row page): 10k → 88 ms; 25k → 228 ms; 50k → 422 ms;
100k → 836 ms. Full 100k walks distinct-exact under default and full_name
sorts (98,000/98,000), upcoming exact vs reference (4,416), offset-beyond
returns total with no rows. Exact-total boundaries
0/1/99/100/101/1999/2000/2001/4999/5000/5001 all PASS via
`scripts/stress-boundaries.py` (transactional archive-to-N + rollback;
pagination walks, upcoming references, age filter, palette OP recall).
1M/5M tiers: NOT RUN — pgmeta read-times-out on the 100k seed chunks
(direct psql completes them; ~5 min per 250k appointments). Host limits
are tooling/time, not database stability; growth past 100k is linear
by measurement (see docs/INFRASTRUCTURE_CAPACITY.md).

Defects found & fixed in III:

| Sev | Issue | Fix |
| --- | --- | --- |
| P1 (at scale) | `patient_directory` generic-plan blowup: default page 1.1 s and past-due filter 7.4 s/timeout at 25k via REST (per-row correlated EXISTS probes) | IN semi-joins + plpgsql %L literal wrapper (migration `20261221120000`): 228 ms / 16 ms at 25k; 836 ms / 40 ms at 100k |
| P2 | Palette transliteration recall lost in BP-II server move (`laxmi` → [] live) and honorific tokens filtered results in both RPCs | `patient_search_fold` + trigram index + honorific guards (migration `20261221110000`); one-edit residues (muhammad→mohammed) documented as not recalled |
| P3 | Seed script pgmeta timeouts ≥50k tiers | chunked inserts in `stress-seed.py` |

Concurrency (live, two sessions, local): simultaneous patient saves with
the same expected revision → winner ok, loser `conflict` with current
snapshot (no lost update); same-operationId retry → ok at same revision
(idempotent). Simultaneous appointment booking of one slot via
`save_appointment_tx` → one created, other rejected 400/23P01 exclusion
constraint. 20 parallel directory reads at 100k: 20/20 HTTP 200, worst
latency 8.4 s under local contention (single-clinic concurrency is far
lower; recorded as observed local-stack behaviour).

Network recovery (production build, CDP offline): patient phone edit
saved while offline → explicit "not saved yet" toast, form preserved,
database unchanged (verified REST: revision unchanged); reconnect +
retry → saved 200, revision +1. PASS.

Interaction storm at 100k (production build): 15 route clicks, 20 date
navigations, 8 view switches, 12 palette open/Escape cycles, 5 palette
searches, 5 feedback cycles, 6 directory filter clicks — 0 failures,
0 uncaught errors. (Palette searches in the scripted storm used
synthetic input events that do not reliably trigger the debounced
search; palette recall itself is verified by REST benchmarks at every
tier and a manual UI fill: `laxmi` → 8 Lakshmi hits.)

Production memory: **FAIL — retained-heap growth not fixed.**
Production-build heap floor after forced GC climbs ≈ +15 MB per mixed
cycle (Today→Patients→Calendar Day/Week/Month/Agenda→Today):
11.1 → 25.6 → 41.0 → 56.1 MB over 3 cycles, reproduced with Ardia
clicks, in-page clicks, a fresh script tab, and raw CDP input events.
Excluded as holders by measurement: in-document DOM (returns to 545),
React Query cache (identical 26 queries / 3.6 MB JSON every round),
window/document listeners by type (no net accumulation), timers.
A WeakRef probe showed a detached Agenda card element surviving forced
GC while its fiber was collected. Heap-snapshot classification was
blocked: Ardia truncates CDP snapshot chunks at 1 Mi events. Likely
owner follow-up: capture a Safari Web Inspector heap snapshot on a
real profile, or virtualise the Agenda list (27,662 DOM nodes for the
seeded 14-day range; peaks 166–226 MB local). Production today has
21 appointments total, so the retained subtree at real scale is far
smaller than in this seeded arena — severity is driven by dense
calendar data, not patient count.

v1.10.1 comparison (same 100k local dataset): initial JS identical
(244,167 vs 244,163 B gz, modulepreload set); directory totals exact
in current build; palette `laxmi` hits in both (v1.10.1 via 5,000-cap
client index, current via uncapped RPC).

## Reproduce (local arena)

1. Start a container runtime (Docker Desktop/OrbStack, or Podman
   machine + `DOCKER_HOST` socket shim for the Supabase CLI).
2. `supabase start` in a worktree (applies all migrations).
3. Create a local admin via the Auth admin API + `staff` row insert
   (pattern: `tests/e2e/auth-helper.ts`).
4. Seed with `scripts/stress-seed.py` (add `--reset`; chunked inserts,
   finish >50k tiers via direct psql if pgmeta times out) respecting the appointment invariants
   above (Mon–Sat, 09:00–20:00 IST, 15-min alignment, scheduled =
   sequential unique slots, non-archived patients).
5. `VITE_SUPABASE_URL=http://127.0.0.1:<api-port> VITE_SUPABASE_ANON_KEY=<local anon> VITE_POSTHOG_KEY= npx vite --port 5173`
   (process env overrides the committed-to-worktree `.env.local`;
   PostHog off so stress traffic never reaches prod analytics).
6. Drive with Ardia (signed-in profile for prod checks; fresh local
   sign-in for volume checks). Stop the stack when done
   (`supabase stop` preserves the volume).
