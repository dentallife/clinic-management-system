/**
 * Liquid-splash theme/accent transitions, polished (Breakpoint III+).
 *
 * Clicking a theme or accent control used to flash the whole UI to
 * the new colours. Instead a liquid reveal spreads from the exact
 * click point — like ink dropped in water:
 *
 *   - Main reveal: View Transitions circular `clip-path` from the
 *     click point (fallback: an expanding filled circle in the
 *     incoming colour, flipping underneath at full cover).
 *   - Ripple rings: 1–3 accent-coloured rings expand and fade out
 *     behind the reveal edge (top-layer popovers so they paint
 *     above the View Transition snapshots; plain fixed divs on the
 *     fallback path).
 *   - Depth: the outgoing snapshot recedes (tiny scale + tilt +
 *     late fade) while the incoming one settles from a slight
 *     scale/tilt at the click origin — a hint of 3D without moving
 *     any layout.
 *
 * Per-accent personalities vary ripple count, duration scale and
 * settle depth so each colour arrives with its own character.
 *
 * Performance contract (60fps on low-end devices, any network):
 *   - transform + opacity only, plus the single sanctioned
 *     `clip-path` on the VT snapshot; no layout, no filters, no
 *     shadows, no rAF loops, no assets (zero network cost — a throttled
 *     connection cannot drop frames here).
 *   - `will-change` scoped to the active transition only.
 *   - Low-end heuristic (≤2 cores or ≤2 GB device memory): fewer
 *     rings, slightly shorter duration.
 *
 * Accessibility contract:
 *   - App motion pref "Reduced" OR (OS reduced-motion unless the app
 *     pref is explicitly "Full") → instant switch, no splash.
 *   - Splash layers are `aria-hidden`, `pointer-events: none`, and
 *     never take focus; the preference still lands exactly once even
 *     if the tab is hidden mid-splash or a newer splash interrupts.
 *
 * Durations reuse house tokens: `var(--ease-out)`; base reveal
 * 550ms (full-viewport cover is modal-class motion, hence above the
 * routine 300ms band; rings fade out faster than they expand).
 */

export interface SplashPoint {
  x: number
  y: number
}

export interface SplashPersonality {
  rings: number
  durationScale: number
  /** Incoming-snapshot start scale offset (0.008–0.028). */
  settle: number
}

const PERSONALITIES: Record<string, SplashPersonality> = {
  theme: { rings: 2, durationScale: 1, settle: 0.015 },
  blue: { rings: 2, durationScale: 1, settle: 0.015 },
  ocean: { rings: 3, durationScale: 1.06, settle: 0.018 },
  indigo: { rings: 3, durationScale: 1.06, settle: 0.02 },
  teal: { rings: 2, durationScale: 1.14, settle: 0.012 },
  emerald: { rings: 2, durationScale: 1.1, settle: 0.012 },
  violet: { rings: 3, durationScale: 1.08, settle: 0.022 },
  rose: { rings: 2, durationScale: 0.94, settle: 0.028 },
  slate: { rings: 1, durationScale: 0.9, settle: 0.008 },
}

/** Personality for a splash key ("theme" or an accent id). */
export function splashPersonalityFor(key: string): SplashPersonality {
  return PERSONALITIES[key] ?? PERSONALITIES.theme
}

/**
 * Resolve a splash origin from a click event. Keyboard-activated
 * clicks (detail === 0, clientX/Y == 0) fall back to the centre of
 * the element that was activated.
 */
export function splashOriginFromEvent(event: {
  clientX: number
  clientY: number
  detail?: number
  currentTarget?: EventTarget | null
}): SplashPoint {
  if (event.detail !== 0 && (event.clientX > 0 || event.clientY > 0)) {
    return { x: event.clientX, y: event.clientY }
  }
  const el = event.currentTarget as HTMLElement | null | undefined
  if (el && typeof el.getBoundingClientRect === "function") {
    const r = el.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  }
  return { x: event.clientX, y: event.clientY }
}

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)"

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia(REDUCED_MOTION_QUERY).matches
  )
}

function isLowEndDevice(): boolean {
  if (typeof navigator === "undefined") return false
  const cores = navigator.hardwareConcurrency ?? 4
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory
  return cores <= 2 || (typeof memory === "number" && memory <= 2)
}

function coverRadius(x: number, y: number): number {
  const w = window.innerWidth
  const h = window.innerHeight
  return Math.hypot(Math.max(x, w - x), Math.max(y, h - y)) + 8
}

