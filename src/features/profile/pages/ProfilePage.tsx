import * as React from "react"
import { motion } from "motion/react"
import { springs } from "@/shared/lib/motion"
import {
  Building2,
  Camera,
  Check,
  Download,
  Globe,
  KeyRound,
  Keyboard,
  Mail,
  MonitorSmartphone,
  Palette,
  Pencil,
  RotateCcw,
  ChevronDown,
  Dices,
  ScanFace,
  ShieldCheck,
  SlidersHorizontal,
  TriangleAlert,
  UserRound,
  Vibrate,
  Volume2,
} from "lucide-react"
import { useSearchParams } from "react-router"
import { notifyError, notifySuccess } from "@/shared/lib/toast"
import { useShellHeader } from "@/shared/ui/shell"
import { Alert, AlertDescription } from "@/shared/ui/primitives/alert"
import { Avatar, AvatarFallback, AvatarImage } from "@/shared/ui/primitives/avatar"
import { Badge } from "@/shared/ui/primitives/badge"
import { Button } from "@/shared/ui/primitives/button"
import { ConfirmDialog } from "@/shared/ui/composites"
import { Field, FieldError, FieldLabel } from "@/shared/ui/primitives/field"
import { Input } from "@/shared/ui/primitives/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/ui/primitives/select"
import { Skeleton } from "@/shared/ui/primitives/skeleton"
import { Spinner } from "@/shared/ui/primitives/spinner"
import { hapticsSupported, isHapticsEnabled, setHapticsEnabled } from "@/shared/lib/haptics"
import {
  isOnboardingMusicEnabled,
  isOnboardingSoundEnabled,
  setOnboardingMusicEnabled,
  setOnboardingSoundEnabled,
  subscribeOnboardingMusic,
  subscribeOnboardingSound,
} from "@/shared/lib/ui-sounds"
import {
  PATIENT_DIRECTORY_COLUMNS,
  isDarkTheme,
  resetWorkspacePreferences,
  setWorkspacePreference,
  setWorkspacePreferences,
  useWorkspacePreferences,
  type AccentId,
  type CalendarDefaultView,
  type Density,
  type LandingPage,
  type MotionPref,
  type SidebarMode,
  type TextSize,
  type ThemeMode,
} from "@/shared/lib/preferences"
import { splashOriginFromEvent } from "@/shared/lib/theme-splash"
import {
  canNativePrompt,
  currentPlatform,
  isInstalled,
  onInstallAvailabilityChange,
  promptInstall,
} from "@/shared/pwa/install"
import { isPasskeySupported, listPasskeys, signOutEverywhere, signOutOtherDevices } from "@/features/auth"
import { isValidPhoneNumber, type CountryCode } from "libphonenumber-js/min"
import { InternationalPhoneInput } from "@/features/patients"
import { getCountryForPhone } from "@/shared/lib/phone"
import { ProfilePhotoDialog } from "../components/ProfilePhotoDialog"
import { DicebearAvatar } from "@/shared/ui/primitives/dicebear-avatar"
import {
  DICEBEAR_SEEDS,
  dicebearSeedFromRef,
  poolSeedForId,
} from "@/shared/ui/dicebear-assets/index"
import { PasskeysManager } from "../components/PasskeysManager"
import { LivePreview } from "../components/LivePreview"
import { AdministrationTab } from "../components/AdministrationTab"
import {
  ChangeEmailDialog,
  ChangePasswordDialog,
  KeyboardShortcutsDialog,
} from "../components/SecurityDialogs"
import {
  SegmentedControl,
  SettingsDisclosure,
  SettingsGroup,
  SettingsRow,
  SettingsSwitch,
} from "../components/SettingsRow"
import { loadUserProfile, removeUserAvatar, setDicebearAvatar, updateUserProfile, uploadUserAvatar, type UserProfileRecord } from "../api/profile.ts"
import { profileKeys, profilePolicy } from "../api/query-keys.ts"
import { useAuth } from "@/features/auth"
import { reportTelemetryEvent } from "@/shared/lib/telemetry-emit"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { ANONYMOUS_IDENTITY } from "@/shared/lib/query-identity"
import { trackCriticalOperation } from "@/shared/lib/critical-operations"
import { safeErrorMessage } from "@/shared/lib/errors"
import { formatKolkataDateTime as formatKolkataDate } from "@/shared/lib/date"
import { formatRoleLabel as roleLabel } from "@/shared/lib/clinic-role"
import { isSupabaseConfigured } from "@/shared/config/env"
import { cn } from "@/shared/lib/utils"

type SectionId = "account" | "security" | "preferences" | "administration"

const SECTIONS: { id: SectionId; label: string; icon: React.ElementType }[] = [
  { id: "account", label: "Account", icon: UserRound },
  { id: "security", label: "Security & Devices", icon: ShieldCheck },
  { id: "preferences", label: "Preferences", icon: Palette },
  { id: "administration", label: "Clinic Administration", icon: Building2 },
]

/** Legacy seven-tab deep links map onto the consolidated sections. */
const LEGACY_TAB_MAP: Record<string, SectionId> = {
  overview: "account",
  personal: "account",
  security: "security",
  devices: "security",
  appearance: "preferences",
  workspace: "preferences",
  administration: "administration",
  account: "account",
  preferences: "preferences",
}

let lastProfileSection: SectionId = "account"

const ACCENTS: { id: AccentId; label: string; swatch: string }[] = [
  { id: "blue", label: "DentalLife Blue", swatch: "#2563eb" },
  { id: "ocean", label: "Ocean", swatch: "#0369a1" },
  { id: "indigo", label: "Indigo", swatch: "#4f46e5" },
  { id: "teal", label: "Teal", swatch: "#0f766e" },
  { id: "emerald", label: "Emerald", swatch: "#047857" },
  { id: "violet", label: "Violet", swatch: "#7c3aed" },
  { id: "rose", label: "Rose", swatch: "#be185d" },
  { id: "slate", label: "Graphite", swatch: "#475569" },
]

const PATIENT_SORT_OPTIONS: { value: string; label: string }[] = [
  { value: "updated_at:desc", label: "Recently updated" },
  { value: "full_name:asc", label: "Name (A–Z)" },
  { value: "full_name:desc", label: "Name (Z–A)" },
  { value: "op_number:asc", label: "OP number" },
  { value: "created_at:desc", label: "Recently registered" },
]

const TITLE_OPTIONS: { value: string; label: string }[] = [
  { value: "Dr.", label: "Dr." },
  { value: "Mr.", label: "Mr." },
  { value: "Ms.", label: "Ms." },
  { value: "Mrs.", label: "Mrs." },
  { value: "Miss", label: "Miss" },
  { value: "Prof.", label: "Prof." },
  { value: "Mx.", label: "Mx." },
]
const CUSTOM_TITLE_VALUE = "__custom__"
const KNOWN_TITLE_CANONICAL: Record<string, string> = {
  dr: "Dr.",
  doctor: "Dr.",
  mr: "Mr.",
  mrs: "Mrs.",
  ms: "Ms.",
  miss: "Miss",
  prof: "Prof.",
  professor: "Prof.",
  mx: "Mx.",
}

/** Split a stored full name into a recognised title prefix and the name. */
function splitTitlePrefix(fullName: string): { title: string; name: string } {
  const trimmed = fullName.trim()
  const match = trimmed.match(/^([A-Za-z]+\.?)[\s]+(.+)$/)
  if (match) {
    const canonical = KNOWN_TITLE_CANONICAL[match[1].replace(/\.$/, "").toLowerCase()]
    if (canonical) return { title: canonical, name: match[2].trim() }
  }
  return { title: "", name: trimmed }
}

/** Compose the stored full name, stripping any duplicated leading title. */
function composeDisplayName(titleValue: string, customTitle: string, namePart: string): string {
  const title = titleValue === CUSTOM_TITLE_VALUE ? customTitle.trim() : titleValue
  const rest = splitTitlePrefix(namePart.trim()).name
  return title ? `${title} ${rest}`.trim() : rest
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("")
}

function ProfileSettingsGroupSkeleton({ rows }: { rows: number }) {
  const { density } = useWorkspacePreferences()
  // Same density-driven row padding as SettingsRow so the skeleton does
  // not resize rows when real content lands for compact/spacious users.
  const padY =
    density === "compact"
      ? "py-2"
      : density === "balanced"
        ? "py-2.5"
        : density === "spacious"
          ? "py-5"
          : "py-3.5"
  return (
    <section className="rounded-xl border border-border bg-surface">
      <div className="space-y-2 px-5 pt-4 pb-1">
        <Skeleton className="h-5 w-44" />
        <Skeleton className="h-4 w-72 max-w-full" />
      </div>
      <div className="divide-y divide-border-subtle px-5 pb-2">
        {Array.from({ length: rows }).map((_, row) => (
          /* Mirrors SettingsRow: stacked with the trailing control below
              on mobile, a single centered row from sm. */
          <div key={row} className={cn("flex flex-col gap-2.5 sm:flex-row sm:items-center sm:gap-3.5", padY)}>
            <div className="flex min-w-0 flex-1 items-center gap-3.5">
              <Skeleton className="size-9 shrink-0 rounded-lg" />
              <div className="min-w-0 flex-1 space-y-2">
                <Skeleton className="h-4 w-40" />
                <Skeleton className="h-3.5 w-64 max-w-full" />
              </div>
            </div>
            <Skeleton className="h-8 w-20 shrink-0 max-sm:ml-auto" />
          </div>
        ))}
      </div>
    </section>
  )
}

