import * as React from "react"
import { PREFERENCE_CHANGED_EVENT } from "./telemetry-emit.ts"
import {
  prefersReducedMotion,
  runSplashTransition,
  type SplashPoint,
} from "./theme-splash.ts"

export type { SplashPoint }

/**
 * Unified personal workspace preferences (single source of truth).
 *
 * One device-level store backs appearance, workspace, calendar-default and
 * patient-directory preferences. Feature pages that historically owned their
 * own localStorage keys (calendar view, patient table) keep working through
 * mirror writes: the unified store writes the legacy keys, and seeds itself
 * from them on first load, so no existing preference is lost.
 *
 * Values are non-sensitive presentation/workflow choices only — never
 * clinical data, search terms, or credentials.
 */

export type ThemeMode = "system" | "light" | "dark"
export type AccentId = "blue" | "ocean" | "indigo" | "teal" | "emerald" | "violet" | "rose" | "slate"
export type Density = "compact" | "balanced" | "comfortable" | "spacious"
export type TextSize = "small" | "standard" | "large" | "xlarge"
export type MotionPref = "system" | "full" | "reduced"
export type LandingPage = "today" | "patients" | "calendar"
export type SidebarMode = "remember" | "expanded" | "collapsed"
export type CalendarDefaultView = "day" | "week" | "month" | "agenda"

export interface WorkspacePreferences {
  theme: ThemeMode
  accent: AccentId
  density: Density
  textSize: TextSize
  motion: MotionPref
  landingPage: LandingPage
  sidebarMode: SidebarMode
  /** Temporary hover expansion of the collapsed rail (independent of startup state). */
  sidebarHoverExpand: boolean
  /** null = automatic (existing device/viewport default in Calendar). */
  calendarView: CalendarDefaultView | null
  patientSortColumn: string
  patientSortDir: "asc" | "desc"
  patientPageSize: number
  patientHiddenCols: string[]
}

export const DEFAULT_WORKSPACE_PREFERENCES: WorkspacePreferences = {
  theme: "system",
  accent: "blue",
  density: "balanced",
  textSize: "standard",
  motion: "system",
  landingPage: "today",
  sidebarMode: "remember",
  sidebarHoverExpand: true,
  calendarView: null,
  patientSortColumn: "updated_at",
  patientSortDir: "desc",
  patientPageSize: 25,
  patientHiddenCols: [],
}

/** Optional patient-directory columns (shared contract with PatientsPage). */
export const PATIENT_DIRECTORY_COLUMNS = [
  { id: "demographics", label: "Age & sex" },
  { id: "contact", label: "Contact" },
  { id: "last_visit", label: "Last visit" },
  { id: "next_appointment", label: "Appointment" },
  { id: "registered", label: "Registered" },
] as const

const STORE_KEY = "dentallife:workspace-prefs"
const LEGACY_CALENDAR_VIEW_KEY = "dentallife:calendar-view"
const LEGACY_PATIENT_TABLE_KEY = "dentallife:patients-table-prefs"

const THEMES: readonly ThemeMode[] = ["system", "light", "dark"]
const ACCENTS: readonly AccentId[] = ["blue", "ocean", "indigo", "teal", "emerald", "violet", "rose", "slate"]
const CALENDAR_VIEWS: readonly CalendarDefaultView[] = ["day", "week", "month", "agenda"]
const PATIENT_PAGE_SIZES: readonly number[] = [25, 50, 100]

function isOneOf<T extends string>(value: unknown, allowed: readonly T[]): value is T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value)
}

