import { createClient, type SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "./database.types.ts"
import {
  isSupabaseConfigured,
  supabaseConfig,
} from "../../shared/config/env.ts"

/**
 * Auth callback error captured synchronously at module init, before the
 * Supabase client parses and strips the URL (Phase 11.8 §9). Only the
 * presence/type of an error is retained — never tokens or descriptions.
 */
export const authCallbackError: { type: string | null } | null = (() => {
  if (typeof window === "undefined") return null
  try {
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""))
    const search = new URLSearchParams(window.location.search)
    const hasError =
      hash.get("error") ||
      hash.get("error_description") ||
      search.get("error") ||
      search.get("error_description")
    if (!hasError) return null
    return { type: hash.get("type") ?? search.get("type") }
  } catch {
    return null
  }
})()

export const supabase: SupabaseClient<Database> | null =
  isSupabaseConfigured && supabaseConfig.url && supabaseConfig.anonKey
    ? createClient<Database>(supabaseConfig.url, supabaseConfig.anonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
          experimental: { passkey: true },
        },
      })
    : null

export { isSupabaseConfigured }

// Observability bootstrap: PostHog is loaded lazily from here — the
// first infrastructure module every feature API touches — so the SDK
// stays out of the entry chunk and app-layer files never import
// infrastructure directly (arch:check). A load failure is non-fatal.
// Test mode stays hermetic: SDK instrumentation must not wrap the
// doubles the auth suites drive.
// Deferred to idle/first-interaction (2026-12-20 perf pass): the
// SDK chunk download + init no longer race first paint. Events
// captured before readiness await the same ensureClient() promise,
// so nothing is lost — captures simply resolve a few idle-ms later.
// Runs even with no key configured so development builds surface
// the missing-key error loudly; production no-ops silently
// (privacy contract in infrastructure/posthog/client.ts).
if (import.meta.env.MODE !== "test") {
  const bootTelemetry = () => {
    void import("../posthog/index.ts")
      .then((m) => m.initTelemetry())
      .catch(() => undefined)
  }
  if (typeof window !== "undefined") {
    const ric = (
      window as Window & {
        requestIdleCallback?: (
          cb: () => void,
          opts?: { timeout?: number },
        ) => number
      }
    ).requestIdleCallback
    if (ric) {
      ric.call(window, bootTelemetry, { timeout: 2500 })
    } else {
      window.setTimeout(bootTelemetry, 1200)
    }
    // First interaction boots immediately — the SDK never has to
    // wait for idle once the user is active.
    const kick = () => {
      bootTelemetry()
      window.removeEventListener("pointerdown", kick, true)
      window.removeEventListener("keydown", kick, true)
    }
    window.addEventListener("pointerdown", kick, { once: true, capture: true })
    window.addEventListener("keydown", kick, { once: true, capture: true })
  } else {
    bootTelemetry()
  }
}
