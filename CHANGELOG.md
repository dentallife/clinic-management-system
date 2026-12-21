# Changelog

All notable user-facing changes to DentalLife are recorded here.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/);
versions are SemVer tags on the exact deployed commit (see
[Release procedure](docs/RELEASE_PROCEDURE.md)).

## v1.11.0 — scalable patient search (Breakpoint II + III hardening)

### Added

- **Exact patient directory at any scale**: quick filters (Upcoming,
  Active treatments, past-due, no-visits), search, age and date filters
  now run server-side with exact totals — counts no longer cap at
  client fetch limits, and pagination is exact at 100k patients
  (verified boundary-by-boundary, including 0/1/99…5001 totals).
- **Command-palette patient search without the 5,000-patient cap**,
  including transliteration variants (`laxmi` finds Lakshmi,
  `sreenivasan` finds Srinivasan) restored server-side.
- Capacity tooling and record: `docs/INFRASTRUCTURE_CAPACITY.md`,
  `npm run audit:storage`, `npm run audit:capacity`,
  `npm run forecast:costs`.

### Changed

- Directory default page at 25k patients: ~1.1 s → ~0.23 s (local REST);
  past-due filter: timeouts → ~16 ms. Palette/directory results are
  identical in shape to v1.10.x; honorific prefixes (`dr`, `mr`) in
  searches no longer filter results out.
- Removed the client-side patient search index (~460 lines and the
  `minisearch` dependency); initial JS unchanged vs v1.10.1.

### Fixed

- Search recall regression from the Breakpoint II server move:
  transliteration variants and honorific-prefixed queries now match
  again. One-edit spelling residues (e.g. `muhammad` for Mohammed)
  are documented as not recalled.

### Deployment notes (owner-gated; do not deploy from this entry alone)

1. Apply migrations in order — `20261221090000_patient_directory_search`,
   `20261221110000_palette_search_fold`,
   `20261221120000_directory_plan_fix` — via linked `supabase migration up`
   before the frontend. All are additive `CREATE OR REPLACE` functions
   plus one trigram index; the live v1.10.1 frontend does not call the
   new RPCs, so the window is safe in either order.
2. Smoke: authenticated `patient_directory` totals vs independent
   counts; palette searches `lakshmi` and `laxmi`; anon RPC calls
   must be denied (401/42501).
3. Deploy frontend, tag the exact deployed commit `v1.11.0`.
   Rollback: redeploy previous frontend; migrations are additive and
   may remain (old build ignores the new functions).

## v1.1.0 — interactive calendar, onboarding, final-audit cleanup

### Added

- **Interactive calendar** (day/week time grid): drag an appointment to
  reschedule it, drag its edges to resize, and drag across empty slots
  to create a booking prefilled with the selected range — with
  slot-snapped previews, clinic-hours clamping, overlap/past/outside-hours
  validation messages, Escape-to-cancel, and live announcements.
  Hover actions and context menus expose the same actions; rescheduling
  an emailable appointment asks *"Reschedule and notify patient?"* and
  sends the updated Google invitation on confirmation.
- **First-run onboarding** at `/welcome`: six chapters (welcome,
  connected-day demo, role workspace, personalization, drag demo, done)
  with fictional demo data that cannot touch clinic records, deep-link
  and pending-save protections so the tour never hijacks a return
  navigation, replay from Profile, and surface-scoped guided-discovery
  tips after the tour. See [onboarding](docs/features/onboarding.md).
- **New Visit attachments**: stage clinical files (camera, gallery,
  picker, or drop) inside the visit dialog and attach them to the saved
  visit, with retry-in-place on partial upload failure.
- **File pipeline improvements**: three input sources, local thumbnail
  previews from the picked bitmap, SHA-256 checksums on upload/complete,
  EXIF stripping (phone GPS never leaves the device), an hourly sweep
  of abandoned upload reservations with admin-visible cleanup status,
  and thumbnail rows for saved files.
- **Structural skeleton loading** across dashboard, patients, and shell
  surfaces, replacing blank waits with the shape of the coming page.
- **Sentry observability** (frontend + Edge): scrubbed error/log capture
  forwarded through a project-validated Edge tunnel, with admin
  diagnostics (status and a generic test event) in Profile →
  Administration → System details. Unset DSN disables reporting.

### Changed

- **Session continuity**: suspended/deferred sessions resume cleanly,
  deep-link returns are honoured after sign-in, and sign-out is routed
  through the app context (no stale UI after account switches).
- **Pending-save protections**: unsaved work, uploads, and uncertain
  saves register as critical operations, so updates, the onboarding
  gate, and navigation defer instead of interrupting clinical work;
  new-patient intake keeps a session draft, and date fields accept
  pasted common formats.
- Calendar and patient surfaces polish (dirty guards, landing
  highlight, jump-to-now, recovery copy; intent prefetch; coarse-pointer
  targets; saved-state flashes; confirm-dialog focus/pending states).

### Fixed

- Google Calendar status now probes the real connection, transient
  failures retry and surface re-auth clearly, and cleanup/auth-token
  visibility was corrected; patient-file upload abort paths and the
  native file-chooser activation in-gesture were fixed.

### Known limitations

- **Month-view appointment pills are not draggable** (deferred; use
  day/week drag or the appointment dialog).
- **No appointment audit log**: drag moves are recorded only as the
  appointment's resulting times/status on its row.
- **Backup posture unchanged**: there is still no application-managed
  backup system; recovery depends on the Supabase plan for the database
  and R2 files have no independent-file backup, and a restore drill has
  not yet been performed (see
  [maintenance](docs/operations/maintenance.md) and the
  [readiness register](docs/PRODUCTION_READINESS.md)).