function sanitize(raw: unknown, base: WorkspacePreferences): WorkspacePreferences {
  if (!raw || typeof raw !== "object") return base
  const next = { ...base }
  const record = raw as Record<string, unknown>
  if (isOneOf(record.theme, THEMES)) next.theme = record.theme
  if (isOneOf(record.accent, ACCENTS)) next.accent = record.accent
  if (
    record.density === "compact" ||
    record.density === "balanced" ||
    record.density === "comfortable" ||
    record.density === "spacious"
  ) {
    next.density = record.density
  }
  if (
    record.textSize === "small" ||
    record.textSize === "standard" ||
    record.textSize === "large" ||
    record.textSize === "xlarge"
  ) {
    next.textSize = record.textSize
  }
  if (record.motion === "system" || record.motion === "full" || record.motion === "reduced") {
    next.motion = record.motion
  }
  if (record.landingPage === "today" || record.landingPage === "patients" || record.landingPage === "calendar") {
    next.landingPage = record.landingPage
  }
  if (record.sidebarMode === "hover") {
    // Legacy combined mode migrates to Compact startup + hover expansion.
    next.sidebarMode = "collapsed"
    next.sidebarHoverExpand = true
  } else if (
    record.sidebarMode === "remember" ||
    record.sidebarMode === "expanded" ||
    record.sidebarMode === "collapsed"
  ) {
    next.sidebarMode = record.sidebarMode
  }
  if (typeof record.sidebarHoverExpand === "boolean") {
    next.sidebarHoverExpand = record.sidebarHoverExpand
  }
  if (record.calendarView === null) next.calendarView = null
  else if (isOneOf(record.calendarView, CALENDAR_VIEWS)) next.calendarView = record.calendarView
  if (typeof record.patientSortColumn === "string" && record.patientSortColumn.length > 0) {
    next.patientSortColumn = record.patientSortColumn.slice(0, 40)
  }
  if (record.patientSortDir === "asc" || record.patientSortDir === "desc") next.patientSortDir = record.patientSortDir
  if (typeof record.patientPageSize === "number" && PATIENT_PAGE_SIZES.includes(record.patientPageSize)) {
    next.patientPageSize = record.patientPageSize
  }
  if (Array.isArray(record.patientHiddenCols)) {
    next.patientHiddenCols = record.patientHiddenCols
      .filter((value): value is string => typeof value === "string")
      .slice(0, 10)
  }
  return next
}

function seedFromLegacy(base: WorkspacePreferences): WorkspacePreferences {
  const next = { ...base }
  try {
    const view = window.localStorage.getItem(LEGACY_CALENDAR_VIEW_KEY)
    if (isOneOf(view, CALENDAR_VIEWS)) next.calendarView = view
    const rawTable = window.localStorage.getItem(LEGACY_PATIENT_TABLE_KEY)
    if (rawTable) {
      const parsed = JSON.parse(rawTable) as { hiddenCols?: unknown; density?: unknown }
      if (Array.isArray(parsed.hiddenCols)) {
        next.patientHiddenCols = parsed.hiddenCols.filter(
          (value): value is string => typeof value === "string",
        )
      }
      if (
        parsed.density === "compact" ||
        parsed.density === "balanced" ||
        parsed.density === "comfortable" ||
        parsed.density === "spacious"
      ) {
        next.density = parsed.density
      }
    }
  } catch {
    // Storage unavailable (private mode): defaults apply.
  }
  return next
}

function loadInitialPreferences(): WorkspacePreferences {
  const base = { ...DEFAULT_WORKSPACE_PREFERENCES, patientHiddenCols: [] as string[] }
  if (typeof window === "undefined") return base
  try {
    const raw = window.localStorage.getItem(STORE_KEY)
    if (raw) return sanitize(JSON.parse(raw) as unknown, base)
  } catch {
    // Fall through to legacy seeding / defaults.
  }
  return seedFromLegacy(base)
}

let current: WorkspacePreferences | null = null
const listeners = new Set<() => void>()

function notify() {
  for (const listener of listeners) listener()
}

export function isDarkTheme(theme: ThemeMode): boolean {
  if (theme === "dark") return true
  if (theme === "light") return false
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches
  )
}

