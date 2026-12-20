import { HttpResponse, http } from "msw"

export const TEST_SUPABASE_URL = "http://127.0.0.1:28744"

export const defaultHandlers = [
  http.get(`${TEST_SUPABASE_URL}/auth/v1/user`, () =>
    HttpResponse.json({
      id: "user-staff-1",
      email: "staff@dentallife.test",
      app_metadata: {},
      user_metadata: {},
      aud: "authenticated",
      created_at: "2026-12-09T00:00:00.000Z",
    }),
  ),
  http.post(`${TEST_SUPABASE_URL}/auth/v1/logout`, () =>
    new HttpResponse(null, { status: 204 }),
  ),
  http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/current_staff_access`, () =>
    HttpResponse.json([
      {
        role: "staff",
        member_status: "active",
        full_name: "Dr. Asha Rao",
        designation: "Dentist",
        access_request_status: null,
      },
    ]),
  ),
  http.head(`${TEST_SUPABASE_URL}/rest/v1/patients`, () =>
    new HttpResponse(null, { status: 200, headers: { "content-range": "0-0/0" } }),
  ),
  http.get(`${TEST_SUPABASE_URL}/rest/v1/patients`, () =>
    HttpResponse.json([]),
  ),
  http.head(`${TEST_SUPABASE_URL}/rest/v1/appointments`, () =>
    new HttpResponse(null, { status: 200, headers: { "content-range": "0-0/0" } }),
  ),
  http.get(`${TEST_SUPABASE_URL}/rest/v1/appointments`, () =>
    HttpResponse.json([]),
  ),
  http.head(`${TEST_SUPABASE_URL}/rest/v1/treatments`, () =>
    new HttpResponse(null, { status: 200, headers: { "content-range": "0-0/0" } }),
  ),
  http.get(`${TEST_SUPABASE_URL}/rest/v1/treatments`, () =>
    HttpResponse.json([]),
  ),
  http.head(`${TEST_SUPABASE_URL}/rest/v1/visits`, () =>
    new HttpResponse(null, { status: 200, headers: { "content-range": "0-0/0" } }),
  ),
  http.get(`${TEST_SUPABASE_URL}/rest/v1/visits`, () =>
    HttpResponse.json([]),
  ),
  http.head(`${TEST_SUPABASE_URL}/rest/v1/access_requests`, () =>
    new HttpResponse(null, { status: 200, headers: { "content-range": "0-0/0" } }),
  ),
  http.get(`${TEST_SUPABASE_URL}/rest/v1/access_requests`, () =>
    HttpResponse.json([]),
  ),
  http.get(`${TEST_SUPABASE_URL}/rest/v1/staff`, () =>
    HttpResponse.json([]),
  ),
  http.get(`${TEST_SUPABASE_URL}/rest/v1/clinic_settings`, ({ request }) => {
    const row = {
      id: 1,
      clinic_name: "DentalLife",
      email: "clinic@dentallife.test",
      phone: "+919800000000",
      opening_time: "09:00:00",
      closing_time: "20:00:00",
      working_days: [1, 2, 3, 4, 5, 6],
      slot_interval_minutes: 15,
      allow_out_of_hours: false,
      updated_by: "user-staff-1",
      updated_at: "2026-12-09T00:00:00.000Z",
    }
    // PostgREST .single() requests a singular object response.
    return request.headers.get("Accept")?.includes("vnd.pgrst.object")
      ? HttpResponse.json(row)
      : HttpResponse.json([row])
  }),
  http.get(`${TEST_SUPABASE_URL}/rest/v1/clinic_invitations`, () =>
    HttpResponse.json([]),
  ),
  http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/list_admin_activity`, () =>
    HttpResponse.json([]),
  ),
  // Directory RPC (Breakpoint II): honour p_query minimally so
  // component tests exercise real filtering shape.
  http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/patient_directory`, async ({ request }) => {
    const body = (await request.json()) as { p_query?: string | null }
    const q = (body.p_query ?? "").toLowerCase()
    const all = [
      {
        id: "p-1", op_number: "OP-1", full_name: "Lakshmi Srinivasan",
        date_of_birth: null, legacy_age_years: 58, legacy_age_recorded_at: null,
        sex: "Female", phone: "+919840012345", phone_secondary: null,
        created_at: "2026-12-01T00:00:00.000Z", updated_at: "2026-12-10T00:00:00.000Z",
        last_visit_at: null, next_start_at: null, next_reason: null,
        past_due_start_at: null, past_due_count: 0,
        has_active_treatment: false, active_treatment_type: null,
      },
    ]
    const rows = q ? all.filter((r) => r.full_name.toLowerCase().includes(q)) : all
    return HttpResponse.json(rows.map((r) => ({ ...r, total_count: rows.length })))
  }),
  http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/patient_palette_search`, async ({ request }) => {
    const body = (await request.json()) as { p_query?: string | null }
    const q = (body.p_query ?? "").toLowerCase()
    const all = [
      {
        id: "p-1", op_number: "OP-1", full_name: "Aarav Sharma",
        phone: "+919800000001", phone_secondary: null, sex: "Male",
        date_of_birth: null, legacy_age_years: null, legacy_age_recorded_at: null,
        archived_at: null, updated_at: "2026-12-10T00:00:00.000Z",
        last_visit_at: null, has_appointment_today: false,
      },
      {
        id: "p-2", op_number: "OP-2", full_name: "Zoya Rao",
        phone: "+919800000002", phone_secondary: null, sex: "Female",
        date_of_birth: null, legacy_age_years: null, legacy_age_recorded_at: null,
        archived_at: null, updated_at: "2026-12-09T00:00:00.000Z",
        last_visit_at: null, has_appointment_today: false,
      },
    ]
    return HttpResponse.json(q ? all.filter((r) => r.full_name.toLowerCase().includes(q)) : all)
  }),
  http.head(`${TEST_SUPABASE_URL}/rest/v1/clinic_settings`, () =>
    new HttpResponse(null, { status: 200, headers: { "content-range": "0-0/0" } }),
  ),
]
