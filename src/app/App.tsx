import { lazy, Suspense, useEffect } from "react"
import { MotionConfig } from "motion/react"
import { RouterProvider } from "react-router/dom"
import { AuthProvider, AuthTelemetryBridge } from "@/features/auth/auth-core"
import { ErrorBoundary } from "./ErrorBoundary"
import { router } from "./router"
import { initPwa } from "@/shared/pwa/register"
import { initInstallCapture } from "@/shared/pwa/install"
import { useWorkspacePreferences } from "@/shared/lib/preferences"
import { UpdatePrompt } from "@/shared/pwa/UpdatePrompt"
import { QueryProvider } from "./QueryProvider"
import { isMaintenanceActive } from "./maintenance"
import { MaintenancePage } from "./MaintenancePage"

const Toaster = lazy(() =>
  import("@/shared/ui/primitives/sonner").then(({ Toaster }) => ({ default: Toaster }))
)

export function App() {
  const prefs = useWorkspacePreferences()
  useEffect(() => {
    initInstallCapture()
    initPwa()
  }, [])

  // Developer-triggered maintenance (build flag + per-device
  // override; see ./maintenance.ts). Rendered before auth/router
  // providers so the holding page works signed-out and cannot be
  // navigated around. PWA init above still runs (update prompts
  // stay correct when maintenance lifts).
  if (isMaintenanceActive()) {
    return (
      <MotionConfig reducedMotion={prefs.motion === "reduced" ? "always" : prefs.motion === "full" ? "never" : "user"}>
        <ErrorBoundary>
          <MaintenancePage />
        </ErrorBoundary>
      </MotionConfig>
    )
  }

  return (
    <MotionConfig reducedMotion={prefs.motion === "reduced" ? "always" : prefs.motion === "full" ? "never" : "user"}>
      <ErrorBoundary>
        <AuthProvider>
          <AuthTelemetryBridge />
          <QueryProvider>
            <RouterProvider router={router} />
            <Suspense fallback={null}>
              <Toaster />
            </Suspense>
            <UpdatePrompt />
          </QueryProvider>
        </AuthProvider>
      </ErrorBoundary>
    </MotionConfig>
  )
}
