import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { HttpResponse, http } from "msw"
import { createMemoryRouter, RouterProvider } from "react-router"
import { afterEach, describe, expect, test, vi } from "vitest"
import { PatientCommandPalette } from "@/features/patients"
import { TEST_SUPABASE_URL } from "../mocks/handlers.ts"
import { server } from "../mocks/server.ts"
import { TestProviders } from "../helpers/TestProviders.tsx"
import { restoreSession } from "../helpers/auth.ts"
import { makeSession } from "../helpers/fixtures.ts"

afterEach(() => vi.restoreAllMocks())

const RECENT = [
  {
    id: "p-1",
    op_number: "OP-1",
    full_name: "Aarav Sharma",
    phone: "+919800000001",
  },
]

function renderPalette(path = "/patients") {
  restoreSession(makeSession("staff"))
  const Palette = () => (
    <PatientCommandPalette open onOpenChange={() => {}} />
  )
  const router = createMemoryRouter(
    [
      { path: "/patients", element: <Palette /> },
      {
        path: "/patients/:id",
        element: <div>Patient opened</div>,
      },
    ],
    { initialEntries: [path] },
  )
  return {
    router,
    ...render(<RouterProvider router={router} />, { wrapper: TestProviders }),
  }
}

function installSearch(rows: typeof RECENT | (() => typeof RECENT)) {
  const resolveRows = () => (typeof rows === "function" ? rows() : rows)
  server.use(
    // Server-side palette search (Breakpoint II): honour p_query so
    // typed filtering behaves like the real RPC.
    http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/patient_palette_search`, async ({ request }) => {
      const body = (await request.json()) as { p_query?: string | null }
      const q = (body.p_query ?? "").trim().toLowerCase()
      const all = resolveRows().map((r) => ({
        id: r.id,
        op_number: r.op_number,
        full_name: r.full_name,
        phone: r.phone,
        phone_secondary: null,
        sex: null,
        date_of_birth: null,
        legacy_age_years: null,
        legacy_age_recorded_at: null,
        archived_at: null,
        updated_at: "2026-12-10T00:00:00.000Z",
        last_visit_at: null,
        has_appointment_today: false,
      }))
      return HttpResponse.json(q ? all.filter((r) => r.full_name.toLowerCase().includes(q)) : all)
    }),
    http.get(`${TEST_SUPABASE_URL}/rest/v1/visits`, () => HttpResponse.json([])),
    http.get(`${TEST_SUPABASE_URL}/rest/v1/appointments`, () => HttpResponse.json([])),
    http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/search_clinical_text`, () =>
      HttpResponse.json([]),
    ),
  )
}

describe("PatientCommandPalette", () => {
  test("searches patients by query and navigates on select", async () => {
    const user = userEvent.setup()
    installSearch(RECENT)
    const { router } = renderPalette()

    await user.type(
      screen.getByPlaceholderText(/search patients, appointments/i),
      "Aarav",
    )
    const item = await screen.findByRole("option", { name: /Aarav Sharma/ })
    await user.click(item)

    await waitFor(() =>
      expect(router.state.location.pathname).toBe("/patients/p-1"),
    )
  })

  test("hides the previous result set as soon as the query changes", async () => {
    const user = userEvent.setup()
    installSearch([
      ...RECENT,
      { id: "p-2", op_number: "OP-2", full_name: "Zoya Rao", phone: "+919800000002" },
    ])
    renderPalette()

    await user.type(
      screen.getByPlaceholderText(/search patients, appointments/i),
      "Aarav",
    )
    expect(
      await screen.findByRole("option", { name: /Aarav Sharma/ }),
    ).toBeInTheDocument()

    await user.clear(screen.getByPlaceholderText(/search patients, appointments/i))
    await user.type(
      screen.getByPlaceholderText(/search patients, appointments/i),
      "Zoya",
    )

    expect(
      await screen.findByRole("option", { name: /Zoya Rao/ }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole("option", { name: /Aarav Sharma/ }),
    ).not.toBeInTheDocument()
  })

  test("surfaces search failures instead of silently emptying", async () => {
    const user = userEvent.setup()
    server.use(
      http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/patient_palette_search`, () =>
        HttpResponse.json({ message: "network down" }, { status: 500 }),
      ),
    )
    renderPalette()

    await user.type(
      screen.getByPlaceholderText(/search patients, appointments/i),
      "x",
    )
    expect(
      await screen.findByText(/could not search/i),
    ).toBeInTheDocument()
    await user.keyboard("{Escape}")
  })
})
