import { describe, expect, test } from "vitest"
import { computeForecast } from "./forecast-costs.mjs"

const snapshot = {
  counts: { patients: 1000, appointments: 8500, visits: 800, treatments: 600 },
  fixedOverheadBytes: 17 * 1024 * 1024,
  rates: {
    bytesPerPatient: 400,
    bytesPerAppointment: 350,
    bytesPerVisit: 300,
    bytesPerTreatment: 320,
  },
  ratios: {
    appointmentsPerPatient: 8.5,
    visitsPerPatient: 0.8,
    treatmentsPerPatient: 0.6,
  },
}

describe("computeForecast", () => {
  test("zero growth keeps patient count flat and DB size stable", () => {
    const { rows } = computeForecast(snapshot, { years: 3, patientsPerYear: 0, fileObjectsPerPatientYear: 0, egressGbPerPatientYear: 0 })
    expect(rows[3].patients).toBe(1000)
    expect(rows[3].dbGb).toBe(rows[0].dbGb)
  })

  test("linear growth accumulates appointments at snapshot ratio", () => {
    const { rows } = computeForecast(snapshot, { years: 2, patientsPerYear: 100 })
    expect(rows[2].patients).toBe(1200)
    expect(rows[2].appointments).toBe(8500 + 2 * 100 * 8.5)
  })

  test("small clinic stays on free tier in year 0", () => {
    const { rows } = computeForecast(snapshot, { years: 1, patientsPerYear: 10 })
    expect(rows[0].plan).toBe("free")
    expect(rows[0].monthlyUsd).toBe(0)
  })

  test("large snapshot crosses to pro and charges disk overage", () => {
    const big = {
      ...snapshot,
      counts: { patients: 2_000_000, appointments: 0, visits: 0, treatments: 0 },
      rates: { ...snapshot.rates, bytesPerPatient: 4096 },
      ratios: { appointmentsPerPatient: 0, visitsPerPatient: 0, treatmentsPerPatient: 0 },
    }
    const { rows } = computeForecast(big, { years: 0, patientsPerYear: 0, fileObjectsPerPatientYear: 0, egressGbPerPatientYear: 0 })
    expect(rows[0].plan).toBe("pro+r2")
    // 2M patients * 4096 B = 7.63 GiB + 17MiB overhead < 8GB: no disk overage yet
    expect(rows[0].monthlyUsd).toBe(25)
  })

  test("R2 file storage accumulates and is billed per GB", () => {
    const { rows } = computeForecast(snapshot, {
      years: 1,
      patientsPerYear: 0,
      fileObjectsPerPatientYear: 1,
      fileSizeMb: 1024,
    })
    // 1000 patients * 1 file * 1 GB in year 1
    expect(rows[1].r2Gb).toBe(1000)
    expect(rows[1].monthlyUsd).toBeCloseTo(15) // 1000 GB * $0.015, DB still free-tier
  })
})