/** Apply preferences to the document root (theme class + feature attrs). */
export function applyWorkspacePreferences(prefs: WorkspacePreferences): void {
  if (typeof document === "undefined") return
  const root = document.documentElement
  const dark = isDarkTheme(prefs.theme)
  root.classList.toggle("dark", dark)
  root.style.colorScheme = dark ? "dark" : "light"
  if (prefs.accent === "blue") delete root.dataset.accent
  else root.dataset.accent = prefs.accent
  if (prefs.density !== "comfortable") root.dataset.density = prefs.density
  else delete root.dataset.density
  if (prefs.textSize !== "standard") root.dataset.textSize = prefs.textSize
  else delete root.dataset.textSize
  if (prefs.motion === "reduced") root.dataset.motion = "reduced"
  else delete root.dataset.motion
}

function persist(prefs: WorkspacePreferences): void {
  try {
    window.localStorage.setItem(STORE_KEY, JSON.stringify(prefs))
    // Legacy mirrors keep Calendar / Patients contracts working unchanged.
    if (prefs.calendarView) {
      window.localStorage.setItem(LEGACY_CALENDAR_VIEW_KEY, prefs.calendarView)
    } else {
      window.localStorage.removeItem(LEGACY_CALENDAR_VIEW_KEY)
    }
    window.localStorage.setItem(
      LEGACY_PATIENT_TABLE_KEY,
      JSON.stringify({ hiddenCols: prefs.patientHiddenCols, density: prefs.density }),
    )
  } catch {
    // Storage unavailable: preference applies for this session only.
  }
}

let mediaListenerInstalled = false

/** Initialise once at startup (before first render) and mirror OS changes. */
export function initWorkspacePreferences(): WorkspacePreferences {
  if (!current) current = loadInitialPreferences()
  applyWorkspacePreferences(current)
  if (!mediaListenerInstalled && typeof window !== "undefined" && typeof window.matchMedia === "function") {
    mediaListenerInstalled = true
    const mq = window.matchMedia("(prefers-color-scheme: dark)")
    mq.addEventListener("change", () => {
      if (!current) return
      applyWorkspacePreferences(current)
      if (current.theme === "system") {
        // New snapshot identity so subscribers re-render with the new mode.
        current = { ...current }
        notify()
      }
    })
  }
  return current
}

export function getWorkspacePreferences(): WorkspacePreferences {
  return current ?? initWorkspacePreferences()
}

/**
 * Notify the telemetry pipeline that a preference changed. Only
 * enum-like string values (and null = "automatic") are forwarded;
 * arrays/numbers/booleans stay local. The registry sanitizer is
 * the second gate (unknown keys never capture).
 */
function dispatchPreferenceChanged(
  key: keyof WorkspacePreferences,
  value: WorkspacePreferences[keyof WorkspacePreferences],
): void {
  if (typeof window === "undefined") return
  const serialized =
    value === null ? "automatic" : typeof value === "string" ? value : null
  if (serialized === null) return
  try {
    window.dispatchEvent(
      new CustomEvent(PREFERENCE_CHANGED_EVENT, {
        detail: { key, value: serialized },
      }),
    )
  } catch {
    // Telemetry must never break preference persistence.
  }
}

/**
 * Resolve splash colours by probing the incoming theme's tokens
 * synchronously (toggle → read → restore in the same frame, so
 * nothing paints in between). Returns the page background (theme
 * flood) and the accent primary (ring colour).
 */
function probeSplashColors(next: WorkspacePreferences): { background: string; primary: string } {
  const fallback = { background: "#f3f4f6", primary: "#2563eb" }
  if (typeof document === "undefined") return fallback
  const root = document.documentElement
  const prevDark = root.classList.contains("dark")
  const prevAccent = root.dataset.accent
  const dark = isDarkTheme(next.theme)
  root.classList.toggle("dark", dark)
  if (next.accent === "blue") delete root.dataset.accent
  else root.dataset.accent = next.accent
  const cs = window.getComputedStyle(root)
  const background = cs.getPropertyValue("--color-background").trim() || (dark ? "#101114" : "#f3f4f6")
  const primary = cs.getPropertyValue("--color-primary").trim() || fallback.primary
  root.classList.toggle("dark", prevDark)
  if (prevAccent === undefined) delete root.dataset.accent
  else root.dataset.accent = prevAccent
  return { background, primary }
}

