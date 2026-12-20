import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { HttpResponse, http } from "msw"
import { afterEach, describe, expect, test, vi } from "vitest"
import { ShellLayout } from "@/app/layout/ShellLayout"
import { App } from "@/app/App"
import { router } from "@/app/router"
import { restoreSession } from "../helpers/auth"
import { PatientsPage } from "@/features/patients/pages/PatientsPage"
import { SYNTHETIC_PATIENT, makeSession } from "../helpers/fixtures.ts"
import { getTodayInKolkata } from "@/shared/lib/date"
import { renderWithMemoryRouter } from "../helpers/render.tsx"
import { TEST_SUPABASE_URL } from "../mocks/handlers.ts"
import { server } from "../mocks/server.ts"

function renderInShell(path: string, element: React.ReactElement) {
  restoreSession(makeSession("staff"))
  return renderWithMemoryRouter(
    [
      {
        element: (
          <ShellLayout
            userEmail="staff@dentallife.test"
            userRole="staff"
            onSignOut={vi.fn()}
          />
        ),
        children: [{ path, element }],
      },
    ],
    [path],
  )
}

function dashboardMocks(options: {
  today?: Record<string, unknown>[]
  upcoming?: Record<string, unknown>[]
  activePatients?: number
  recent?: unknown[]
  failTodayTimes?: number
}) {
  let todayFailures = 0
  const upcoming = options.upcoming ?? []
  return [
    http.get(`${TEST_SUPABASE_URL}/rest/v1/appointments`, ({ request }) => {
      const url = new URL(request.url)
      const isUpcoming = (url.searchParams.get("status") ?? "").includes("scheduled")
      if (!isUpcoming && todayFailures < (options.failTodayTimes ?? 0)) {
        todayFailures++
        return HttpResponse.json({ message: "Temporary database timeout" }, { status: 500 })
      }
      return HttpResponse.json(isUpcoming ? upcoming : (options.today ?? []))
    }),
    http.head(`${TEST_SUPABASE_URL}/rest/v1/appointments`, () =>
      new HttpResponse(null, {
        status: 200,
        headers: {
          "content-range": `0-0/${upcoming.filter((row) => row.status === "scheduled").length}`,
        },
      }),
    ),
    http.head(`${TEST_SUPABASE_URL}/rest/v1/patients`, ({ request }) => {
      const url = new URL(request.url)
      const total = url.searchParams.has("created_at") ? 0 : (options.activePatients ?? 0)
      return new HttpResponse(null, {
        status: 200,
        headers: { "content-range": `0-0/${total}` },
      })
    }),
    http.get(`${TEST_SUPABASE_URL}/rest/v1/patients`, () =>
      HttpResponse.json(options.recent ?? []),
    ),
  ]
}

afterEach(() => vi.restoreAllMocks())