interface ViewTransitionLike {
  ready: Promise<void>
  finished: Promise<void>
  updateCallbackDone: Promise<void>
  skipTransition?: () => void
}
type DocWithViewTransitions = Document & {
  startViewTransition?: (callback: () => void | Promise<void>) => ViewTransitionLike
}

const BASE_DURATION_MS = 550
const EASE_OUT = "cubic-bezier(0.16, 1, 0.3, 1)"

interface ActiveSplash {
  cancel: () => void
  apply: () => void
}
let activeSplash: ActiveSplash | null = null

function supersedeActiveSplash(): void {
  if (!activeSplash) return
  const prev = activeSplash
  activeSplash = null
  prev.cancel()
  prev.apply()
}

/** Spawn expanding ripple rings (top-layer popovers when available). */
function spawnRings(
  origin: SplashPoint,
  color: string,
  personality: SplashPersonality,
  baseDurationMs: number,
): { cleanup: () => void } {
  const lowEnd = isLowEndDevice()
  const ringCount = lowEnd ? Math.min(personality.rings, 1) : personality.rings
  const radius = coverRadius(origin.x, origin.y)
  const layers: HTMLDivElement[] = []
  let cleaned = false

  const cleanup = () => {
    if (cleaned) return
    cleaned = true
    for (const el of layers) {
      try {
        el.hidePopover?.()
      } catch {
        // not shown as popover; plain removal below is enough
      }
      el.remove()
    }
    layers.length = 0
  }

  if (typeof document === "undefined" || ringCount <= 0) return { cleanup }

  for (let i = 0; i < ringCount; i++) {
    const el = document.createElement("div")
    el.setAttribute("aria-hidden", "true")
    el.style.cssText = [
      "position:fixed",
      `left:${origin.x}px`,
      `top:${origin.y}px`,
      "width:28px",
      "height:28px",
      "margin:-14px 0 0 -14px",
      "border-radius:50%",
      `border:2px solid ${color}`,
      "pointer-events:none",
      "opacity:0",
      "will-change:transform,opacity",
    ].join(";")
    document.body.appendChild(el)
    layers.push(el)

    const usePopover = typeof el.showPopover === "function"
    if (usePopover) {
      try {
        el.popover = "manual"
        el.showPopover()
      } catch {
        // fall through: plain fixed div (visible on fallback path)
      }
    }

    if (typeof el.animate !== "function") continue
    const duration = baseDurationMs * (1.3 + i * 0.18)
    const delay = i * 110
    const targetScale = (radius * 2) / 28
    el.animate(
      [
        { transform: "scale(0.4)", opacity: 0.55 },
        { transform: `scale(${targetScale})`, opacity: 0 },
      ],
      { duration, delay, easing: EASE_OUT, fill: "backwards" },
    )
  }

  // Remove the whole ring set once the slowest ring has played out.
  const last = layers[layers.length - 1]
  const slowest = ringCount > 0 ? baseDurationMs * (1.3 + (ringCount - 1) * 0.18) + (ringCount - 1) * 110 : 0
  if (last && typeof last.animate === "function") {
    window.setTimeout(cleanup, slowest + 80)
  } else {
    cleanup()
  }
  return { cleanup }
}

function runFallbackSplash(
  origin: SplashPoint,
  fillColor: string,
  ringColor: string,
  personality: SplashPersonality,
  durationScale: number,
  apply: () => void,
): void {
  supersedeActiveSplash()

  const radius = coverRadius(origin.x, origin.y)
  const rings = spawnRings(origin, ringColor, personality, BASE_DURATION_MS * durationScale)

  const el = document.createElement("div")
  el.setAttribute("aria-hidden", "true")
  el.style.cssText = [
    "position:fixed",
    `left:${origin.x}px`,
    `top:${origin.y}px`,
    `width:${radius * 2}px`,
    `height:${radius * 2}px`,
    "border-radius:50%",
    `background:${fillColor}`,
    "z-index:9999",
    "pointer-events:none",
    "transform:translate(-50%,-50%) scale(0.01)",
    "will-change:transform,opacity",
  ].join(";")
  document.body.appendChild(el)

  if (typeof el.animate !== "function") {
    el.remove()
    rings.cleanup()
    apply()
    return
  }

  let cleaned = false
  const cleanup = () => {
    if (cleaned) return
    cleaned = true
    if (activeSplash?.apply === apply) activeSplash = null
    el.remove()
    rings.cleanup()
  }
  const handle: ActiveSplash = {
    apply,
    cancel: cleanup,
  }
  activeSplash = handle

  const onVisibility = () => {
    if (document.visibilityState === "hidden") {
      try {
        apply()
      } finally {
        cleanup()
      }
    }
  }
  document.addEventListener("visibilitychange", onVisibility)
  const detachVisibility = () => document.removeEventListener("visibilitychange", onVisibility)

  const expand = el.animate(
    [
      { transform: "translate(-50%,-50%) scale(0.01)" },
      { transform: "translate(-50%,-50%) scale(1)" },
    ],
    { duration: 320 * durationScale, easing: EASE_OUT, fill: "forwards" },
  )
  expand.finished
    .then(() => {
      apply()
      const fade = el.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: 180 * durationScale,
        easing: "ease",
        fill: "forwards",
      })
      return fade.finished
    })
    .then(() => {
      detachVisibility()
      cleanup()
    })
    .catch(() => {
      detachVisibility()
      try {
        apply()
      } finally {
        cleanup()
      }
    })
}

