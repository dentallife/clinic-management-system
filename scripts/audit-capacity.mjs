#!/usr/bin/env node
// Capacity snapshot: row counts + per-row byte rates for forecasting.
// LOCAL ONLY. Usage: npm run audit:capacity [-- --out capacity-snapshot.json]
import fs from "node:fs"
import { findDatabaseContainer, queryDatabaseBytes, queryTableSizes, runSql } from "./lib/local-db.mjs"

const outFlag = process.argv.indexOf("--out")
const outPath = outFlag >= 0 ? process.argv[outFlag + 1] : "capacity-snapshot.json"

const db = findDatabaseContainer()
const countRows = runSql(
  db,
  `select
     (select count(*) from public.patients),
     (select count(*) from public.patients where archived_at is null),
     (select count(*) from public.appointments),
     (select count(*) from public.appointments where status = 'scheduled'),
     (select count(*) from public.visits),
     (select count(*) from public.treatments),
     (select count(*) from public.staff),
     (select count(*) from auth.users);`,
)
const [patients, patientsActive, appointments, appointmentsScheduled, visits, treatments, staff, authUsers] =
  countRows[0].map(Number)

const tables = queryTableSizes(db)
const byName = Object.fromEntries(tables.map((t) => [t.name, t]))
const bytesOf = (name) => byName[name]?.totalBytes ?? 0
const databaseBytes = queryDatabaseBytes(db)
const mainTablesBytes = ["patients", "appointments", "visits", "treatments", "patient_files"]
  .reduce((sum, n) => sum + bytesOf(n), 0)

const perRow = (bytes, rows) => (rows > 0 ? Math.round(bytes / rows) : 0)

const snapshot = {
  generatedAt: new Date().toISOString(),
  source: `local-container:${db.container}`,
  counts: { patients, patientsActive, appointments, appointmentsScheduled, visits, treatments, staff, authUsers },
  databaseBytes,
  // Fixed overhead = everything not in the main clinical tables
  // (system catalogs, extensions, auth, storage metadata, ...).
  fixedOverheadBytes: Math.max(0, databaseBytes - mainTablesBytes),
  tableBytes: Object.fromEntries(tables.map((t) => [t.name, t.totalBytes])),
  rates: {
    bytesPerPatient: perRow(bytesOf("patients"), patients),
    bytesPerAppointment: perRow(bytesOf("appointments"), appointments),
    bytesPerVisit: perRow(bytesOf("visits"), visits),
    bytesPerTreatment: perRow(bytesOf("treatments"), treatments),
  },
  ratios: {
    appointmentsPerPatient: patients > 0 ? appointments / patients : 0,
    visitsPerPatient: patients > 0 ? visits / patients : 0,
    treatmentsPerPatient: patients > 0 ? treatments / patients : 0,
  },
}

fs.writeFileSync(outPath, JSON.stringify(snapshot, null, 2) + "\n")
console.error(`wrote ${outPath}`)
console.log(JSON.stringify(snapshot, null, 2))