describe("DashboardPage & PatientsPage integration (MSW)", () => {
  test("DashboardPage handles error -> retry -> empty state", async () => {
    const user = userEvent.setup()
    // 11.7: reads auto-retry twice on 5xx; fail through automatic retries so
    // the manual Try again path is what recovers.
    server.use(...dashboardMocks({ failTodayTimes: 3 }))

    restoreSession()
    await router.navigate("/today", { replace: true })
    render(<App />)

    // Error state surfaces only after bounded automatic retries exhaust;
    // wait on the condition with room for slow coverage runs.
    expect(
      await screen.findByText(/could not load today/i, {}, { timeout: 15_000 }),
    ).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: /try again/i }))

    await waitFor(
      () => {
        expect(
          screen.queryByText(/could not load today/i),
        ).not.toBeInTheDocument()
      },
      { timeout: 15_000 },
    )
  })

  test("PatientsPage renders patients from MSW and supports error retry", { timeout: 20_000 }, async () => {
    const user = userEvent.setup()
    let failures = 0

    server.use(
      http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/patient_directory`, async ({ request }) => {
        if (failures < 1) {
          failures++
          return HttpResponse.json({ message: "Network error" }, { status: 500 })
        }
        const body = (await request.json()) as { p_limit?: number }
        return HttpResponse.json([
          {
            ...SYNTHETIC_PATIENT,
            total_count: 1,
          },
        ].slice(0, body.p_limit ?? 25))
      }),
    )

    renderInShell("/patients", <PatientsPage />)

    await waitFor(() => {
      expect(screen.getAllByText(/could not load patients/i).length).toBeGreaterThan(0)
    })

    await user.click(screen.getByRole("button", { name: /^retry$/i }))

    expect(
      await screen.findByRole("link", { name: "Lakshmi Srinivasan" }, { timeout: 10_000 }),
    ).toBeInTheDocument()
    expect(screen.getAllByText("OP-2026-0501").length).toBeGreaterThan(0)
  })

  test("DashboardPage shows greeting, quick actions and next-up patient from mocked data", async () => {
    const todayKey = getTodayInKolkata()
    const mockAppointments = [
      {
        id: "appt-1",
        patient_id: "patient-1",
        start_at: `${todayKey}T10:00:00+05:30`,
        end_at: `${todayKey}T10:30:00+05:30`,
        status: "scheduled",
        reason: "Checkup",
        notes: null,
        updated_at: `${todayKey}T10:00:00+05:30`,
        invitation_status: "not_sent",
        invitation_sent_at: null,
        invitation_error: null,
        patients: { full_name: "John Doe", op_number: "OP-001", email: null, phone: null, medical_alerts: null },
      },
    ]

    server.use(...dashboardMocks({ today: mockAppointments }))

    restoreSession()
    await router.navigate("/today", { replace: true })
    render(<App />)

    expect(
      await screen.findByRole("heading", { name: /(good (morning|afternoon|evening)|welcome back)/i }),
    ).toBeInTheDocument()
    expect(screen.getAllByText(/upcoming appointments/i).length).toBeGreaterThan(0)
    expect((await screen.findAllByText("John Doe")).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/new patient/i).length).toBeGreaterThan(0)
  })

  test("DashboardPage shows recent active registrations", async () => {
    server.use(...dashboardMocks({ recent: [SYNTHETIC_PATIENT] }))

    restoreSession()
    await router.navigate("/today", { replace: true })
    render(<App />)

    expect(
      await screen.findByRole("heading", { name: /recent patients/i }),
    ).toBeInTheDocument()
    expect((await screen.findAllByText(SYNTHETIC_PATIENT.full_name)).length).toBeGreaterThan(0)
  })

  test("DashboardPage filters upcoming appointments by scheduled status", { timeout: 20_000 }, async () => {
    const [y, mo, d] = getTodayInKolkata().split("-").map(Number)
    const tomorrowKey = new Date(Date.UTC(y, mo - 1, d + 1, 12)).toISOString().slice(0, 10)
    const mockAppointments = [
      {
        id: "appt-scheduled",
        patient_id: "patient-1",
        start_at: `${tomorrowKey}T10:00:00+05:30`,
        end_at: `${tomorrowKey}T10:30:00+05:30`,
        status: "scheduled",
        reason: "Scheduled",
        notes: null,
        updated_at: `${tomorrowKey}T10:00:00+05:30`,
        invitation_status: "not_sent",
        invitation_sent_at: null,
        invitation_error: null,
        patients: { full_name: "Scheduled Patient", op_number: "OP-001", email: null, phone: null, medical_alerts: null },
      },
      {
        id: "appt-completed",
        patient_id: "patient-2",
        start_at: `${tomorrowKey}T14:00:00+05:30`,
        end_at: `${tomorrowKey}T14:30:00+05:30`,
        status: "completed",
        reason: "Completed",
        notes: null,
        updated_at: `${tomorrowKey}T14:00:00+05:30`,
        invitation_status: "not_sent",
        invitation_sent_at: null,
        invitation_error: null,
        patients: { full_name: "Completed Patient", op_number: "OP-002", email: null, phone: null, medical_alerts: null },
      },
    ]

    server.use(...dashboardMocks({ upcoming: mockAppointments }))

    restoreSession()
    await router.navigate("/today", { replace: true })
    render(<App />)

    await waitFor(
      () => {
        expect(screen.queryAllByText(/Scheduled Patient/).length).toBeGreaterThan(0)
      },
      { timeout: 10_000 },
    )
    expect(screen.queryAllByText(/no additional appointments/i).length).toBeGreaterThan(0)
    expect(screen.queryByText(/Completed Patient/)).not.toBeInTheDocument()
  })
})