/** Structural skeleton mirroring the identity header, section nav and settings groups. */
function ProfilePageSkeleton({ navCount }: { navCount: number }) {
  return (
    <div aria-busy="true" className="density-scope px-4 pt-5 pb-10 sm:px-6 lg:px-8">
      <span className="sr-only">Loading profile…</span>
      <div aria-hidden="true">
        <div className="rounded-xl border border-border bg-gradient-to-br from-primary-soft via-surface to-surface px-4 py-4 shadow-elev-1 sm:px-5">
          <div className="flex items-center gap-3 sm:gap-4">
            <Skeleton className="size-14 shrink-0 rounded-full" />
            <div className="min-w-0 flex-1 space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <Skeleton className="h-6 w-48 max-w-full" />
                <Skeleton className="h-5 w-16 rounded-full" />
                <Skeleton className="h-5 w-20 rounded-full" />
              </div>
              <Skeleton className="h-4 w-32" />
            </div>
            <Skeleton className="hidden h-9 w-24 shrink-0 sm:block" />
          </div>
          <div className="mt-2 sm:mt-1 sm:pl-[68px]">
            <Skeleton className="h-4 w-56 max-w-full" />
          </div>
        </div>

        <div className="mt-5 flex w-full items-start gap-6 lg:mt-6 lg:gap-8">
          <aside className="sticky top-20 hidden w-[208px] shrink-0 md:block">
            <div className="flex flex-col gap-1">
              {Array.from({ length: navCount }).map((_, index) => (
                <Skeleton key={index} className="h-[42px] w-full rounded-lg" />
              ))}
            </div>
          </aside>

          <div className="min-w-0 flex-1">
            <div className="mb-4 flex gap-1 overflow-x-auto py-2 md:hidden">
              {Array.from({ length: navCount }).map((_, index) => (
                <Skeleton key={index} className="h-11 w-24 shrink-0 rounded-full" />
              ))}
            </div>
            <div className="flex flex-col gap-5">
              <ProfileSettingsGroupSkeleton rows={3} />
              <ProfileSettingsGroupSkeleton rows={4} />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

function ThemePreviewMock({ mode }: { mode: ThemeMode }) {
  const darkHalf = (key: string) => (
    <div key={key} className="flex h-full flex-1">
      <div className="w-[30%] space-y-1.5 bg-surface-high p-1.5">
        <div className="h-2 w-3/4 rounded-full bg-primary/70" />
        <div className="h-1.5 w-full rounded-full bg-text-muted" />
        <div className="h-1.5 w-5/6 rounded-full bg-text-muted/70" />
      </div>
      <div className="flex-1 space-y-1.5 bg-surface-low p-1.5">
        <div className="h-2 w-2/3 rounded-full bg-text-muted" />
        <div className="h-1.5 w-full rounded-full bg-text-muted/70" />
        <div className="h-1.5 w-4/5 rounded-full bg-primary" />
        <div className="h-1.5 w-full rounded-full bg-text-muted/70" />
      </div>
    </div>
  )
  const lightHalf = (key: string) => (
    <div key={key} className="flex h-full flex-1">
      <div className="w-[30%] space-y-1.5 bg-surface-low p-1.5">
        <div className="h-2 w-3/4 rounded-full bg-primary" />
        <div className="h-1.5 w-full rounded-full bg-border-standard" />
        <div className="h-1.5 w-5/6 rounded-full bg-surface-high" />
      </div>
      <div className="flex-1 space-y-1.5 bg-white p-1.5">
        <div className="h-2 w-2/3 rounded-full bg-border-standard" />
        <div className="h-1.5 w-full rounded-full bg-surface-high" />
        <div className="h-1.5 w-4/5 rounded-full bg-primary" />
        <div className="h-1.5 w-full rounded-full bg-surface-high" />
      </div>
    </div>
  )
  return (
    <div className="flex h-20 overflow-hidden rounded-lg border border-border" aria-hidden="true">
      {mode === "light" ? lightHalf("light") : mode === "dark" ? darkHalf("dark") : (<>{lightHalf("l")}{darkHalf("d")}</>)}
    </div>
  )
}

export function ProfilePage() {
  const { state: authState, can, refreshAccess } = useAuth()
  const prefs = useWorkspacePreferences()
  const identity = React.useMemo(
    () =>
      authState.status === "ready"
        ? { userId: authState.userId, role: authState.access.role }
        : ANONYMOUS_IDENTITY,
    [authState],
  )
  const queryClient = useQueryClient()
  const profileQuery = useQuery({
    queryKey: profileKeys.me(identity),
    queryFn: () => {
      if (!isSupabaseConfigured) throw new Error("Supabase is not configured.")
      return loadUserProfile()
    },
    enabled: authState.status === "ready",
    ...profilePolicy,
  })
  const profile = profileQuery.data?.profile ?? null
  const avatarSignedUrl = profileQuery.data?.avatarSignedUrl ?? null
  const identityProviders = profileQuery.data?.identityProviders ?? []
  const loading = profileQuery.isPending
  const pageError = !isSupabaseConfigured
    ? "Supabase is not configured."
    : profileQuery.isError && !profileQuery.data
      ? safeErrorMessage(profileQuery.error)
      : null
  const seededProfileId = React.useRef<string | null>(null)

  const [searchParams, setSearchParams] = useSearchParams()
  const canAdmin = can("settings.manage")
  const paramSection = ((): SectionId | null => {
    const raw = searchParams.get("tab")
    if (!raw) return null
    return LEGACY_TAB_MAP[raw] ?? null
  })()
  const [section, setSectionState] = React.useState<SectionId>(() =>
    paramSection && (paramSection !== "administration" || canAdmin) ? paramSection : lastProfileSection,
  )
  const selectSection = React.useCallback(
    (id: SectionId) => {
      lastProfileSection = id
      setSectionState(id)
      setSearchParams(id === "account" ? {} : { tab: id })
    },
    [setSearchParams],
  )
  // URL param is external state; sync the selected section from it.
  React.useEffect(() => {
    if (!paramSection || paramSection === section) return
    if (paramSection === "administration" && !canAdmin) {
      selectSection("account")
      return
    }
    lastProfileSection = paramSection
    setSectionState(paramSection)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paramSection, canAdmin])

  const visibleSections = SECTIONS.filter((s) => s.id !== "administration" || canAdmin)
  const navRefs = React.useRef(new Map<SectionId, HTMLButtonElement>())
  // Mobile tab bar: compact sticky tabs beneath the identity header.
  // Selection stays route-backed via selectSection (?tab= deep links and
  // browser history), form state persists across sections so unsaved
  // edits are never lost when switching tabs.
  const mobileTabRefs = React.useRef(new Map<SectionId, HTMLButtonElement>())
  const MOBILE_TAB_LABELS: Record<SectionId, string> = {
    account: "Account",
    security: "Security",
    preferences: "Appearance",
    administration: "Clinic",
  }
  React.useEffect(() => {
    mobileTabRefs.current
      .get(section)
      ?.scrollIntoView({
        behavior: prefs.motion === "reduced" ? "auto" : "smooth",
        inline: "center",
        block: "nearest",
      })
  }, [section, prefs.motion])
  const resetMainScroll = () => {
    document.getElementById("main-content")?.scrollTo({ top: 0, behavior: "auto" })
  }
  const selectMobileTab = (id: SectionId) => {
    selectSection(id)
    resetMainScroll()
  }
  const onMobileTabKeyDown = (event: React.KeyboardEvent) => {
    if (
      event.key !== "ArrowRight" &&
      event.key !== "ArrowLeft" &&
      event.key !== "Home" &&
      event.key !== "End"
    )
      return
    const order = visibleSections.map((s) => s.id)
    const index = order.indexOf(section)
    let nextIndex = index
    if (event.key === "ArrowRight") nextIndex = (index + 1) % order.length
    if (event.key === "ArrowLeft") nextIndex = (index - 1 + order.length) % order.length
    if (event.key === "Home") nextIndex = 0
    if (event.key === "End") nextIndex = order.length - 1
    event.preventDefault()
    const next = order[nextIndex]
    selectMobileTab(next)
    mobileTabRefs.current.get(next)?.focus()
  }
  const onNavKeyDown = (event: React.KeyboardEvent) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp" && event.key !== "Home" && event.key !== "End") return
    const order = visibleSections.map((s) => s.id)
    const index = order.indexOf(section)
    let nextIndex = index
    if (event.key === "ArrowDown") nextIndex = (index + 1) % order.length
    if (event.key === "ArrowUp") nextIndex = (index - 1 + order.length) % order.length
    if (event.key === "Home") nextIndex = 0
    if (event.key === "End") nextIndex = order.length - 1
    event.preventDefault()
    const next = order[nextIndex]
    selectSection(next)
    navRefs.current.get(next)?.focus()
  }

  const [fullName, setFullName] = React.useState("")
  const [titleValue, setTitleValue] = React.useState("")
  const [customTitle, setCustomTitle] = React.useState("")
  const [phone, setPhone] = React.useState("")
  const [phoneCountry, setPhoneCountry] = React.useState<CountryCode>("IN")
  const [designation, setDesignation] = React.useState("")
  const [savingProfile, setSavingProfile] = React.useState(false)
  const [justSaved, setJustSaved] = React.useState(false)
  const [uploadingAvatar, setUploadingAvatar] = React.useState(false)
  const [photoOpen, setPhotoOpen] = React.useState(false)
  const [passwordOpen, setPasswordOpen] = React.useState(false)
  const [emailOpen, setEmailOpen] = React.useState(false)
  const [shortcutsOpen, setShortcutsOpen] = React.useState(false)
  React.useEffect(() => {
    if (shortcutsOpen) {
      reportTelemetryEvent("help_surface_opened", { surface: "shortcuts" })
    }
  }, [shortcutsOpen])
  const [resetOpen, setResetOpen] = React.useState(false)
  const [hapticsOn, setHapticsOn] = React.useState(isHapticsEnabled)
  const [onboardingSoundsOn, setOnboardingSoundsOn] = React.useState(isOnboardingSoundEnabled)
  const [onboardingMusicOn, setOnboardingMusicOn] = React.useState(isOnboardingMusicEnabled)
  React.useEffect(
    () =>
      subscribeOnboardingSound((enabled) => {
        setOnboardingSoundsOn(enabled)
      }),
    [],
  )
  React.useEffect(
    () =>
      subscribeOnboardingMusic((enabled) => {
        setOnboardingMusicOn(enabled)
      }),
    [],
  )
  const [pickerSeeds, setPickerSeeds] = React.useState<string[]>([])
  const [pickerSelected, setPickerSelected] = React.useState<string | null>(null)
  const [savingDicebear, setSavingDicebear] = React.useState(false)
  const [avatarOpen, setAvatarOpen] = React.useState(false)
  const [randomising, setRandomising] = React.useState(false)
  const [cycleSeed, setCycleSeed] = React.useState<string | null>(null)
  const randomiseTimersRef = React.useRef<number[]>([])
  React.useEffect(
    () => () => randomiseTimersRef.current.forEach((id) => window.clearTimeout(id)),
    [],
  )

  const sampleAvatarSeeds = React.useCallback((count: number, includeFirst?: string | null) => {
    const pool = [...DICEBEAR_SEEDS]
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[pool[i], pool[j]] = [pool[j], pool[i]]
    }
    if (includeFirst) {
      return [includeFirst, ...pool.filter((s) => s !== includeFirst)].slice(0, count)
    }
    return pool.slice(0, count)
  }, [])

  // Seed the avatar picker once when the profile first loads (external data arrival).
  React.useEffect(() => {
    if (!profile || pickerSeeds.length > 0) return
    const current = dicebearSeedFromRef(profile.avatar_url)
    setPickerSeeds(sampleAvatarSeeds(12, current))
    setPickerSelected(current)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id])
  const [passkeyCount, setPasskeyCount] = React.useState<number | null>(null)
  const nameInputRef = React.useRef<HTMLInputElement>(null)

  const headerConfig = React.useMemo(() => ({ title: "My Profile" }), [])
  useShellHeader(headerConfig)

  const applyProfileToForm = React.useCallback((row: UserProfileRecord) => {
    const split = splitTitlePrefix(row.full_name)
    setTitleValue(split.title)
    setCustomTitle("")
    setFullName(split.name)
    setPhone(row.phone ?? "")
    setPhoneCountry(getCountryForPhone(row.phone ?? "", "IN"))
    setDesignation(row.designation ?? "")
    // Setters are stable; listing them keeps the memo contract exact.
  }, [setTitleValue, setCustomTitle, setFullName, setPhone, setPhoneCountry, setDesignation])

  React.useEffect(() => {
    const row = profileQuery.data?.profile
    if (!row || seededProfileId.current === row.id) return
    seededProfileId.current = row.id
    applyProfileToForm(row)
  }, [profileQuery.data, applyProfileToForm])

  React.useEffect(() => {
    if (!isPasskeySupported() || !isSupabaseConfigured) return
    let cancelled = false
    void listPasskeys()
      .then((items) => {
        if (!cancelled) setPasskeyCount(items.length)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [])

  const loadProfile = React.useCallback(async () => {
    const result = await profileQuery.refetch()
    const row = result.data?.profile
    if (!row) return
    seededProfileId.current = row.id
    applyProfileToForm(row)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [applyProfileToForm])

  // One shared sync after every successful profile mutation: refetch the
  // cached profile (sidebar avatar) and refresh auth access (sidebar name,
  // designation and the Today greeting) so changes appear everywhere now.
  const syncProfileEverywhere = React.useCallback(async () => {
    await loadProfile().catch(() => undefined)
    await refreshAccess().catch(() => undefined)
  }, [loadProfile, refreshAccess])

  const composedName = composeDisplayName(titleValue, customTitle, fullName)
  const phoneError =
    phone !== "" && !isValidPhoneNumber(phone) ? "Enter a valid phone number." : null
  const dirty =
    profile !== null &&
    (composedName !== profile.full_name || phone !== (profile.phone ?? "") || designation !== (profile.designation ?? ""))
  const nameError = !dirty
    ? null
    : titleValue === CUSTOM_TITLE_VALUE && customTitle.trim().length === 0
      ? "Enter your title."
      : customTitle.trim().length > 20
        ? "Keep the title within 20 characters."
        : fullName.trim().length < 2
          ? "Enter at least 2 characters."
          : composedName.length > 120
            ? "Keep the full name within 120 characters."
            : null

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!isSupabaseConfigured || !profile || savingProfile || nameError) return
    if (!dirty) return
    const trimmedName = composedName
    setSavingProfile(true)
    type ProfileCache = { profile: UserProfileRecord; avatarSignedUrl: string | null; identityProviders: string[] }
    const previous = queryClient.getQueryData<ProfileCache>(profileKeys.me(identity))
    queryClient.setQueryData<ProfileCache>(profileKeys.me(identity), (old) =>
      old
        ? {
            ...old,
            profile: {
              ...old.profile,
              full_name: trimmedName,
              phone: phone || null,
              designation: designation || null,
            },
          }
        : old,
    )
    try {
      await trackCriticalOperation("profile-save", () =>
        updateUserProfile(profile.id, { fullName: trimmedName, phone, designation }),
      )
      setJustSaved(true)
      window.setTimeout(() => setJustSaved(false), 2200)
      await syncProfileEverywhere()
    } catch {
      if (previous) queryClient.setQueryData(profileKeys.me(identity), previous)
      notifyError("Could not update profile. Please try again.")
    } finally {
      setSavingProfile(false)
    }
  }

  const handleAvatarUpload = async (file: File) => {
    if (!isSupabaseConfigured || !profile) throw new Error("Profile unavailable.")
    setUploadingAvatar(true)
    try {
      const res = await trackCriticalOperation("profile-save", () =>
        uploadUserAvatar(profile.id, profile.avatar_url, file),
      )
      if (!res.ok) throw new Error(res.message)
      notifySuccess("Profile photo updated.")
      setPickerSelected(null)
      await syncProfileEverywhere()
    } finally {
      setUploadingAvatar(false)
    }
  }

  const handleAvatarRemove = async () => {
    const avatarPath = profile?.avatar_url
    if (!isSupabaseConfigured || !profile || !avatarPath) return
    setUploadingAvatar(true)
    try {
      await trackCriticalOperation("profile-save", () =>
        removeUserAvatar(profile.id, avatarPath),
      )
      notifySuccess("Profile photo removed.")
      setPickerSelected(null)
      await syncProfileEverywhere()
    } finally {
      setUploadingAvatar(false)
    }
  }

  const handleRandomiseAvatar = () => {
    if (randomising || savingDicebear) return
    let finalSeed = pickerSelected ?? ""
    while (finalSeed === (pickerSelected ?? "") || finalSeed === "") {
      finalSeed = DICEBEAR_SEEDS[Math.floor(Math.random() * DICEBEAR_SEEDS.length)]
      if (DICEBEAR_SEEDS.length <= 1) break
    }
    const settle = () => {
      setCycleSeed(null)
      setPickerSelected(finalSeed)
      setPickerSeeds(sampleAvatarSeeds(12, finalSeed))
      setRandomising(false)
    }
    const reducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    if (reducedMotion) {
      settle()
      return
    }
    // Slot-machine cycle through the preview, then settle on the pick
    // with a freshly staggered collection (all local assets, ~0.6s).
    setRandomising(true)
    for (let i = 0; i < 8; i++) {
      const id = window.setTimeout(() => {
        setCycleSeed(
          DICEBEAR_SEEDS[Math.floor(Math.random() * DICEBEAR_SEEDS.length)],
        )
      }, i * 75)
      randomiseTimersRef.current.push(id)
    }
    const doneId = window.setTimeout(settle, 8 * 75 + 40)
    randomiseTimersRef.current.push(doneId)
  }

  const handleSaveDicebear = async () => {
    if (!profile || !pickerSelected || savingDicebear) return
    setSavingDicebear(true)
    try {
      await trackCriticalOperation("profile-save", () => setDicebearAvatar(profile.id, pickerSelected))
      notifySuccess("Avatar updated.")
      await syncProfileEverywhere()
    } catch {
      notifyError("Could not save this avatar. Please try again.")
    } finally {
      setSavingDicebear(false)
    }
  }

  const handleResetPreferences = () => {
    resetWorkspacePreferences()
    setHapticsEnabled(true)
    setHapticsOn(true)
    notifySuccess("Preferences restored to defaults.")
  }

  const handleResetAppearance = () => {
    setWorkspacePreferences({
      theme: "system",
      accent: "blue",
      textSize: "standard",
      density: "balanced",
      motion: "system",
    })
    notifySuccess("Appearance restored to defaults.")
  }

  const focusNameField = () => {
    selectSection("account")
    window.setTimeout(() => {
      nameInputRef.current?.scrollIntoView({ behavior: "smooth", block: "center" })
      nameInputRef.current?.focus()
    }, 80)
  }

  if (loading && !profile) {
    return <ProfilePageSkeleton navCount={visibleSections.length} />
  }

  if (pageError || !profile) {
    return (
      <div className="px-4 py-6 sm:px-6">
        <Alert variant="destructive">
          <AlertDescription>{pageError ?? "Profile unavailable."}</AlertDescription>
        </Alert>
      </div>
    )
  }

  const currentDicebearSeed = dicebearSeedFromRef(profile.avatar_url)
  const resolvedAvatarSeed = currentDicebearSeed ?? poolSeedForId(profile.id)
  const renderResolvedAvatar = (sizeClass: string) =>
    avatarSignedUrl ? (
      <Avatar className={cn(sizeClass, "ring-1 ring-border")}>
        <AvatarImage src={avatarSignedUrl} alt="" />
        <AvatarFallback className="bg-primary-soft text-xs font-semibold text-primary-hover">
          {initials(profile.full_name)}
        </AvatarFallback>
      </Avatar>
    ) : (
      <DicebearAvatar seed={resolvedAvatarSeed} name={profile.full_name} className={cn(sizeClass, "ring-1 ring-border")} />
    )

  const activeRole = profile.status === "active"
  const googleLinked = identityProviders.includes("google")
  const passkeySupported = isPasskeySupported()
  const autoCalendarLabel =
    typeof window !== "undefined" && window.matchMedia("(max-width: 639px)").matches ? "Day" : "Week"

  const scrollToId = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" })
  }

  return (
    <div className="density-scope px-4 pt-5 pb-10 sm:px-6 lg:px-8">
                    {/* Identity header (persists across every section, full width) */}
              <div className="rounded-xl border border-border bg-gradient-to-br from-primary-soft via-surface to-surface px-4 py-4 shadow-elev-1 sm:px-5">
        <div className="flex items-center gap-3 sm:gap-4">
                <div className="relative shrink-0">
                  {renderResolvedAvatar("size-14")}
                  <button
                    type="button"
                    onClick={() => setPhotoOpen(true)}
                    aria-label="Change profile photo"
                    title="Change profile photo"
                    className="absolute -right-1 -bottom-1 flex size-7 items-center justify-center rounded-full bg-primary text-on-primary shadow-elev-2 transition-transform duration-[var(--motion-press)] ease-[var(--ease-out)] hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 active:scale-95 motion-reduce:hover:scale-100"
                  >
                    <Camera aria-hidden="true" className="size-3.5" />
                  </button>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="font-heading text-lg leading-6 font-semibold tracking-[-0.015em] sm:text-xl">
                      {profile.full_name}
                    </h1>
                    <Badge variant="secondary">{roleLabel(profile.role)}</Badge>
                    {activeRole ? (
                      <Badge variant="success">
                        <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
                        Active
                      </Badge>
                    ) : (
                      <Badge variant="secondary">Deactivated</Badge>
                    )}
                  </div>
                  {profile.designation && (
                    <p className="mt-0.5 text-sm font-medium">{profile.designation}</p>
                  )}
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-label="Edit profile"
                  className="shrink-0 px-2.5 sm:px-3"
                  onClick={focusNameField}
                >
                  <Pencil aria-hidden="true" />
                  <span className="hidden sm:inline">Edit profile</span>
                </Button>
        </div>
        <p className="mt-2 break-all text-sm text-text-muted sm:mt-1 sm:pl-[68px]">{profile.email}</p>
      </div>

      <div className="mt-5 flex w-full items-start gap-6 lg:mt-6 lg:gap-8">
        {/* Secondary settings navigation (desktop) */}
        <aside className="sticky top-20 hidden w-[208px] shrink-0 md:block">
          <nav
            aria-label="Profile sections"
            onKeyDown={onNavKeyDown}
            className="flex flex-col gap-1"
          >
            {visibleSections.map((item) => {
              const Icon = item.icon
              const active = section === item.id
              return (
                <button
                  key={item.id}
                  ref={(node) => {
                    if (node) navRefs.current.set(item.id, node)
                    else navRefs.current.delete(item.id)
                  }}
                  type="button"
                  aria-current={active ? "page" : undefined}
                  onClick={() => selectSection(item.id)}
                  className={cn(
                    "flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm outline-none transition-colors duration-[var(--motion-press)] focus-visible:ring-2 focus-visible:ring-ring",
                    active
                      ? "bg-primary-soft font-medium text-primary-hover"
                      : "text-text-muted hover:bg-hover-subtle hover:text-text",
                  )}
                >
                  <Icon aria-hidden="true" className="size-[18px] shrink-0" />
                  <span className="truncate">{item.label}</span>
                  {item.id === "account" && dirty && (
                    <>
                      <span aria-hidden="true" className="ml-auto size-1.5 shrink-0 rounded-full bg-warning" />
                      <span className="sr-only">(unsaved changes)</span>
                    </>
                  )}
                </button>
              )
            })}
          </nav>
        </aside>

        <div className="min-w-0 flex-1">
          {/* Mobile tab bar: sticky under the app header while scrolling
              the active section; horizontally scrollable on narrow widths */}
          <div className="sticky top-0 z-20 -mx-4 mb-4 border-b border-border bg-surface/95 px-4 backdrop-blur md:hidden">
            <div
              role="tablist"
              aria-label="Profile sections"
              onKeyDown={onMobileTabKeyDown}
              className="flex gap-1 overflow-x-auto py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {visibleSections.map((item) => {
                const Icon = item.icon
                const active = section === item.id
                return (
                  <button
                    key={item.id}
                    ref={(node) => {
                      if (node) mobileTabRefs.current.set(item.id, node)
                      else mobileTabRefs.current.delete(item.id)
                    }}
                    type="button"
                    role="tab"
                    id={`profile-tab-${item.id}`}
                    aria-selected={active}
                    aria-controls={`profile-panel-${item.id}`}
                    onClick={() => selectMobileTab(item.id)}
                    className={cn(
                      "relative flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-sm outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring",
                      active
                        ? "font-semibold text-primary-hover"
                        : "font-medium text-text-muted hover:text-text",
                    )}
                  >
                    {active && (
                      <motion.span
                        layoutId="profile-mobile-tab-pill"
                        transition={springs.responsive}
                        aria-hidden="true"
                        className="absolute inset-0 rounded-full bg-primary-soft"
                      />
                    )}
                    <Icon aria-hidden="true" className="relative size-4 shrink-0" />
                    <span className="relative">{MOBILE_TAB_LABELS[item.id]}</span>
                    {item.id === "account" && dirty && (
                      <>
                        <span
                          aria-hidden="true"
                          className="relative ml-0.5 size-1.5 shrink-0 rounded-full bg-warning"
                        />
                        <span className="sr-only">(unsaved changes)</span>
                      </>
                    )}
                  </button>
                )
              })}
            </div>
          </div>

          <motion.div
            key={section}
            role="tabpanel"
            id={`profile-panel-${section}`}
            aria-labelledby={`profile-tab-${section}`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="flex flex-col gap-5"
          >
            {section === "account" && (
              <>

                <form onSubmit={(e) => void handleSaveProfile(e)} className="flex flex-col gap-5">
                  <SettingsGroup
                    title="Personal information"
                    description="Your name and contact details, shown across DentalLife."
                    footer={
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        {dirty && !savingProfile && (
                          <span className="mr-auto flex items-center gap-1.5 text-xs text-text-muted">
                            <span aria-hidden="true" className="size-1.5 rounded-full bg-warning" />
                            Unsaved changes
                          </span>
                        )}
                        {dirty && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="text-text-muted"
                            disabled={savingProfile}
                            onClick={() => {
                              if (!profile) return
                              applyProfileToForm(profile)
                            }}
                          >
                            Cancel
                          </Button>
                        )}
                        <Button type="submit" size="sm" disabled={!dirty || savingProfile || Boolean(nameError) || Boolean(phoneError)}>
                          {savingProfile ? (
                            <>
                              <Spinner aria-hidden="true" /> Saving…
                            </>
                          ) : justSaved ? (
                            <>
                              <Check aria-hidden="true" /> Saved
                            </>
                          ) : (
                            "Save changes"
                          )}
                        </Button>
                      </div>
                    }
                  >
                    <div className="grid gap-4 py-3 sm:grid-cols-2">
                      <Field data-invalid={nameError ? true : undefined}>
                        <FieldLabel htmlFor="prof-name">Full name</FieldLabel>
                        <div className="flex gap-2">
                          <Select
                            value={titleValue === "" ? "__none__" : titleValue}
                            disabled={savingProfile}
                            onValueChange={(value) =>
                              setTitleValue(value === "__none__" ? "" : value)
                            }
                          >
                            <SelectTrigger
                              aria-label="Title"
                              className="h-10 w-[118px] shrink-0 px-2.5 text-[13px]"
                            >
                              <SelectValue placeholder="Title" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="__none__">No title</SelectItem>
                              {TITLE_OPTIONS.map((option) => (
                                <SelectItem key={option.value} value={option.value}>
                                  {option.label}
                                </SelectItem>
                              ))}
                              <SelectItem value={CUSTOM_TITLE_VALUE}>Custom…</SelectItem>
                            </SelectContent>
                          </Select>
                          <Input
                            ref={nameInputRef}
                            id="prof-name"
                            value={fullName}
                            disabled={savingProfile}
                            onChange={(e) => setFullName(e.target.value)}
                            aria-invalid={nameError ? true : undefined}
                            aria-describedby={nameError ? "prof-name-error" : undefined}
                            autoComplete="name"
                            className="min-w-0 flex-1"
                          />
                        </div>
                        {titleValue === CUSTOM_TITLE_VALUE && (
                          <Input
                            value={customTitle}
                            disabled={savingProfile}
                            onChange={(e) => setCustomTitle(e.target.value)}
                            placeholder="e.g. Col., Rev., Capt."
                            aria-label="Custom title"
                            maxLength={24}
                            className="mt-2"
                          />
                        )}
                        {nameError && (
                          <p id="prof-name-error" role="alert" className="text-xs text-danger">
                            {nameError}
                          </p>
                        )}
                      </Field>
                      <Field>
                        <FieldLabel htmlFor="prof-designation">Professional designation</FieldLabel>
                        <Input
                          id="prof-designation"
                          value={designation}
                          onChange={(e) => setDesignation(e.target.value)}
                          placeholder={profile.role === "staff" ? "e.g. Dentist, Receptionist" : "e.g. Dentist"}
                          disabled={savingProfile}
                          maxLength={80}
                        />
                        <p className="text-xs text-text-muted">
                          Display-only — doesn’t change your access role.
                        </p>
                      </Field>
                      <Field data-invalid={phoneError ? true : undefined}>
                        <FieldLabel htmlFor="prof-phone">Phone</FieldLabel>
                        <InternationalPhoneInput
                          id="prof-phone"
                          name="prof-phone"
                          value={phone}
                          country={phoneCountry}
                          disabled={savingProfile}
                          onChange={setPhone}
                          onCountryChange={setPhoneCountry}
                          invalid={Boolean(phoneError)}
                          describedBy={phoneError ? "prof-phone-error" : undefined}
                        />
                        {phoneError && (
                          <FieldError id="prof-phone-error">{phoneError}</FieldError>
                        )}
                      </Field>
                    </div>
                    <div className="border-t border-border-subtle pt-4 pb-1">
                      <button
                        type="button"
                        aria-expanded={avatarOpen}
                        onClick={() => setAvatarOpen((open) => !open)}
                        className="flex w-full items-start justify-between gap-3 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                      >
                        <span className="min-w-0">
                          <span className="block text-sm font-medium">Profile picture</span>
                          <span className="mt-0.5 block max-w-md text-[13px] leading-relaxed text-text-muted">
                            {avatarOpen
                              ? "Pick a generated illustration, or keep your uploaded photo."
                              : "Photo or generated illustration — tap to customise."}
                          </span>
                        </span>
                        <span className="flex shrink-0 items-center gap-2">
                          {avatarSignedUrl && !cycleSeed && !(avatarOpen && pickerSelected) ? (
                            <Avatar
                              className={cn(
                                "shrink-0 ring-1 ring-border transition-[width,height] duration-200",
                                avatarOpen ? "size-16" : "size-10",
                              )}
                            >
                              <AvatarImage src={avatarSignedUrl} alt="" />
                              <AvatarFallback className="bg-primary-soft text-xs font-semibold text-primary-hover">
                                {initials(profile.full_name)}
                              </AvatarFallback>
                            </Avatar>
                          ) : (
                            <DicebearAvatar
                              key={cycleSeed ?? pickerSelected ?? resolvedAvatarSeed}
                              seed={
                                cycleSeed ??
                                (avatarOpen ? pickerSelected : null) ??
                                currentDicebearSeed ??
                                resolvedAvatarSeed
                              }
                              name={profile.full_name}
                              className={cn(
                                "ring-1 ring-border transition-[width,height] duration-200",
                                avatarOpen ? "size-16" : "size-10",
                              )}
                            />
                          )}
                          <ChevronDown
                            aria-hidden="true"
                            className={cn(
                              "size-4 shrink-0 text-text-muted transition-transform duration-200",
                              avatarOpen && "rotate-180",
                            )}
                          />
                        </span>
                      </button>
                      {avatarOpen && (
                        <div className="motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-top-1 motion-safe:duration-200">
                          <div className="mt-3 flex flex-wrap items-center gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={uploadingAvatar}
                              onClick={() => setPhotoOpen(true)}
                            >
                              <Camera aria-hidden="true" />
                              {avatarSignedUrl ? "Change photo" : "Add photo"}
                            </Button>
                            {profile.avatar_url && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="text-danger-text hover:text-danger-text"
                                disabled={uploadingAvatar}
                                onClick={() => void handleAvatarRemove()}
                              >
                                {avatarSignedUrl ? "Remove photo" : "Remove avatar"}
                              </Button>
                            )}
                            <span className="text-xs text-text-muted">
                              {avatarSignedUrl
                                ? "Your photo is showing. Save a generated avatar to replace it."
                                : "Or pick a generated illustration below."}
                            </span>
                          </div>
                          <div className="mt-3 grid max-w-[560px] grid-cols-6 gap-2.5" role="radiogroup" aria-label="Generated avatar options">
                            {pickerSeeds.map((seed, index) => {
                              const selected = pickerSelected === seed && !randomising
                              return (
                                <button
                                  key={seed}
                                  type="button"
                                  role="radio"
                                  aria-checked={selected}
                                  aria-label={`Generated avatar option ${index + 1}`}
                                  disabled={savingDicebear || randomising}
                                  onClick={() => setPickerSelected(seed)}
                                  style={{ animationDelay: `${index * 25}ms` }}
                                  className={cn(
                                    "relative flex aspect-square w-full items-center justify-center rounded-full outline-none transition-transform duration-[var(--motion-press)] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-90 motion-safe:duration-200 motion-safe:hover:scale-105 motion-reduce:hover:scale-100",
                                    selected && "ring-2 ring-primary ring-offset-2 ring-offset-surface",
                                  )}
                                >
                                  <DicebearAvatar seed={seed} name={profile.full_name} className="size-14 max-w-full" />
                                  {selected && (
                                    <span
                                      aria-hidden="true"
                                      className="absolute -top-0.5 -right-0.5 flex size-4 items-center justify-center rounded-full bg-primary text-on-primary shadow-elev-1 motion-safe:animate-in motion-safe:zoom-in-75 motion-safe:duration-150"
                                    >
                                      <Check className="size-2.5" />
                                    </span>
                                  )}
                                </button>
                              )
                            })}
                          </div>
                          <div className="mt-3 flex flex-wrap items-center gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={savingDicebear || randomising}
                              aria-busy={randomising || undefined}
                              onClick={handleRandomiseAvatar}
                            >
                              <span
                                aria-hidden="true"
                                className={cn("inline-flex", randomising && "motion-safe:animate-spin")}
                              >
                                <Dices className="size-4" />
                              </span>{" "}
                              {randomising ? "Randomising…" : "Randomise"}
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              className="ml-auto"
                              disabled={!pickerSelected || pickerSelected === currentDicebearSeed || savingDicebear || randomising}
                              onClick={() => void handleSaveDicebear()}
                            >
                              {savingDicebear ? "Saving…" : "Save avatar"}
                            </Button>
                          </div>
                          <p className="pt-2 text-xs text-text-muted">
                            Saved to your profile when you tap Save avatar.
                          </p>
                        </div>
                      )}
                    </div>
                  </SettingsGroup>
                </form>

                <SettingsGroup title="Account information" description="Set by clinic administrators; managed in Team & Access.">
                  <dl>
                    <SettingsRow title="Email address" description={profile.email}>
                      <Button type="button" variant="outline" size="sm" onClick={() => setEmailOpen(true)}>
                        Change email
                      </Button>
                    </SettingsRow>
                    <SettingsRow title="Access role" description="Determines what you can do in DentalLife.">
                      <span className="text-sm font-medium">{roleLabel(profile.role)}</span>
                    </SettingsRow>
                    <SettingsRow title="Account status">
                      <span className="text-sm font-medium">{activeRole ? "Active" : "Deactivated"}</span>
                    </SettingsRow>
                    <SettingsRow title="Member since">
                      <span className="text-sm tabular-nums">{formatKolkataDate(profile.created_at)}</span>
                    </SettingsRow>
                    <SettingsRow title="Last sign-in">
                      <span className="text-sm tabular-nums">
                        {profile.last_login_at ? formatKolkataDate(profile.last_login_at) : "Not recorded"}
                      </span>
                    </SettingsRow>
                  </dl>
                </SettingsGroup>
              </>
            )}

            {section === "security" && (
              <SecurityDevicesPanel
                profile={profile}
                googleLinked={googleLinked}
                passkeySupported={passkeySupported}
                passkeyCount={passkeyCount}
                onPasskeyCountChange={setPasskeyCount}
                onChangeEmail={() => setEmailOpen(true)}
                onChangePassword={() => setPasswordOpen(true)}
              />
            )}

            {section === "preferences" && (
              <>
                <div className="grid gap-5 lg:grid-cols-12">
                  <div
                    className="flex h-full flex-col gap-5 lg:col-span-7"
                    data-onboarding-target="settings.appearance"
                  >
                    <SettingsGroup title="Theme" description="Applies immediately and is remembered on this device.">
                      <div className="py-3">
                        <div role="radiogroup" aria-label="Theme" className="grid grid-cols-3 gap-3">
                          {(
                            [
                              ["light", "Light"],
                              ["system", "System"],
                              ["dark", "Dark"],
                            ] as [ThemeMode, string][]
                          ).map(([mode, label]) => {
                            const selected = prefs.theme === mode
                            return (
                              <button
                                key={mode}
                                type="button"
                                role="radio"
                                aria-checked={selected}
                                onClick={(event) =>
                                  setWorkspacePreference("theme", mode, splashOriginFromEvent(event))
                                }
                                className="group relative rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              >
                                <span
                                  className={cn(
                                    "block rounded-xl p-1 transition-shadow duration-[var(--motion-press)]",
                                    selected ? "ring-2 ring-primary ring-offset-2 ring-offset-surface" : "ring-1 ring-border group-hover:ring-border-strong",
                                  )}
                                >
                                  <ThemePreviewMock mode={mode} />
                                </span>
                                {selected && (
                                  <span
                                    aria-hidden="true"
                                    className="absolute top-2.5 right-2.5 flex size-5 items-center justify-center rounded-full bg-primary text-on-primary shadow-elev-1"
                                  >
                                    <Check className="size-3" />
                                  </span>
                                )}
                                <span className={cn("mt-2 block text-[13px] font-medium", selected ? "text-primary" : "text-text-muted")}>
                                  {label}
                                </span>
                                {mode === "system" && (
                                  <span className="block text-xs text-text-muted">{isDarkTheme("system") ? "Dark now" : "Light now"}</span>
                                )}
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    </SettingsGroup>

                    <SettingsGroup
                      title={`Accent colour — ${ACCENTS.find((a) => a.id === prefs.accent)?.label ?? "DentalLife Blue"}`}
                      description="Personalises controls, navigation and focus. Status colours stay the same."
                      className="flex flex-1 flex-col"
                      contentClassName="flex flex-1 flex-col"
                    >
                      <div className="grid flex-1 grid-cols-4 grid-rows-2 gap-2.5 py-3" role="radiogroup" aria-label="Accent colour">
                        {ACCENTS.map((accent) => {
                          const selected = prefs.accent === accent.id
                          return (
                            <button
                              key={accent.id}
                              type="button"
                              role="radio"
                              aria-checked={selected}
                              aria-label={accent.label}
                              title={accent.label}
                              onClick={(event) =>
                                setWorkspacePreference("accent", accent.id, splashOriginFromEvent(event))
                              }
                              className={cn(
                                "flex h-full min-h-11 w-full items-center justify-center rounded-lg text-white shadow-elev-1 transition-[transform,box-shadow] duration-[var(--motion-press)] outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                                selected
                                  ? "ring-2 ring-ring ring-offset-2 ring-offset-surface"
                                  : "ring-1 ring-border motion-safe:hover:scale-[1.03] motion-reduce:hover:scale-100",
                              )}
                              style={{ backgroundColor: accent.swatch }}
                            >
                              {selected && <Check className="size-5" />}
                            </button>
                          )
                        })}
                      </div>
                    </SettingsGroup>
                  </div>

                  <div className="lg:sticky lg:top-28 lg:col-span-5">
                    <LivePreview />
                  </div>
                </div>

                <div id="pref-display" className="scroll-mt-24">
                  <SettingsGroup
                    title="Display & accessibility"
                    description="Density, text size and motion for this device."
                    footer={
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs text-text-muted">Appearance only; workspace preferences are untouched.</span>
                        <Button type="button" variant="ghost" size="sm" className="text-primary" onClick={handleResetAppearance}>
                          <RotateCcw aria-hidden="true" />
                          Reset appearance
                        </Button>
                      </div>
                    }
                  >
                    <SettingsRow title="Layout density" description="Spacing and component sizing across tables, forms and navigation.">
                      <SegmentedControl<Density>
                        ariaLabel="Layout density"
                        value={prefs.density}
                        onChange={(value) => setWorkspacePreference("density", value)}
                        options={[
                          { value: "compact", label: "Compact" },
                          { value: "balanced", label: "Balanced" },
                          { value: "comfortable", label: "Comfortable" },
                          { value: "spacious", label: "Spacious" },
                        ]}
                      />
                    </SettingsRow>
                    <SettingsRow title="Text size" description="Independent typography scaling; browser zoom still works on top.">
                      <SegmentedControl<TextSize>
                        ariaLabel="Text size"
                        value={prefs.textSize}
                        onChange={(value) => setWorkspacePreference("textSize", value)}
                        options={[
                          { value: "small", label: "Small" },
                          { value: "standard", label: "Standard" },
                          { value: "large", label: "Large" },
                          { value: "xlarge", label: "Extra large" },
                        ]}
                      />
                    </SettingsRow>
                    <SettingsRow
                      title="Animations"
                      description="System follows your operating system's reduced-motion setting. Full always enables interface animations on this device."
                    >
                      <SegmentedControl<MotionPref>
                        ariaLabel="Animation preference"
                        value={prefs.motion}
                        onChange={(value) => setWorkspacePreference("motion", value)}
                        options={[
                          { value: "system", label: "System" },
                          { value: "full", label: "Full" },
                          { value: "reduced", label: "Reduced" },
                        ]}
                      />
                    </SettingsRow>
                  </SettingsGroup>
                </div>

                <SettingsGroup title="Workspace & navigation" description="How DentalLife opens and behaves for you.">
                  <SettingsRow title="Default landing page" description="Opens right after you sign in.">
                    <SegmentedControl<LandingPage>
                      ariaLabel="Default landing page"
                      value={prefs.landingPage}
                      onChange={(value) => setWorkspacePreference("landingPage", value)}
                      options={[
                        { value: "today", label: "Today", disabled: !can("dashboard.view"), title: !can("dashboard.view") ? "Not available for your role" : undefined },
                        { value: "patients", label: "Patients", disabled: !can("patients.view"), title: !can("patients.view") ? "Not available for your role" : undefined },
                        { value: "calendar", label: "Calendar", disabled: !can("appointments.view"), title: !can("appointments.view") ? "Not available for your role" : undefined },
                      ]}
                    />
                  </SettingsRow>
                  <div className="py-3.5">
                    <p className="text-sm font-medium">Sidebar startup state</p>
                    <p className="mt-0.5 text-[13px] text-text-muted">How the navigation starts on larger displays.</p>
                    <div role="radiogroup" aria-label="Sidebar startup state" className="mt-3 flex flex-col gap-1">
                      {(
                        [
                          ["remember", "Remember last state", "Opens however you left it last time."],
                          ["expanded", "Expanded", "Starts open on desktop."],
                          ["collapsed", "Compact", "Starts as icons only on desktop."],
                        ] as [SidebarMode, string, string][]
                      ).map(([mode, label, hint]) => {
                        const selected = prefs.sidebarMode === mode
                        return (
                          <button
                            key={mode}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            onClick={() => setWorkspacePreference("sidebarMode", mode)}
                            className="flex items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-hover-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <span
                              aria-hidden="true"
                              className={cn(
                                "flex size-[18px] shrink-0 items-center justify-center rounded-full border-2",
                                selected ? "border-primary" : "border-border-strong",
                              )}
                            >
                              {selected && <span className="size-2 rounded-full bg-primary" />}
                            </span>
                            <span>
                              <span className="block text-sm font-medium">{label}</span>
                              <span className="block text-[13px] text-text-muted">{hint}</span>
                            </span>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                  <SettingsRow
                    title="Expand sidebar on hover"
                    description="A collapsed sidebar temporarily expands over the workspace when hovered. Pin it any time with the sidebar toggle."
                  >
                    <SettingsSwitch
                      label="Expand sidebar on hover"
                      checked={prefs.sidebarHoverExpand}
                      onCheckedChange={(value) => setWorkspacePreference("sidebarHoverExpand", value)}
                    />
                  </SettingsRow>
                </SettingsGroup>

                <SettingsGroup title="Calendar" description="Personal calendar defaults. Clinic scheduling configuration lives in Clinic Administration.">
                  <SettingsRow title="Default calendar view" description="You can still switch views any time in Calendar; appointments are unchanged.">
                    <SegmentedControl<CalendarDefaultView>
                      ariaLabel="Default calendar view"
                      value={prefs.calendarView ?? (autoCalendarLabel === "Day" ? "day" : "week")}
                      onChange={(value) => setWorkspacePreference("calendarView", value)}
                      options={[
                        { value: "day", label: "Day" },
                        { value: "week", label: "Week" },
                        { value: "month", label: "Month" },
                        { value: "agenda", label: "Agenda" },
                      ]}
                    />
                  </SettingsRow>
                  <SettingsRow title="Week starts on" description="Matching the clinic calendar.">
                    <span className="text-sm text-text-muted tabular-nums">Monday</span>
                  </SettingsRow>
                  <SettingsRow title="Timezone" description="Clinic-wide; appointments are always shown in clinic time.">
                    <span className="text-sm text-text-muted tabular-nums">Asia/Kolkata</span>
                  </SettingsRow>
                </SettingsGroup>

                <SettingsGroup title="Patient directory" description="Defaults for the Patients page, applied next time you open it.">
                  <div className="grid gap-4 py-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor="ws-patient-sort" className="text-[13px] font-medium">Default sort order</label>
                      <Select
                        value={`${prefs.patientSortColumn}:${prefs.patientSortDir}`}
                        onValueChange={(value) => {
                          const [column, dir] = value.split(":")
                          setWorkspacePreference("patientSortColumn", column)
                          setWorkspacePreference("patientSortDir", dir === "asc" ? "asc" : "desc")
                        }}
                      >
                        <SelectTrigger id="ws-patient-sort" className="mt-1.5 h-10 w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {PATIENT_SORT_OPTIONS.map((option) => (
                            <SelectItem key={option.value} value={option.value}>
                              {option.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <label htmlFor="ws-patient-size" className="text-[13px] font-medium">Patients per page</label>
                      <Select
                        value={String(prefs.patientPageSize)}
                        onValueChange={(value) => setWorkspacePreference("patientPageSize", Number(value))}
                      >
                        <SelectTrigger id="ws-patient-size" className="mt-1.5 h-10 w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="25">25</SelectItem>
                          <SelectItem value="50">50</SelectItem>
                          <SelectItem value="100">100</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <SettingsRow
                    title="Table density"
                    description="The directory shares the Display & accessibility density setting."
                  >
                    <Button type="button" variant="outline" size="sm" onClick={() => scrollToId("pref-display")}>
                      <SlidersHorizontal aria-hidden="true" /> Change in Display
                    </Button>
                  </SettingsRow>
                  <div className="py-3.5">
                    <p className="text-sm font-medium">Visible columns</p>
                    <ul className="mt-2 grid gap-1 sm:grid-cols-2">
                      {PATIENT_DIRECTORY_COLUMNS.map((column) => {
                        const visible = !prefs.patientHiddenCols.includes(column.id)
                        return (
                          <li key={column.id}>
                            <button
                              type="button"
                              role="checkbox"
                              aria-checked={visible}
                              aria-label={`Show column ${column.label}`}
                              onClick={() =>
                                setWorkspacePreference(
                                  "patientHiddenCols",
                                  visible
                                    ? [...prefs.patientHiddenCols, column.id]
                                    : prefs.patientHiddenCols.filter((id) => id !== column.id),
                                )
                              }
                              className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-hover-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <span
                                aria-hidden="true"
                                className={cn(
                                  "flex size-4 items-center justify-center rounded border",
                                  visible ? "border-primary bg-primary text-on-primary" : "border-border bg-surface",
                                )}
                              >
                                {visible && <Check className="size-3" />}
                              </span>
                              {column.label}
                            </button>
                          </li>
                        )
                      })}
                    </ul>
                  </div>
                </SettingsGroup>

                <SettingsGroup title="Interaction & shortcuts" description="Feedback and keyboard access for daily work.">
                  <SettingsRow
                    icon={Vibrate}
                    tint="teal"
                    title="Vibration feedback"
                    description={
                      hapticsSupported()
                        ? "Short vibration pulses confirm selections and completed actions."
                        : "Not supported on this device — selections still show on screen."
                    }
                  >
                    <SettingsSwitch
                      label="Vibration feedback"
                      checked={hapticsOn}
                      disabled={!hapticsSupported()}
                      onCheckedChange={(value) => {
                        setHapticsOn(value)
                        setHapticsEnabled(value)
                      }}
                    />
                  </SettingsRow>
                  <SettingsRow
                    icon={Volume2}
                    tint="slate"
                    title="Onboarding sounds"
                    description="Soft sounds while the DentalLife tour guides you. Off by default."
                  >
                    <SettingsSwitch
                      label="Onboarding sounds"
                      checked={onboardingSoundsOn}
                      onCheckedChange={(value) => {
                        setOnboardingSoundsOn(value)
                        setOnboardingSoundEnabled(value)
                      }}
                    />
                  </SettingsRow>
                  <SettingsRow
                    icon={Volume2}
                    tint="slate"
                    title="Onboarding background music"
                    description="Adaptive instrumental score during the tour. Opt-in, silent during clinic work."
                  >
                    <SettingsSwitch
                      label="Onboarding background music"
                      checked={onboardingMusicOn}
                      onCheckedChange={(value) => {
                        setOnboardingMusicOn(value)
                        setOnboardingMusicEnabled(value)
                      }}
                    />
                  </SettingsRow>
                  <SettingsRow
                    icon={Keyboard}
                    tint="slate"
                    title="Keyboard shortcuts"
                    description="Search, navigation and calendar keys that work across DentalLife."
                    className="hidden sm:flex"
                  >
                    <Button type="button" variant="outline" size="sm" onClick={() => setShortcutsOpen(true)}>
                      View shortcuts
                    </Button>
                  </SettingsRow>
                  <SettingsRow
                    icon={RotateCcw}
                    tint="slate"
                    title="Restore default preferences"
                    description="Resets appearance and workspace preferences on this device. Your account, patients and clinic settings are untouched."
                  >
                    <Button type="button" variant="outline" size="sm" onClick={() => setResetOpen(true)}>
                      Restore defaults
                    </Button>
                  </SettingsRow>
                </SettingsGroup>
              </>
            )}

            {section === "administration" && canAdmin && <AdministrationTab />}
          </motion.div>
        </div>
      </div>

      <ProfilePhotoDialog
        open={photoOpen}
        onOpenChange={setPhotoOpen}
        hasCurrentPhoto={Boolean(profile.avatar_url)}
        uploading={uploadingAvatar}
        onUpload={handleAvatarUpload}
        onRemove={handleAvatarRemove}
      />
      <ChangePasswordDialog
        open={passwordOpen}
        onOpenChange={setPasswordOpen}
        email={profile.email}
        onChanged={() => notifySuccess("Password updated.")}
      />
      <ChangeEmailDialog
        open={emailOpen}
        onOpenChange={setEmailOpen}
        currentEmail={profile.email}
        onRequested={() =>
          notifySuccess("Confirmation link sent to your new email address. Confirm it to complete the change.")
        }
      />
      <KeyboardShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
      <ConfirmDialog
        open={resetOpen}
        onOpenChange={setResetOpen}
        title="Restore default preferences?"
        description="Appearance returns to System theme with the DentalLife Blue accent, balanced density and standard text. Landing page returns to Today, the sidebar follows its last state with hover expansion on, and calendar and patient-directory defaults are cleared. Your account, sign-in methods and clinic data are not changed."
        cancelLabel="Keep my preferences"
        confirmLabel="Restore defaults"
        onConfirm={handleResetPreferences}
      />
    </div>
  )
}

function SecurityDevicesPanel({
  profile,
  googleLinked,
  passkeySupported,
  passkeyCount,
  onPasskeyCountChange,
  onChangeEmail,
  onChangePassword,
}: {
  profile: UserProfileRecord
  googleLinked: boolean
  passkeySupported: boolean
  passkeyCount: number | null
  onPasskeyCountChange: (count: number) => void
  onChangeEmail: () => void
  onChangePassword: () => void
}) {
  const { signOut } = useAuth()
  const [, force] = React.useReducer((n: number) => n + 1, 0)
  const [othersOpen, setOthersOpen] = React.useState(false)
  const [everywhereOpen, setEverywhereOpen] = React.useState(false)
  const [busyAction, setBusyAction] = React.useState<"others" | "everywhere" | null>(null)
  React.useEffect(() => onInstallAvailabilityChange(force), [])

  const installed = isInstalled()
  const platform = currentPlatform()
  const canPrompt = canNativePrompt()
  const platformLabel = platform === "ios" ? "iPhone / iPad" : platform === "android" ? "Android" : "Desktop"

  const handleSignOutOthers = async () => {
    if (busyAction) return
    setBusyAction("others")
    try {
      const res = await signOutOtherDevices()
      if (!res.ok) {
        notifyError(res.message)
        return
      }
      notifySuccess("Signed out on your other devices. This device stays signed in.")
    } finally {
      setBusyAction(null)
    }
  }

  const handleSignOutEverywhere = async () => {
    if (busyAction) return
    setBusyAction("everywhere")
    try {
      const res = await signOutEverywhere()
      if (!res.ok) notifyError(res.message)
      else await signOut()
    } finally {
      setBusyAction(null)
    }
  }

  return (
    <>
      <div data-onboarding-target="settings.security">
      <SettingsGroup title="Sign-in methods" description="How you sign in to DentalLife.">
        <SettingsRow icon={KeyRound} tint="emerald" title="Email & password" description={profile.email}>
          <Badge variant="success">Active</Badge>
        </SettingsRow>
        <SettingsRow
          icon={ScanFace}
          tint="teal"
          title="Passkeys"
          description={
            !passkeySupported
              ? "Not supported in this browser"
              : passkeyCount === null
                ? "Managed below"
                : passkeyCount > 0
                  ? `${passkeyCount} registered on your account`
                  : "None registered yet"
          }
        >
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-primary"
            onClick={() =>
              document.getElementById("profile-passkeys-card")?.scrollIntoView({ behavior: "smooth", block: "start" })
            }
          >
            Manage
          </Button>
        </SettingsRow>
        {googleLinked && (
          <SettingsRow icon={Globe} tint="slate" title="Google sign-in" description="Connected to this account">
            <Badge variant="success">Connected</Badge>
          </SettingsRow>
        )}
      </SettingsGroup>
      </div>

      <SettingsGroup title="Email & password" description="Sensitive changes ask you to confirm first.">
        <SettingsRow icon={Mail} tint="blue" title="Email address" description={profile.email}>
          <Button type="button" variant="outline" size="sm" onClick={onChangeEmail}>
            Change email
          </Button>
        </SettingsRow>
        <SettingsRow icon={KeyRound} tint="amber" title="Password" description="Password sign-in is on for this account.">
          <Button type="button" variant="outline" size="sm" onClick={onChangePassword}>
            Change password
          </Button>
        </SettingsRow>
      </SettingsGroup>

      <div id="profile-passkeys-card" className="scroll-mt-24">
        <SettingsGroup title="Passkeys" description="Faster sign-in without typing your password.">
          <div className="py-3">
            <PasskeysManager onCountChange={onPasskeyCountChange} />
          </div>
        </SettingsGroup>
      </div>

      <SettingsGroup title="Current device" description="This device and how DentalLife is installed on it.">
        <dl>
          <SettingsRow title="This device" description={`${platformLabel} · ${installed ? "Installed app" : "Browser tab"}`}>
            <span className="flex items-center gap-1.5 text-sm font-medium">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-success" />
              Session active
            </span>
          </SettingsRow>
          <SettingsRow
            icon={Download}
            tint="slate"
            title="Install DentalLife"
            description={
              installed
                ? "Installed on this device — you are running the installed app."
                : canPrompt
                  ? "Ready to install on this device for full-screen use."
                  : platform === "ios"
                    ? "On iPhone or iPad: tap the browser's Share button, then Add to Home Screen."
                    : "Use your browser's install option (usually in the address bar or menu)."
            }
          >
            {installed ? (
              <Badge variant="success">
                <Check aria-hidden="true" /> Installed
              </Badge>
            ) : canPrompt ? (
              <Button type="button" variant="outline" size="sm" onClick={() => void promptInstall()}>
                <Download aria-hidden="true" /> Install
              </Button>
            ) : null}
          </SettingsRow>
        </dl>
        <SettingsDisclosure title="Device details" description="Browser capabilities available on this device.">
          <dl>
            <SettingsRow title="Passkeys" description="Fingerprint, face, device PIN or security key sign-in.">
              <span className="text-sm font-medium">
                {passkeySupported ? "API available in this browser" : "Not available in this browser"}
              </span>
            </SettingsRow>
            <SettingsRow title="Vibration" description="Haptic confirmation pulses.">
              <span className="text-sm font-medium">{hapticsSupported() ? "API available" : "Not available"}</span>
            </SettingsRow>
          </dl>
          <p className="pt-1 text-[13px] leading-relaxed text-text-muted">
            Capability means this browser exposes the API — biometric hardware depends on the device itself.
          </p>
        </SettingsDisclosure>
      </SettingsGroup>

      <SettingsGroup title="Session management" description="Sign-out actions for this account.">
        <SettingsRow
          icon={MonitorSmartphone}
          tint="slate"
          title="Sign out of this device"
          description="Ends this session only. Your other devices stay signed in."
        >
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void signOut().catch(() => notifyError("Could not sign out. Please try again."))}
          >
            Sign out here
          </Button>
        </SettingsRow>
      </SettingsGroup>

      <section
        aria-label="Security actions"
        className="rounded-xl border border-danger/40 bg-surface px-5 py-4 shadow-elev-1"
      >
        <h3 className="flex items-center gap-2 font-heading text-[15px] font-semibold">
          <TriangleAlert aria-hidden="true" className="size-[18px] text-danger-text" />
          Security actions
        </h3>
        <p className="mt-1 max-w-xl text-[13px] leading-relaxed text-text-muted">
          Revoking other sessions affects your account everywhere, not just this clinic workspace.
        </p>
        <div className="mt-2 divide-y divide-danger/20">
          <SettingsRow
            title="Sign out of other devices"
            description="Ends sessions on other browsers and devices. This device stays signed in; they will sign in again."
          >
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="border-danger/50 text-danger-text hover:bg-danger-soft hover:text-danger-text"
              disabled={busyAction !== null}
              onClick={() => setOthersOpen(true)}
            >
              Sign out elsewhere
            </Button>
          </SettingsRow>
          <SettingsRow
            title="Sign out everywhere"
            description="Ends every session, including this one. Access tokens already issued may remain valid until they expire."
          >
            <Button
              type="button"
              variant="danger"
              size="sm"
              disabled={busyAction !== null}
              onClick={() => setEverywhereOpen(true)}
            >
              Sign out everywhere
            </Button>
          </SettingsRow>
        </div>
      </section>

      <ConfirmDialog
        open={othersOpen}
        onOpenChange={setOthersOpen}
        title="Sign out on other devices?"
        description="All your other DentalLife sessions (other browsers and devices) will end and need to sign in again. This device stays signed in."
        cancelLabel="Keep sessions"
        confirmLabel="Sign out elsewhere"
        tone="danger"
        confirmDisabled={busyAction !== null}
        onConfirm={() => void handleSignOutOthers()}
      />
      <ConfirmDialog
        open={everywhereOpen}
        onOpenChange={setEverywhereOpen}
        title="Sign out everywhere?"
        description="Every DentalLife session for your account — including this device — will be signed out. This cannot be undone remotely; you will sign in again everywhere. Tokens already issued may remain valid until they expire."
        cancelLabel="Keep sessions"
        confirmLabel="Sign out everywhere"
        tone="danger"
        confirmDisabled={busyAction !== null}
        onConfirm={() => void handleSignOutEverywhere()}
      />
    </>
  )
}

