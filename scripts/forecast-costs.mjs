#!/usr/bin/env node
// 20-year capacity/cost forecast from an audit-capacity snapshot.
// Pure math (see computeForecast); CLI flags override assumptions.
//
// Pricing defaults are ASSUMED list prices (verify at
// supabase.com/pricing and cloudflare.com/r2 before budgeting):
//   Supabase Free: 0.5 GB DB, 1 GB storage, 5 GB egress/mo included.
//   Supabase Pro: $25/mo, 8 GB disk + 100 GB storage + 250 GB egress
//     included; overages disk $2.56/GB-mo, storage $0.021/GB,
//     egress $0.09/GB.
//   Cloudflare R2: $0.015/GB-mo storage, egress free.
//
// Usage: npm run forecast:costs [-- --snapshot capacity-snapshot.json
//   --patients-per-year 500 --years 20]
import fs from "node:fs"
import { fileURLToPath } from "node:url"

export const DEFAULT_ASSUMPTIONS = {
  years: 20,
  patientsPerYear: 500,
  // New rows generated per new patient (defaults: snapshot ratios).
  appointmentsPerNewPatient: null,
  visitsPerNewPatient: null,
  treatmentsPerNewPatient: null,
  // Patient files (photos/documents on R2) per patient per year.
  fileObjectsPerPatientYear: 2,
  fileSizeMb: 2,
  egressGbPerPatientYear: 0.05,
  prices: {
    supabaseFreeDbGb: 0.5,
    supabaseFreeStorageGb: 1,
    supabaseFreeEgressGbPerMonth: 5,
    supabaseProMonthlyUsd: 25,
    supabaseProDiskGb: 8,
    supabaseProStorageGb: 100,
    supabaseProEgressGbPerMonth: 250,
    diskOverageUsdPerGbMonth: 2.56,
    storageOverageUsdPerGbMonth: 0.021,
    egressOverageUsdPerGbMonth: 0.09,
    r2UsdPerGbMonth: 0.015,
  },
}

const GB = 1024 ** 3

/**
 * @param snapshot output of audit-capacity.mjs
 * @param assumptions partial overrides over DEFAULT_ASSUMPTIONS
 * @returns yearly rows + totals
 */
export function computeForecast(snapshot, assumptions = {}) {
  const a = { ...DEFAULT_ASSUMPTIONS, ...assumptions, prices: { ...DEFAULT_ASSUMPTIONS.prices, ...(assumptions.prices ?? {}) } }
  const rates = snapshot.rates
  const ratios = snapshot.ratios
  const apptsPerNew = a.appointmentsPerNewPatient ?? ratios.appointmentsPerPatient
  const visitsPerNew = a.visitsPerNewPatient ?? ratios.visitsPerPatient
  const treatPerNew = a.treatmentsPerNewPatient ?? ratios.treatmentsPerPatient

  const rows = []
  let totalCostUsd = 0
  for (let year = 0; year <= a.years; year++) {
    const patients = snapshot.counts.patients + a.patientsPerYear * year
    const appointments = snapshot.counts.appointments + a.patientsPerYear * apptsPerNew * year
    const visits = snapshot.counts.visits + a.patientsPerYear * visitsPerNew * year
    const treatments = snapshot.counts.treatments + a.patientsPerYear * treatPerNew * year

    const dbBytes =
      snapshot.fixedOverheadBytes +
      patients * rates.bytesPerPatient +
      appointments * rates.bytesPerAppointment +
      visits * rates.bytesPerVisit +
      treatments * rates.bytesPerTreatment
    const dbGb = dbBytes / GB

    // Files accumulate: each year every existing patient adds more.
    const accumulatedFiles =
      a.fileObjectsPerPatientYear *
      (snapshot.counts.patients * year + (a.patientsPerYear * year * (year + 1)) / 2)
    const r2Gb = (accumulatedFiles * a.fileSizeMb) / 1024

    const egressGbPerMonth = (patients * a.egressGbPerPatientYear) / 12
    const p = a.prices
    // Files live on R2, so the Supabase free tier only gates DB + egress.
    const onFree = dbGb <= p.supabaseFreeDbGb && egressGbPerMonth <= p.supabaseFreeEgressGbPerMonth
    let monthlyUsd
    if (onFree) {
      monthlyUsd = 0
    } else {
      monthlyUsd =
        p.supabaseProMonthlyUsd +
        Math.max(0, dbGb - p.supabaseProDiskGb) * p.diskOverageUsdPerGbMonth +
        Math.max(0, egressGbPerMonth - p.supabaseProEgressGbPerMonth) * p.egressOverageUsdPerGbMonth
    }
    // Supabase storage overage never applies (files are on R2);
    // R2 storage is billed on its own per-GB monthly rate.
    monthlyUsd += r2Gb * p.r2UsdPerGbMonth
    const annualUsd = monthlyUsd * 12
    totalCostUsd += annualUsd
    rows.push({
      year,
      patients: Math.round(patients),
      appointments: Math.round(appointments),
      dbGb: +dbGb.toFixed(3),
      r2Gb: +r2Gb.toFixed(3),
      egressGbPerMonth: +egressGbPerMonth.toFixed(3),
      plan: onFree ? "free" : "pro+r2",
      monthlyUsd: +monthlyUsd.toFixed(2),
      annualUsd: +annualUsd.toFixed(2),
    })
  }
  return { assumptions: a, rows, totalCostUsd: +totalCostUsd.toFixed(2) }
}

function parseArgs(argv) {
  const out = {}
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i]
    if (k.startsWith("--") && argv[i + 1] !== undefined && !argv[i + 1].startsWith("--")) {
      out[k.slice(2)] = argv[++i]
    }
  }
  return out
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]
if (isMain) {
  const args = parseArgs(process.argv.slice(2))
  const snapshotPath = args.snapshot ?? "capacity-snapshot.json"
  let snapshot
  try {
    snapshot = JSON.parse(fs.readFileSync(snapshotPath, "utf8"))
  } catch {
    console.error(`Cannot read snapshot at ${snapshotPath}. Run \`npm run audit:capacity\` first (local stack required).`)
    process.exit(2)
  }
  const assumptions = {}
  if (args.years) assumptions.years = Number(args.years)
  if (args["patients-per-year"]) assumptions.patientsPerYear = Number(args["patients-per-year"])
  if (args["file-objects-per-patient-year"]) assumptions.fileObjectsPerPatientYear = Number(args["file-objects-per-patient-year"])
  if (args["file-size-mb"]) assumptions.fileSizeMb = Number(args["file-size-mb"])
  if (args["egress-gb-per-patient-year"]) assumptions.egressGbPerPatientYear = Number(args["egress-gb-per-patient-year"])

  const { rows, totalCostUsd } = computeForecast(snapshot, assumptions)
  console.log("year  patients  appointments  dbGB     r2GB    egress/mo  plan       $/mo    $/year")
  for (const r of rows) {
    console.log(
      `${String(r.year).padEnd(5)} ${String(r.patients).padEnd(9)} ${String(r.appointments).padEnd(13)} ${String(r.dbGb).padEnd(8)} ${String(r.r2Gb).padEnd(7)} ${String(r.egressGbPerMonth).padEnd(10)} ${r.plan.padEnd(10)} ${String(r.monthlyUsd).padEnd(7)} ${r.annualUsd}`,
    )
  }
  console.log(`\nTotal ${rows[rows.length - 1].year}-year cost (USD, assumed list prices): $${totalCostUsd}`)
}
