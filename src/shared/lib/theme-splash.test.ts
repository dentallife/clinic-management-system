import { afterEach, describe, expect, test, vi } from "vitest"
import {
  prefersReducedMotion,
  runSplashTransition,
  splashOriginFromEvent,
  splashPersonalityFor,
} from "./theme-splash"

function stubMatchMedia(reduced: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: reduced && query.includes("prefers-reduced-motion"),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(() => false),
      onchange: null,
    })),
  )
}

afterEach(() => {
  vi.unstubAllGlobals()
  document.documentElement.classList.remove("theme-splash-active")
  document.documentElement.removeAttribute("style")
  document.body.innerHTML = ""
  delete (document as unknown as Record<string, unknown>).startViewTransition
})

describe("splashOriginFromEvent", () => {
  test("uses pointer coordinates for mouse clicks", () => {
    const origin = splashOriginFromEvent({ clientX: 120, clientY: 64, detail: 1, currentTarget: null })
    expect(origin).toEqual({ x: 120, y: 64 })
  })

  test("falls back to element centre for keyboard activation (detail 0)", () => {
    const el = document.createElement("button")
    el.getBoundingClientRect = () =>
      ({ left: 100, top: 40, width: 60, height: 24, right: 160, bottom: 64, x: 100, y: 40, toJSON: () => ({}) }) as DOMRect
    const origin = splashOriginFromEvent({ clientX: 0, clientY: 0, detail: 0, currentTarget: el })
    expect(origin).toEqual({ x: 130, y: 52 })
  })
})

describe("prefersReducedMotion", () => {
  test("reflects the OS media query", () => {
    stubMatchMedia(true)
    expect(prefersReducedMotion()).toBe(true)
    stubMatchMedia(false)
    expect(prefersReducedMotion()).toBe(false)
  })
})

describe("runSplashTransition", () => {
  test("applies immediately under reduced motion (no View Transition)", () => {
    stubMatchMedia(true)
    const startViewTransition = vi.fn()
    ;(document as unknown as Record<string, unknown>).startViewTransition = startViewTransition
    const apply = vi.fn()
    runSplashTransition({ origin: { x: 10, y: 10 }, personalityKey: "theme", fallbackColor: () => "#000", ringColor: () => "#2563eb", apply })
    expect(apply).toHaveBeenCalledTimes(1)
    expect(startViewTransition).not.toHaveBeenCalled()
  })

  test("View Transition path: sets splash vars and applies inside the callback", async () => {
    stubMatchMedia(false)
    let captured: (() => void) | null = null
    ;(document as unknown as Record<string, unknown>).startViewTransition = vi.fn(
      (cb: () => void) => {
        captured = cb
        return {
          ready: Promise.resolve(),
          finished: Promise.resolve(),
          updateCallbackDone: Promise.resolve(),
        }
      },
    )
    const apply = vi.fn()
    runSplashTransition({ origin: { x: 200, y: 120 }, personalityKey: "ocean", fallbackColor: () => "#111", ringColor: () => "#2563eb", apply })
    expect(document.documentElement.classList.contains("theme-splash-active")).toBe(true)
    expect(document.documentElement.style.getPropertyValue("--vt-splash-x")).toBe("200px")
    expect(document.documentElement.style.getPropertyValue("--vt-splash-y")).toBe("120px")
    expect(document.documentElement.style.getPropertyValue("--vt-splash-r").endsWith("px")).toBe(true)
    // ocean personality: 550ms * 1.06 = 583ms
    expect(document.documentElement.style.getPropertyValue("--vt-splash-duration")).toBe("583ms")
    expect(apply).not.toHaveBeenCalled()
    ;(captured as (() => void) | null)?.()
    expect(apply).toHaveBeenCalledTimes(1)
    // class cleanup happens when the transition finishes
    await Promise.resolve()
    await Promise.resolve()
    expect(document.documentElement.classList.contains("theme-splash-active")).toBe(false)
  })

  test("fallback path (no View Transitions): fills from origin, applies when covered", async () => {
    stubMatchMedia(false)
    const animateMock = vi.fn(() => ({ finished: Promise.resolve() }))
    const originalAnimate = HTMLElement.prototype.animate
    HTMLElement.prototype.animate = animateMock as unknown as typeof HTMLElement.prototype.animate
    try {
      const apply = vi.fn()
      runSplashTransition({ origin: { x: 30, y: 30 }, personalityKey: "theme", fallbackColor: () => "rgb(16, 17, 20)", ringColor: () => "#2563eb", apply })
      const circle = [...document.body.querySelectorAll("div")].find(
        (d) => (d as HTMLDivElement).style.zIndex === "9999",
      ) as HTMLDivElement | undefined
      expect(circle).not.toBeUndefined()
      expect(circle?.style.background).toBe("rgb(16, 17, 20)")
      expect(animateMock).toHaveBeenCalled()
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
      expect(apply).toHaveBeenCalled()
    } finally {
      HTMLElement.prototype.animate = originalAnimate
    }
  })
})

describe("splashPersonalityFor", () => {
  test("unknown keys fall back to the theme personality", () => {
    expect(splashPersonalityFor("nope")).toEqual(splashPersonalityFor("theme"))
  })

  test("accents carry distinct ripple/duration personalities", () => {
    expect(splashPersonalityFor("rose").durationScale).toBeLessThan(1)
    expect(splashPersonalityFor("teal").durationScale).toBeGreaterThan(1)
    expect(splashPersonalityFor("slate").rings).toBe(1)
    expect(splashPersonalityFor("violet").rings).toBe(3)
    expect(splashPersonalityFor("violet").settle).toBeGreaterThan(splashPersonalityFor("slate").settle)
  })
})

describe("runSplashTransition motion override", () => {
  test("ignoreOsReducedMotion (app Full) still runs the splash under OS reduced-motion", () => {
    stubMatchMedia(true)
    let captured: (() => void) | null = null
    ;(document as unknown as Record<string, unknown>).startViewTransition = vi.fn(
      (cb: () => void) => {
        captured = cb
        return { ready: Promise.resolve(), finished: Promise.resolve(), updateCallbackDone: Promise.resolve() }
      },
    )
    const apply = vi.fn()
    runSplashTransition({
      origin: { x: 10, y: 10 },
      personalityKey: "theme",
      fallbackColor: () => "#000",
      ringColor: () => "#2563eb",
      ignoreOsReducedMotion: true,
      apply,
    })
    expect(apply).not.toHaveBeenCalled()
    ;(captured as (() => void) | null)?.()
    expect(apply).toHaveBeenCalledTimes(1)
  })
})