/**
 * Splash gating: the app's explicit "Full" motion preference
 * overrides the OS reduced-motion setting; "Reduced" always blocks.
 */
function splashMotionAllowed(next: WorkspacePreferences): boolean {
  if (next.motion === "reduced") return false
  if (next.motion === "full") return true
  return !prefersReducedMotion()
}

export function setWorkspacePreference<K extends keyof WorkspacePreferences>(
  key: K,
  value: WorkspacePreferences[K],
  origin?: SplashPoint,
): void {
  const previous = getWorkspacePreferences()
  if (Object.is(previous[key], value)) return
  const next = { ...previous, [key]: value }
  current = next
  persist(current)
  const applyNow = () => {
    if (!current) return
    applyWorkspacePreferences(current)
    notify()
    dispatchPreferenceChanged(key, value)
  }
  const effectiveChange =
    key === "theme"
      ? isDarkTheme(next.theme) !== isDarkTheme(previous.theme)
      : key === "accent"
        ? next.accent !== previous.accent
        : false
  if (origin && effectiveChange && splashMotionAllowed(next)) {
    const colors = probeSplashColors(next)
    runSplashTransition({
      origin,
      personalityKey: key === "accent" ? next.accent : "theme",
      fallbackColor: () => (key === "accent" ? colors.primary : colors.background),
      ringColor: () => colors.primary,
      ignoreOsReducedMotion: next.motion === "full",
      apply: applyNow,
    })
  } else {
    applyNow()
  }
}

export function setWorkspacePreferences(
  patch: Partial<WorkspacePreferences>,
  origin?: SplashPoint,
): void {
  const previous = getWorkspacePreferences()
  const next = sanitize({ ...previous, ...patch }, previous)
  if (next === previous) return
  current = next
  persist(current)
  const applyNow = () => {
    if (!current) return
    applyWorkspacePreferences(current)
    notify()
    for (const key of Object.keys(patch) as Array<keyof WorkspacePreferences>) {
      if (!Object.is(previous[key], next[key])) {
        dispatchPreferenceChanged(key, next[key])
      }
    }
  }
  const themeChanged = isDarkTheme(next.theme) !== isDarkTheme(previous.theme)
  const accentChanged = next.accent !== previous.accent
  if (origin && (themeChanged || accentChanged) && splashMotionAllowed(next)) {
    const colors = probeSplashColors(next)
    runSplashTransition({
      origin,
      personalityKey: accentChanged ? next.accent : "theme",
      fallbackColor: () => (accentChanged ? colors.primary : colors.background),
      ringColor: () => colors.primary,
      ignoreOsReducedMotion: next.motion === "full",
      apply: applyNow,
    })
  } else {
    applyNow()
  }
}

export function resetWorkspacePreferences(): void {
  const previous = getWorkspacePreferences()
  current = { ...DEFAULT_WORKSPACE_PREFERENCES, patientHiddenCols: [] }
  persist(current)
  applyWorkspacePreferences(current)
  if (previous !== current) notify()
  for (const key of Object.keys(current) as Array<keyof WorkspacePreferences>) {
    if (!Object.is(previous[key], current[key])) {
      dispatchPreferenceChanged(key, current[key])
    }
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function getSnapshot(): WorkspacePreferences {
  return getWorkspacePreferences()
}

const SERVER_SNAPSHOT: WorkspacePreferences = {
  ...DEFAULT_WORKSPACE_PREFERENCES,
  patientHiddenCols: [],
}

export function useWorkspacePreferences(): WorkspacePreferences {
  return React.useSyncExternalStore(subscribe, getSnapshot, () => SERVER_SNAPSHOT)
}
