import { lazy, Suspense, useEffect, type ReactNode } from "react"
import { createBrowserRouter, Navigate, useNavigate, type RouteObject } from "react-router"
import { useAuth, type Capability } from "@/features/auth/auth-core"
import { useWorkspacePreferences } from "@/shared/lib/preferences"
import { ErrorBoundary, RouteErrorFallback } from "./ErrorBoundary"
import { MaintenancePage } from "./MaintenancePage"
import { FullPageLoading, NotFoundPage, RequireAuthentication, RequireCapability } from "./guards"
import { showcaseRoute } from "./showcase/showcase-route"
import {
  CalendarPage,
  DashboardPage,
  HomePage,
  InviteAcceptPage,
  PageLoading,
  PatientFormPage,
  PatientRecordPage,
  PatientsPage,
  PrivacyPage,
  ProfilePage,
  TeamPage,
  TermsPage,
} from "./RoutePages"

const AppLayout = lazy(() =>
  import("./layout/AppLayout").then(({ AppLayout }) => ({ default: AppLayout }))
)

/**
 * `/welcome` is no longer a page: the interactive tour runs in-app
 * over the real workspace (TourHost in the shell). Landing here arms
 * the tour-start flag (replay when the legacy replay session flag is
 * present, else first_run) and replaces to the user's landing path.
 */
const TOUR_START_STORAGE_KEY = "dentallife:tour-start"
const ONBOARDING_REPLAY_STORAGE_KEY = "dentallife:onboarding-replay"

function writeWelcomeTourStart(): void {
  try {
    // A fresh flag (e.g. a StrictMode double-effect) keeps its source.
    const existing = window.sessionStorage.getItem(TOUR_START_STORAGE_KEY)
    if (existing) {
      try {
        const parsed: unknown = JSON.parse(existing)
        const at =
          parsed && typeof parsed === "object"
            ? (parsed as { at?: unknown }).at
            : null
        if (typeof at === "number" && Date.now() - at < 60_000) return
      } catch {
        // Malformed existing flag: overwrite below.
      }
    }
    let source: "first_run" | "replay" = "first_run"
    if (window.sessionStorage.getItem(ONBOARDING_REPLAY_STORAGE_KEY) !== null) {
      source = "replay"
      window.sessionStorage.removeItem(ONBOARDING_REPLAY_STORAGE_KEY)
    }
    window.sessionStorage.setItem(
      TOUR_START_STORAGE_KEY,
      JSON.stringify({ source, at: Date.now() }),
    )
    window.dispatchEvent(new CustomEvent(TOUR_START_STORAGE_KEY))
  } catch {
    // Storage unavailable: the tour simply does not auto-start.
  }
}

function WelcomeTourStartRedirect() {
  const navigate = useNavigate()
  const { can } = useAuth()
  const prefs = useWorkspacePreferences()
  const target =
    prefs.landingPage === "patients" && can("patients.view")
      ? "/patients"
      : prefs.landingPage === "calendar" && can("appointments.view")
        ? "/calendar"
        : "/today"
  useEffect(() => {
    writeWelcomeTourStart()
    navigate(target, { replace: true })
  }, [navigate, target])
  return null
}

/** Post-sign-in landing: the user's workspace preference, capability-gated. */
function LandingRedirect() {
  const { can } = useAuth()
  const prefs = useWorkspacePreferences()
  const target =
    prefs.landingPage === "patients" && can("patients.view")
      ? "/patients"
      : prefs.landingPage === "calendar" && can("appointments.view")
        ? "/calendar"
        : "/today"
  return <Navigate to={target} replace />
}

function page(element: ReactNode, loadingLabel?: string) {
  return (
    <Suspense fallback={<PageLoading label={loadingLabel} />}>{element}</Suspense>
  )
}

function guardedPage(path: string, capability: Capability, element: ReactNode, loadingLabel?: string): RouteObject {
  return {
    element: <RequireCapability capability={capability} />,
    children: [{ path, element: page(element, loadingLabel) }],
  }
}

const routes: RouteObject[] = [
  // Development-only primitive showcase (Phase 11.2); see showcase-route.ts.
  ...(showcaseRoute ? [showcaseRoute] : []),
  {
    errorElement: <RouteErrorFallback />,
    children: [
      { path: "/", element: <HomePage /> },
      { path: "/home", element: <Navigate to="/" replace /> },
      { path: "/maintenance", element: <MaintenancePage /> },
      { path: "/privacy", element: <PrivacyPage /> },
      { path: "/terms", element: <TermsPage /> },
      { path: "/invite/accept", element: page(<InviteAcceptPage />, "Checking your invitation…") },
      {
        element: <RequireAuthentication />,
        children: [
          // Tour entry shim: OUTSIDE the AppLayout shell (the tour itself
          // runs in the shell via TourHost), any ready (authenticated,
          // active-member) user, no capability guard beyond
          // RequireAuthentication itself. Arms the tour-start flag and
          // replaces to the user's landing path.
          { path: "/welcome", element: <WelcomeTourStartRedirect /> },
          {
            element: (
              <ErrorBoundary>
                <Suspense fallback={<FullPageLoading label="Getting your workspace ready…" />}>
                  <AppLayout />
                </Suspense>
              </ErrorBoundary>
            ),
            children: [
              guardedPage("/today", "dashboard.view", <DashboardPage />, "Getting your workspace ready…"),
              guardedPage("/overview", "dashboard.view", <DashboardPage />, "Getting your workspace ready…"),
              guardedPage("/patients", "patients.view", <PatientsPage />, "Opening the patient directory…"),
              guardedPage("/patients/new", "patients.manage", <PatientFormPage />, "Opening the patient form…"),
              guardedPage("/patients/:id", "patients.view", <PatientRecordPage />, "Retrieving patient history…"),
              guardedPage("/patients/:id/edit", "patients.manage", <PatientFormPage />, "Opening the patient form…"),
              guardedPage("/calendar", "appointments.view", <CalendarPage />, "Getting your schedule ready…"),
              guardedPage("/profile", "profile.view", <ProfilePage />, "Opening your profile…"),
              guardedPage("/team", "team.view", <TeamPage />, "Opening Team & Access…"),
              { path: "/settings", element: <Navigate to="/profile?tab=administration" replace /> },
              { path: "/login", element: <LandingRedirect /> },
              {
                // Password-recovery emails land here; while in `recovery`
                // state the guard renders the update form for any path.
                // Once authorized, send the user to their landing page.
                path: "/reset-password",
                element: <LandingRedirect />,
              },
              { path: "*", element: <NotFoundPage /> },
            ],
          },
        ],
      },
    ],
  },
]

export const router = createBrowserRouter(routes)