export interface SplashTransitionOptions {
  origin: SplashPoint
  /** Personality key: "theme" or an accent id. */
  personalityKey: string
  /** Incoming flood colour for the fallback fill (resolved lazily). */
  fallbackColor: () => string
  /** Ripple ring colour (resolved lazily; usually the accent primary). */
  ringColor: () => string
  /** Apply the underlying preference change (DOM + subscribers). */
  apply: () => void
  /**
   * When true, an OS reduced-motion setting does not block the splash
   * (the app's explicit "Full" motion preference overrides the OS).
   */
  ignoreOsReducedMotion?: boolean
}

/**
 * Run `apply` under a liquid-splash reveal anchored at `origin`.
 * Falls back to a direct apply when motion is reduced, the tab is
 * hidden, or anything goes wrong (the change always lands exactly once).
 */
export function runSplashTransition(opts: SplashTransitionOptions): void {
  const { origin, apply } = opts
  if (typeof document === "undefined") {
    apply()
    return
  }
  if (!opts.ignoreOsReducedMotion && prefersReducedMotion()) {
    apply()
    return
  }
  if (document.visibilityState === "hidden") {
    apply()
    return
  }

  const personality = splashPersonalityFor(opts.personalityKey)
  const lowEnd = isLowEndDevice()
  const durationScale = personality.durationScale * (lowEnd ? 0.85 : 1)
  const durationMs = Math.round(BASE_DURATION_MS * durationScale)

  const doc = document as DocWithViewTransitions
  if (typeof doc.startViewTransition !== "function") {
    runFallbackSplash(origin, opts.fallbackColor(), opts.ringColor(), personality, durationScale, apply)
    return
  }

  supersedeActiveSplash()

  const root = document.documentElement
  root.classList.add("theme-splash-active")
  root.style.setProperty("--vt-splash-x", `${origin.x}px`)
  root.style.setProperty("--vt-splash-y", `${origin.y}px`)
  root.style.setProperty("--vt-splash-r", `${coverRadius(origin.x, origin.y)}px`)
  root.style.setProperty("--vt-splash-duration", `${durationMs}ms`)
  root.style.setProperty("--vt-splash-newscale", `${(1 - personality.settle).toFixed(3)}`)

  const rings = spawnRings(origin, opts.ringColor(), personality, durationMs)

  let applied = false
  const applyOnce = () => {
    if (applied) return
    applied = true
    apply()
  }

  const handle: ActiveSplash = {
    apply: applyOnce,
    cancel: () => {
      rings.cleanup()
      root.classList.remove("theme-splash-active")
    },
  }
  activeSplash = handle

  const onVisibility = () => {
    if (document.visibilityState === "hidden") {
      try {
        transition?.skipTransition?.()
      } catch {
        // already finished/skipped
      }
      applyOnce()
    }
  }
  document.addEventListener("visibilitychange", onVisibility)

  let transition: ViewTransitionLike | null = null
  const finishCleanup = () => {
    document.removeEventListener("visibilitychange", onVisibility)
    rings.cleanup()
    root.classList.remove("theme-splash-active")
    if (activeSplash === handle) activeSplash = null
  }

  try {
    transition = doc.startViewTransition(() => {
      applyOnce()
    })
    // If the transition is skipped (interrupted by a newer one, or
    // the browser aborts it), the update callback may never run —
    // make sure the preference still lands.
    transition.updateCallbackDone.catch(() => applyOnce())
    transition.finished
      .catch(() => undefined)
      .finally(finishCleanup)
  } catch {
    finishCleanup()
    applyOnce()
  }
}
