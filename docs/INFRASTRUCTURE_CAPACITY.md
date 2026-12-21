# Infrastructure capacity & cost — DentalLife (Breakpoint III, 2026-12-21)

Evidence classes used throughout: **measured** (observed on the named
system), **calculated** (arithmetic from measured inputs), **extrapolated**
(trend projection beyond observed range), **assumed** (planning inputs to
verify before budgeting).

## Current production (measured, read-only audit 2026-12-21)

Supabase project `ivuxbezewdyteqzeizvx` (ap-south-1, ACTIVE_HEALTHY):

| Metric | Value |
| --- | --- |
| Database size | 17 MB (mostly system/extensions; clinical tables < 1 MB) |
| Patients | 14 (13 active) |
| Appointments / visits / treatments | 21 / 5 / 8 |
| Staff / auth users | 3 / 3 |
| Supabase Storage objects | 0 |
| R2 bucket `dentallife-patient-files-dev` | 0 objects |
| Migrations applied | 53 (latest `20261220120000`) |

Re-run: `npm run audit:storage` / `npm run audit:capacity` against a local
stack; production equivalents are the SQL in those scripts via the Supabase
MCP `execute_sql` tool (counts/sizes only, no clinical payloads).

## Measured per-row storage (local 100k-patient tier, calculated rates)

Local stack at 100,000 patients / 854,532 appointments / 80,000 visits /
60,000 treatments: database 404 MB total, fixed overhead ≈ 25 MB.

| Table | Bytes/row (incl. indexes) |
| --- | --- |
| patients | 469 |
| appointments | 301 |
| visits | 546 |
| treatments | 514 |

Seed ratios (assumed shape, not clinical reality): 8.55 appointments,
0.8 visits, 0.6 treatments per patient. Production ratios will differ
(measured today: 1.5 appointments/patient at 14 patients — early-life data).

Database size by tier (measured): 50k patients = 216 MB, 100k = 385 MB
(post-ANALYZE), i.e. ≈ 3.7–4.0 KB per patient at seed ratios, indexes
included (appointments indexes are ~53% of that table's footprint).

## Measured query performance by scale (local stack, REST medians)

Directory default page (25 rows) — the hottest clinical list:

| Patients | v1.10.1-era pattern | Breakpoint II/III RPC |
| --- | --- | --- |
| 10,000 | ~1,100 ms (dev, recorded BP-I) | 88 ms measured |
| 25,000 | capped counts wrong | 228 ms |
| 50,000 | ″ | 422 ms |
| 100,000 | ″ | 836 ms |

Filters at 100k (measured): upcoming total 65 ms, past-due total 40 ms
(after the literal-plan fix; was 7.6 s/timeout before it at 25k),
name search 334 ms, stats RPC 47 ms, calendar month range (24k rows) 192 ms.

**Palette patient search is the known scaling limit** (measured):
10k ≈ 330 ms, 50k ≈ 1.5 s, 100k ≈ 3.1 s. The transliteration-fold clause
seq-scans a computed folded name per patient; the trigram expression index
(`patients_fold_name_trgm_idx`) helps direct folded lookups but the
token-AND `NOT EXISTS` form cannot use it. At production's current size
(14 patients) this is ~1 ms — a non-issue today. Recommended fix when the
clinic crosses ~25k patients: two-phase palette (literal branch first,
folded branch via index-friendly direct LIKE only when literal underfills)
or a maintained folded-name column.

Directory default page grows linearly (≈8.5 ms per 1,000 patients locally,
calculated from tier medians) because the counted/windowed CTEs rescan the
ranked set. Extrapolated: 1M patients ≈ 8 s locally — the next optimisation
(pointless at current scale) would fold `count(*) OVER ()` into the ranked
CTE to skip one full scan.

## 20-year forecast (extrapolated + assumed pricing)

Tool: `npm run forecast:costs -- --snapshot <snapshot> --patients-per-year N`
(assumptions are CLI flags; defaults documented in the script).

Assumed list prices (verify before budgeting): Supabase Free 0.5 GB DB /
5 GB egress-mo; Pro $25/mo incl. 8 GB disk, 250 GB egress-mo, overages
disk $2.56/GB-mo, egress $0.09/GB; R2 storage $0.015/GB-mo, egress free.
Assumed usage: 2 files × 2 MB per patient-year on R2; 0.05 GB egress per
patient-year. Both are planning assumptions, not measurements — egress is
the swing factor for plan timing.

From the measured production snapshot (14 patients):

| Scenario | Patients yr 10 / yr 20 | DB yr 20 | R2 yr 20 | Plan | 20-yr cost |
| --- | --- | --- | --- | --- | --- |
| +50 patients/yr | 514 / 1,014 | 0.02 GB | 42 GB | free (R2 ≈ $0.63/mo) | ≈ $8 |
| +250 patients/yr | 2,514 / 5,014 | 0.03 GB | 206 GB | Pro from ≈ yr 8–10 (egress) | ≈ $340/yr by yr 20 |
| +1,000 patients/yr | 10,014 / 20,014 | 0.09 GB | 821 GB | Pro | ≈ $450/yr by yr 20 |

Calculated conclusions:

- **Database size is never the constraint** on any realistic single-clinic
  trajectory: even 100k patients ≈ 0.39 GB < the 0.5 GB free-tier DB cap,
  and 20-year high growth ≈ 0.09 GB. Index bloat is already included.
- **Plan upgrades are driven by egress/files assumptions**, not data
  volume. At assumed egress (0.05 GB/patient-year), the free tier's
  5 GB/mo cap crosses at ≈1,200 patients: year ≈5 at +250/yr, year ≈2
  at +1,000/yr, and not within 20 years at +50/yr (calculated from the
  forecast tool's year table; egress is the assumption to validate
  against real PostgREST bandwidth before budgeting).
- **R2 patient files** dominate storage growth under file-heavy
  assumptions (0.8 TB at high growth ≈ $12/mo) and are free-egress,
  which is the right side of the architecture.

Optimisation levers if costs ever matter: compress/resize uploads at
ingest (fileSizeMb is the multiplier), keep egress low (API responses are
already row-capped everywhere; the palette/directory RPCs return ≤25 rows),
and revisit the appointments index set (53% of the largest table) only with
a measured query need.

## Tooling

- `npm run audit:storage` — local DB/table/storage sizes as JSON.
- `npm run audit:capacity` — counts + per-row rates → `capacity-snapshot.json`.
- `npm run forecast:costs` — 20-year projection from a snapshot (unit-tested
  in `scripts/forecast-costs.test.mjs`).
- `python3 scripts/stress-boundaries.py` — exact-total boundary verification.
- `python3 scripts/stress-seed.py` — deterministic local tiers (chunked
  inserts; >50k tiers can exceed pgmeta timeouts — finish via psql, see
  docs/STRESS_TESTING.md).

All audit tooling is local-stack-only and refuses remote targets; production
audits use the Supabase MCP read-only SQL equivalents listed above.
