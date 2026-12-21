import * as React from "react"
import { tinykeys } from "tinykeys"
import {
  Building2,
  CalendarDays,
  CalendarPlus,
  ChevronDown,
  ChevronRight,
  Download,
  Ellipsis,
  LayoutDashboard,
  LogOut,
  MessageCircleHeart,
  Monitor,
  Moon,
  Palette,
  Plus,
  Search,
  ShieldCheck,
  Stethoscope,
  Sun,
  User,
  UserRound,
  UserPlus,
  Users,
} from "lucide-react"
import {
  Link,
  Outlet,
  useLocation,
  useNavigate,
  useNavigationType,
} from "react-router"
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuSeparator,
  MenuTrigger,
} from "@/shared/ui/composites"
import { Avatar, AvatarFallback, AvatarImage } from "@/shared/ui/primitives/avatar"
import { DicebearAvatar } from "@/shared/ui/primitives/dicebear-avatar"
import { Badge } from "@/shared/ui/primitives/badge"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/primitives/tooltip"
import { loadTeamDirectory, teamKeys, teamPolicy } from "@/features/team"
import { useQuery } from "@tanstack/react-query"
import { ANONYMOUS_IDENTITY } from "@/shared/lib/query-identity"
import { Button } from "@/shared/ui/primitives/button"
import { Kbd } from "@/shared/ui/primitives/kbd"
import { motion } from "motion/react"
import { springs } from "@/shared/lib/motion"
import { ConnectivityBanner } from "../ConnectivityBanner"
import {
  AppShell,
  ShellHeaderProvider,
  type ShellHeaderConfig,
  type ShellNavSection,
} from "@/shared/ui/shell"
import { cn } from "@/shared/lib/utils"
import { playSelectSound } from "@/shared/lib/ui-sounds"
import { isSupabaseConfigured } from "@/shared/config/env"
import { hasCapability } from "@/features/auth/auth-core"
import { fireFirstWorkspaceAction, requestTourReplay, TourHost } from "@/features/onboarding"
import { PatientCommandPalette } from "@/features/patients"
import { FeedbackDialog } from "@/features/profile"
import type { SupportCategory } from "@/features/profile"
import {
  reportRouteView,
  reportTelemetryEvent,
} from "@/shared/lib/telemetry-emit"
import { prefetchRouteChunk } from "../RoutePages"
import { prefetchPasskeyGate } from "../guards"
import {
  canNativePrompt,
  dismissInstallPrompt,
  onInstallAvailabilityChange,
  promptInstall,
  shouldShowIosInstallHint,
} from "@/shared/pwa/install"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/primitives/dialog"
import { haptic } from "@/shared/lib/haptics"
import {
  getWorkspacePreferences,
  setWorkspacePreference,
  useWorkspacePreferences,
  type ThemeMode,
} from "@/shared/lib/preferences"
import { splashOriginFromEvent } from "@/shared/lib/theme-splash"

const SIDEBAR_WIDTH_KEY = "dentallife:sidebar-width"
const SIDEBAR_COLLAPSED_KEY = "dentallife:sidebar-collapsed"
const DEFAULT_SIDEBAR_WIDTH = 248

function readStoredSidebarWidth(): number {
  try {
    const raw = window.localStorage.getItem(SIDEBAR_WIDTH_KEY)
    if (!raw) return DEFAULT_SIDEBAR_WIDTH
    const parsed = Number(raw)
    if (Number.isFinite(parsed) && parsed >= 180 && parsed <= 420) {
      return parsed
    }
  } catch {
    // Ignore storage access errors (private browsing / sandboxed frames).
  }
  return DEFAULT_SIDEBAR_WIDTH
}

function writeStoredSidebarWidth(width: number): void {
  try {
    window.localStorage.setItem(SIDEBAR_WIDTH_KEY, String(width))
  } catch {
    // Ignore storage access errors.
  }
}

function readStoredSidebarCollapsed(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "1"
  } catch {
    return false
  }
}

function writeStoredSidebarCollapsed(collapsed: boolean): void {
  try {
    window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, collapsed ? "1" : "0")
  } catch {
    // Ignore storage access errors.
  }
}

/**
 * Onboarding spotlight targets for the sidebar registry items, keyed
 * by nav id. The sidebar renderer (shell-sidebar) is shared chrome
 * and cannot know onboarding ids, so the mapping lives here: nav
 * items arrive through this link component carrying `data-nav-id`,
 * and the tour target attribute is stamped onto the rendered anchor.
 * Non-nav links (e.g. the brand block) carry no `data-nav-id` and
 * get no target.
 */
const ONBOARDING_NAV_TARGETS: Record<string, string> = {
  today: "navigation.dashboard",
  patients: "navigation.patients",
  calendar: "navigation.calendar",
  profile: "navigation.profile",
}

const ShellRouterLink = React.forwardRef<
  HTMLAnchorElement,
  React.ComponentPropsWithoutRef<"a"> & { href?: string }
>(function ShellRouterLink({ href = "/", ...props }, ref) {
  const navId = (props as Record<string, unknown>)["data-nav-id"]
  const onboardingTarget =
    typeof navId === "string" ? ONBOARDING_NAV_TARGETS[navId] : undefined
  return <Link ref={ref} to={href} {...props} data-onboarding-target={onboardingTarget} />
})

interface ShellLayoutProps {
  userId?: string
  userEmail?: string
  userName?: string
  userRole?: "super_admin" | "admin" | "staff"
  userDesignation?: string
  avatarUrl?: string
  avatarSeed?: string
  onSignOut: () => void
}

/**
 * Single navigation registry: one definition feeds the docked sidebar,
 * the mobile bottom bar / More sheet and (by shape) the command palette's
 * navigation commands. Practice destinations first; account destinations
 * live in the account menu, administration is permission-gated here.
 */
function buildNavigation(canViewTeam: boolean, teamPendingCount?: number): ShellNavSection[] {
  const items: ShellNavSection["items"] = [
    { id: "today", label: "Today", href: "/today", icon: LayoutDashboard },
    { id: "patients", label: "Patients", href: "/patients", icon: Users },
    { id: "calendar", label: "Calendar", href: "/calendar", icon: CalendarDays },
    { id: "profile", label: "Profile", href: "/profile", icon: User },
  ]
  if (canViewTeam) {
    items.push({
      id: "team",
      label: "Team & Access",
      href: "/team",
      icon: ShieldCheck,
      spacedBefore: true,
      ...(teamPendingCount !== undefined && teamPendingCount > 0
        ? { count: teamPendingCount }
        : {}),
    })
  }
  return [{ id: "clinic", items }]
}

function QuickActionItem({
  icon: Icon,
  tint,
  label,
  shortcut,
  onSelect,
}: {
  icon: React.ElementType
  tint: string
  label: string
  shortcut?: string
  onSelect: () => void
}) {
  return (
    <MenuItem className="min-h-10 text-sm" onSelect={onSelect}>
      <span aria-hidden="true" className={cn("flex size-7 shrink-0 items-center justify-center rounded-md", tint)}>
        <Icon className="size-4" />
      </span>
      {label}
      {shortcut && (
        <Kbd className="ml-auto border border-border-subtle bg-surface text-[11px] shadow-[0_1px_0_0_var(--color-border-subtle)]">
          {shortcut}
        </Kbd>
      )}
    </MenuItem>
  )
}

/**
 * Sidebar quick-action launcher: registration, booking and patient search
 * (one palette entry), plus route-contextual actions (new visit on a
 * patient record, invite staff on Team & Access). Suspends hover-collapse
 * while open so portalled menus never strand the overlay.
 */
function QuickActionsMenu({
  collapsed,
  setHoverSuspended,
  canRegister,
  canBook,
  canInvite,
  pathname,
  shortcutLabel,
  onNavigate,
  onOpenPalette,
}: {
  collapsed: boolean
  setHoverSuspended?: (suspended: boolean) => void
  canRegister: boolean
  canBook: boolean
  canInvite: boolean
  pathname: string
  shortcutLabel: string
  onNavigate: (path: string) => void
  onOpenPalette: () => void
}) {
  const [open, setOpen] = React.useState(false)
  const recordMatch = pathname.match(/^\/patients\/([^/]+)$/)
  const recordPatientId = recordMatch && recordMatch[1] !== "new" ? recordMatch[1] : null
  const onTeamPage = pathname.startsWith("/team")

  const triggerClass =
    "border-primary/25 bg-primary-soft/70 text-primary-hover shadow-none hover:bg-primary-soft hover:text-primary-hover"

  return (
    <Menu
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        setHoverSuspended?.(next)
      }}
    >
      {collapsed ? (
        // Tooltip must wrap the menu trigger (not the reverse): Radix Slot
        // prop-forwarding breaks when the menu trigger's child is the
        // Tooltip root, which renders no DOM node to receive the handlers.
        <Tooltip>
          <TooltipTrigger asChild>
            <MenuTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className={cn("mx-auto flex size-10", triggerClass)}
                aria-label="Quick actions"
              >
                <Plus aria-hidden="true" className="size-[18px]" />
              </Button>
            </MenuTrigger>
          </TooltipTrigger>
          <TooltipContent side="right">Quick actions</TooltipContent>
        </Tooltip>
      ) : (
        <MenuTrigger asChild>
          <Button type="button" variant="outline" className={cn("h-10 w-full justify-between", triggerClass)}>
            <span className="flex items-center gap-2">
              <Plus aria-hidden="true" className="size-4" />
              Quick actions
            </span>
            <ChevronDown
              aria-hidden="true"
              className={cn("size-4 transition-transform duration-150", open && "rotate-180")}
            />
          </Button>
        </MenuTrigger>
      )}
      <MenuContent side={collapsed ? "right" : "bottom"} align="start" className="w-64 p-1.5">
        {canRegister && (
          <QuickActionItem
            icon={UserPlus}
            tint="bg-primary-soft text-primary-hover"
            label="Register patient"
            onSelect={() => onNavigate("/patients/new")}
          />
        )}
        {canBook && (
          <QuickActionItem
            icon={CalendarPlus}
            tint="bg-cat-teal-soft text-cat-teal"
            label="Book appointment"
            onSelect={() => onNavigate("/calendar?newAppointment=1")}
          />
        )}
        {recordPatientId && canRegister && (
          <QuickActionItem
            icon={Stethoscope}
            tint="bg-cat-violet-soft text-cat-violet"
            label="New visit"
            onSelect={() => {
              window.dispatchEvent(
                new CustomEvent("dentallife:start-visit", { detail: { patientId: recordPatientId } }),
              )
            }}
          />
        )}
        {onTeamPage && canInvite && (
          <QuickActionItem
            icon={Users}
            tint="bg-success-soft text-success-text"
            label="Invite staff"
            onSelect={() => onNavigate("/team?invite=1")}
          />
        )}
        <QuickActionItem
          icon={Search}
          tint="bg-cat-violet-soft text-cat-violet"
          label="Find patient"
          shortcut={shortcutLabel}
          onSelect={onOpenPalette}
        />
      </MenuContent>
    </Menu>
  )
}

function SidebarAccountFooter({
  collapsed,
  setHoverSuspended,
  userName,
  userEmail,
  roleLabel,
  avatarUrl,
  avatarSeed,
  userId,
  initials,
  canAdmin,
  isProfileActive,
  onSignOut,
  onNavigate,
}: {
  collapsed: boolean
  setHoverSuspended?: (suspended: boolean) => void
  userName?: string
  userEmail?: string
  roleLabel: string
  avatarUrl?: string
  avatarSeed?: string
  userId?: string
  initials: string
  canAdmin: boolean
  isProfileActive: boolean
  onSignOut: () => void
  onNavigate: (path: string) => void
}) {
  const [open, setOpen] = React.useState(false)
  const prefs = useWorkspacePreferences()
  const displayName = userName ?? "Doctor"

  const avatar = avatarUrl ? (
    <Avatar className="size-9 shrink-0">
      <AvatarImage src={avatarUrl} alt="" />
      <AvatarFallback className="bg-primary-soft text-xs font-semibold text-primary-hover">
        {initials}
      </AvatarFallback>
    </Avatar>
  ) : (
    <DicebearAvatar
      seed={avatarSeed}
      id={userId}
      name={displayName}
      className="size-9 shrink-0"
    />
  )

  const themeOptions: { id: ThemeMode; label: string; icon: React.ElementType }[] = [
    { id: "light", label: "Light", icon: Sun },
    { id: "system", label: "System", icon: Monitor },
    { id: "dark", label: "Dark", icon: Moon },
  ]

  return (
    <Menu
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        setHoverSuspended?.(next)
      }}
    >
      <MenuTrigger asChild>
        <Button
          variant="ghost"
          size="md"
          aria-label="Account menu"
          className={cn(
            "h-auto w-full justify-start gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-(--shell-hover)",
            isProfileActive && "bg-(--shell-accent-soft)",
            collapsed && "justify-center px-0 py-1",
          )}
        >
          {collapsed ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="flex rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  {avatar}
                </span>
              </TooltipTrigger>
              <TooltipContent side="right">{displayName}</TooltipContent>
            </Tooltip>
          ) : (
            avatar
          )}
          {!collapsed && (
            <span className="flex min-w-0 flex-1 flex-col items-start gap-0.5 leading-tight">
              <span className="max-w-full truncate text-sm font-semibold leading-tight tracking-[-0.005em] text-(--shell-foreground)">
                {displayName}
              </span>
              <span className="max-w-full truncate text-xs text-(--shell-text-muted)">{roleLabel}</span>
            </span>
          )}
          {!collapsed && (
            <ChevronDown
              aria-hidden="true"
              className={cn(
                "size-4 shrink-0 text-(--shell-text-muted) transition-transform duration-150",
                open && "rotate-180",
              )}
            />
          )}
        </Button>
      </MenuTrigger>
      <MenuContent side={collapsed ? "right" : "top"} align="start" className="w-72 p-2">
        <div className="mb-1 flex items-start gap-3 rounded-lg bg-surface-low px-2.5 py-2.5">
          {avatarUrl ? (
            <Avatar className="size-10 shrink-0">
              <AvatarImage src={avatarUrl} alt="" />
              <AvatarFallback className="bg-primary-soft text-sm font-semibold text-primary-hover">
                {initials}
              </AvatarFallback>
            </Avatar>
          ) : (
            <DicebearAvatar
              seed={avatarSeed}
              id={userId}
              name={displayName}
              className="size-10 shrink-0"
            />
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold leading-tight">{displayName}</p>
            <p className="truncate text-xs text-(--shell-text-muted)">{userEmail ?? "Signed in"}</p>
            <Badge variant="secondary" className="mt-1.5">
              {roleLabel}
            </Badge>
          </div>
        </div>
        <MenuItem className="min-h-10 text-sm" onSelect={() => onNavigate("/profile?tab=account")}>
          <UserRound aria-hidden="true" /> My profile
        </MenuItem>
        <MenuItem className="min-h-10 text-sm" onSelect={() => onNavigate("/profile?tab=preferences")}>
          <Palette aria-hidden="true" /> Appearance &amp; preferences
        </MenuItem>
        <MenuItem className="min-h-10 text-sm" onSelect={() => onNavigate("/profile?tab=security")}>
          <ShieldCheck aria-hidden="true" /> Security &amp; sign-in
        </MenuItem>
        {canAdmin && (
          <MenuItem className="min-h-10 text-sm" onSelect={() => onNavigate("/profile?tab=administration")}>
            <Building2 aria-hidden="true" /> Clinic administration
          </MenuItem>
        )}
        <MenuSeparator />
        <div className="px-2 pt-1 pb-2">
          <p className="pb-1.5 text-[11px] font-semibold tracking-wide text-(--shell-text-subtle) uppercase">
            Theme
          </p>
          <div className="flex gap-1 rounded-lg border border-border bg-surface-low p-1" role="group" aria-label="Theme">
            {themeOptions.map((option) => {
              const Icon = option.icon
              const active = prefs.theme === option.id
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={active}
                  aria-label={`${option.label} theme`}
                  onClick={(event) =>
                    setWorkspacePreference("theme", option.id, splashOriginFromEvent(event))
                  }
                  className={cn(
                    "flex h-8 flex-1 items-center justify-center gap-1.5 rounded-md text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    active
                      ? "bg-primary-soft font-semibold text-primary-hover ring-1 ring-primary/30"
                      : "text-text-muted hover:text-foreground",
                  )}
                >
                  <Icon aria-hidden="true" className="size-3.5" />
                  {option.label}
                </button>
              )
            })}
          </div>
        </div>
        <MenuSeparator />
        <MenuItem
          onSelect={onSignOut}
          className="min-h-10 text-sm text-(--shell-danger) data-[highlighted]:bg-danger-soft data-[highlighted]:text-(--shell-danger)"
        >
          <LogOut aria-hidden="true" /> Sign out
        </MenuItem>
      </MenuContent>
    </Menu>
  )
}

export function ShellLayout({
  userId,
  userEmail,
  userName,
  userRole = "staff",
  userDesignation,
  avatarUrl,
  avatarSeed,
  onSignOut,
}: ShellLayoutProps) {
  const canViewTeam = hasCapability(userRole, "team.view")
  const canManageSettings = hasCapability(userRole, "settings.manage")
  const teamIdentity = React.useMemo(
    () => (userId ? { userId, role: userRole } : ANONYMOUS_IDENTITY),
    [userId, userRole],
  )
  const teamQuery = useQuery({
    queryKey: teamKeys.directory(teamIdentity),
    queryFn: () => {
      if (!isSupabaseConfigured) throw new Error("Supabase is not configured.")
      return loadTeamDirectory()
    },
    enabled: canViewTeam && Boolean(userId),
    ...teamPolicy,
  })
  const teamPendingCount = teamQuery.data
    ? teamQuery.data.requests.filter((r) => r.status === "pending").length
    : undefined
  const navigation = React.useMemo<ShellNavSection[]>(
    () => buildNavigation(canViewTeam, teamPendingCount),
    [canViewTeam, teamPendingCount],
  )
  const location = useLocation()
  const navigate = useNavigate()
  const navigationType = useNavigationType()

  const shellWrapperRef = React.useRef<HTMLDivElement>(null)
  const scrollPositionsRef = React.useRef<Record<string, number>>({})

  const [defaultSidebarWidth] = React.useState<number>(readStoredSidebarWidth)
  const [sidebarCollapsed, setSidebarCollapsed] = React.useState(() => {
    const mode = getWorkspacePreferences().sidebarMode
    if (mode === "expanded") return false
    if (mode === "collapsed") return true
    return readStoredSidebarCollapsed()
  })
  const workspacePrefs = useWorkspacePreferences()
  const hoverExpand = workspacePrefs.sidebarHoverExpand
  // External preferences store is the source of truth: mode changes force
  // the collapsed state and clear any manual override.
  React.useEffect(() => {
    if (workspacePrefs.sidebarMode === "expanded") {
      setSidebarCollapsed(false)
      writeStoredSidebarCollapsed(false)
    } else if (workspacePrefs.sidebarMode === "collapsed") {
      setSidebarCollapsed(true)
      writeStoredSidebarCollapsed(true)
    }
  }, [workspacePrefs.sidebarMode])
  const accountInitials = React.useMemo(() => {
    const parts = (userName ?? "").trim().split(/\s+/).filter(Boolean)
    if (parts.length >= 2) return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
    const letters = (userEmail ?? "").replace(/[^a-zA-Z]/g, "")
    return (letters.slice(0, 2) || "DL").toUpperCase()
  }, [userName, userEmail])
  const [headerConfig, setHeaderConfig] = React.useState<ShellHeaderConfig>({
    title: "DentalLife",
  })

  const [commandOpen, setCommandOpen] = React.useState(false)
  const [feedbackOpen, setFeedbackOpen] = React.useState(false)
  // Single unified feedback modal: every entry point routes here.
  // Error-page "Get help" preselects a category via this state.
  const [feedbackInitialCategory, setFeedbackInitialCategory] =
    React.useState<SupportCategory | null>(null)
  const openFeedback = React.useCallback((category?: SupportCategory | null) => {
    setFeedbackInitialCategory(category ?? null)
    setFeedbackOpen(true)
  }, [])
  const handleFeedbackOpenChange = React.useCallback((open: boolean) => {
    setFeedbackOpen(open)
    if (!open) setFeedbackInitialCategory(null)
  }, [])
  React.useEffect(() => {
    const onOpenHelp = (event: Event) => {
      const detail = (event as CustomEvent<{ category?: SupportCategory }>).detail
      openFeedback(detail?.category ?? null)
    }
    window.addEventListener("dentallife:open-help", onOpenHelp)
    return () => window.removeEventListener("dentallife:open-help", onOpenHelp)
  }, [openFeedback])
  const commandOpenRef = React.useRef(false)
  React.useEffect(() => {
    commandOpenRef.current = commandOpen
  }, [commandOpen])
  const openCommandPalette = React.useCallback(
    (trigger: "shortcut" | "button") => {
      if (!commandOpenRef.current) {
        reportTelemetryEvent("command_palette_used", { trigger })
        fireFirstWorkspaceAction(userId, "palette")
      }
      setCommandOpen(true)
    },
    [],
  )
  // Web analytics: one normalized pageview per route change.
  React.useEffect(() => {
    reportRouteView(location.pathname)
  }, [location.pathname])
  const [moreOpen, setMoreOpen] = React.useState(false)
  const [, forceInstallCheck] = React.useReducer((n: number) => n + 1, 0)
  React.useEffect(() => onInstallAvailabilityChange(forceInstallCheck), [])
  const canInstallApp = canNativePrompt()
  const showIosInstallHint = shouldShowIosInstallHint()

  const activeItemId =
    location.pathname === "/today" || location.pathname === "/overview"
      ? "today"
      : location.pathname.startsWith("/calendar")
        ? "calendar"
        : location.pathname.startsWith("/team")
          ? "team"
          : location.pathname.startsWith("/profile") || location.pathname.startsWith("/settings")
            ? "profile"
            : "patients"

  const isMac = React.useMemo(
    () =>
      typeof navigator !== "undefined" &&
      /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent),
    [],
  )
  const shortcutLabel = isMac ? "⌘K" : "Ctrl+K"

  const sidebarCollapsedRef = React.useRef(sidebarCollapsed)
  React.useEffect(() => {
    sidebarCollapsedRef.current = sidebarCollapsed
  }, [sidebarCollapsed])

  // Global shortcuts via tinykeys ($mod = Cmd on macOS, Ctrl elsewhere):
  // Cmd/Ctrl+K palette, Cmd/Ctrl+\ sidebar toggle. Modifier combos never
  // interfere with text entry or composition.
  React.useEffect(() => {
    const toggleSidebar = () => {
      const next = !sidebarCollapsedRef.current
      setSidebarCollapsed(next)
      writeStoredSidebarCollapsed(next)
    }
    const unsubscribeKeys = tinykeys(window, {
      "$mod+k": (e) => {
        if (e.repeat) return
        e.preventDefault()
        if (!commandOpenRef.current) {
          reportTelemetryEvent("command_palette_used", { trigger: "shortcut" })
          fireFirstWorkspaceAction(userId, "palette")
        }
        setCommandOpen((prev) => !prev)
      },
      "$mod+\\": (e) => {
        if (e.repeat) return
        e.preventDefault()
        toggleSidebar()
      },
    })
    const onToggleEvent = () => toggleSidebar()
    const onOpenPaletteEvent = () => openCommandPalette("button")
    window.addEventListener("dentallife:toggle-sidebar", onToggleEvent)
    window.addEventListener("dentallife:open-command-palette", onOpenPaletteEvent)
    return () => {
      unsubscribeKeys()
      window.removeEventListener("dentallife:toggle-sidebar", onToggleEvent)
      window.removeEventListener("dentallife:open-command-palette", onOpenPaletteEvent)
    }
  }, [])

  // Scroll ownership (13.4): remember the content scroller's position per
  // pathname in memory only; restore it on Back/Forward (POP) navigation.
  React.useEffect(() => {
    const wrapper = shellWrapperRef.current
    if (!wrapper) return
    const scroller = wrapper.querySelector<HTMLElement>(
      "section .app-shell-scroll",
    )
    if (!scroller) return

    const onScroll = () => {
      scrollPositionsRef.current[location.pathname] = scroller.scrollTop
    }

    scroller.addEventListener("scroll", onScroll, { passive: true })
    return () => scroller.removeEventListener("scroll", onScroll)
  }, [location.pathname])

  React.useLayoutEffect(() => {
    const wrapper = shellWrapperRef.current
    if (!wrapper) return
    const scroller = wrapper.querySelector<HTMLElement>(
      "section .app-shell-scroll",
    )
    if (!scroller) return

    if (navigationType === "POP") {
      const saved = scrollPositionsRef.current[location.pathname]
      scroller.scrollTop = saved ?? 0
    } else {
      scroller.scrollTop = 0
    }
  }, [location.pathname, navigationType])

  const openPatientSearch = React.useCallback(
    () => openCommandPalette("button"),
    [openCommandPalette],
  )
  const handleReplayTour = React.useCallback(() => {
    requestTourReplay(userId)
    const target =
      workspacePrefs.landingPage === "patients" &&
      hasCapability(userRole, "patients.view")
        ? "/patients"
        : workspacePrefs.landingPage === "calendar" &&
            hasCapability(userRole, "appointments.view")
          ? "/calendar"
          : "/today"
    navigate(target)
  }, [userId, workspacePrefs.landingPage, userRole, navigate])
  const contextValue = React.useMemo(
    () => ({ setConfig: setHeaderConfig, openPatientSearch }),
    [openPatientSearch],
  )

  const prefetchedRef = React.useRef(new Set<string>())
  const handleNavIntent = (e: React.PointerEvent | React.FocusEvent) => {
    // First intent anywhere in the shell also warms the passkey gate
    // chunk (it renders on the ready branch; hover intent hides the
    // fetch latency the same way route prefetch does for nav).
    prefetchPasskeyGate()
    const navId = (e.target as HTMLElement).closest<HTMLElement>("[data-nav-id]")?.dataset.navId
    if (!navId || prefetchedRef.current.has(navId)) return
    prefetchedRef.current.add(navId)
    prefetchRouteChunk(navId)
  }
  const roleLabel = userRole === "super_admin" ? "Super Admin" : userRole === "admin" ? "Admin" : "Staff"

  return (
    <ShellHeaderProvider value={contextValue}>
      <div
        ref={shellWrapperRef}
        onPointerOver={handleNavIntent}
        onFocusCapture={handleNavIntent}
        className="h-dvh @container/app-shell"
      >
        <AppShell
          contentKey={location.pathname}
          brand={{
            name: "DentalLife",
            description: "Dental Clinic",
            logo: (
              <img
                src="/brand-assets/logo-no-bg.webp"
                alt="DentalLife"
                width={36}
                height={36}
                className="size-9 shrink-0 rounded-[10px] object-contain"
              />
            ),
          }}
          navigation={navigation}
          activeItemId={activeItemId}
          linkComponent={ShellRouterLink}
          defaultSidebarWidth={defaultSidebarWidth}
          sidebarCollapsed={sidebarCollapsed}
          sidebarHoverExpand={hoverExpand}
          sidebarSearch={({ collapsed: searchCollapsed, setHoverSuspended }) => (
            <QuickActionsMenu
              collapsed={searchCollapsed}
              setHoverSuspended={setHoverSuspended}
              canRegister={hasCapability(userRole, "patients.manage")}
              canBook={hasCapability(userRole, "appointments.view")}
              canInvite={hasCapability(userRole, "team.manage")}
              pathname={location.pathname}
              shortcutLabel={shortcutLabel}
              onNavigate={(path) => navigate(path)}
              onOpenPalette={() => {
                window.dispatchEvent(new CustomEvent("dentallife:open-command-palette"))
              }}
            />
          )}
          onSidebarCollapsedChange={(collapsed) => {
            setSidebarCollapsed(collapsed)
            writeStoredSidebarCollapsed(collapsed)
          }}
          onSidebarWidthChange={writeStoredSidebarWidth}
          title={headerConfig.title}
          breadcrumbs={headerConfig.breadcrumbs}
          headingLevel={1}
          headerActions={headerConfig.headerActions}
          filters={headerConfig.filters}
          toolbarActions={headerConfig.toolbarActions}
          headerSearch={headerConfig.headerSearch ?? (
            <button
              type="button"
              onClick={openPatientSearch}
              data-onboarding-target="workspace.command-palette"
              aria-label="Search patients, appointments, or commands"
              aria-keyshortcuts="Meta+K Control+K"
              className="group flex h-10 w-full max-w-[620px] items-center gap-2.5 rounded-xl border border-border-subtle bg-surface px-3.5 text-left shadow-elev-1 transition-[border-color,background-color,box-shadow,transform] duration-[var(--motion-hover)] ease-[var(--ease-out)] hover:border-border-strong hover:shadow-elev-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.995] motion-reduce:active:scale-100"
            >
              <Search
                className="size-[18px] shrink-0 text-text-muted transition-colors duration-150 group-hover:text-primary-hover"
                strokeWidth={2.2}
                aria-hidden="true"
              />
              <span className="min-w-0 flex-1 truncate text-sm text-text-muted">
                Search patients, appointments, or commands…
              </span>
              <Kbd className="hidden shrink-0 border border-border-subtle bg-surface text-[11px] shadow-[0_1px_0_0_var(--color-border-subtle),0_1px_2px_rgb(17_24_39/0.06)] sm:inline-flex">
                {shortcutLabel}
              </Kbd>
            </button>
          )}
          onHeaderSearch={headerConfig.headerSearch ? undefined : openPatientSearch}
          sidebarFooter={({ collapsed, setHoverSuspended }) => (
            <>
              {collapsed ? (
                <button
                  type="button"
                  onClick={() => {
                    playSelectSound()
                    openFeedback()
                  }}
                  aria-label="Give feedback"
                  title="Give feedback"
                  className="group mx-auto mb-2 flex size-10 items-center justify-center rounded-lg text-text-muted transition-[background-color,color,transform] duration-[var(--motion-press)] ease-[var(--ease-out)] hover:bg-hover-subtle hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-95 motion-safe:hover:scale-105"
                >
                  <MessageCircleHeart
                    aria-hidden="true"
                    className="size-5 transition-transform duration-[var(--motion-press)] ease-[var(--ease-out)] motion-safe:group-hover:scale-110"
                  />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    playSelectSound()
                    openFeedback()
                  }}
                  className="group mb-2 flex min-h-10 w-full items-center gap-2 rounded-lg px-2 text-sm font-medium text-text-muted transition-[background-color,color,transform] duration-[var(--motion-press)] ease-[var(--ease-out)] hover:bg-hover-subtle hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.98]"
                >
                  <MessageCircleHeart
                    aria-hidden="true"
                    className="size-4 shrink-0 transition-transform duration-[var(--motion-press)] ease-[var(--ease-out)] motion-safe:group-hover:scale-125"
                  />
                  Got feedback?
                </button>
              )}
              <SidebarAccountFooter
                collapsed={collapsed}
                setHoverSuspended={setHoverSuspended}
                userName={userName}
                userEmail={userEmail}
                roleLabel={roleLabel}
                avatarUrl={avatarUrl}
                avatarSeed={avatarSeed}
                userId={userId}
                initials={accountInitials}
                canAdmin={canManageSettings}
                isProfileActive={location.pathname.startsWith("/profile")}
                onSignOut={onSignOut}
                onNavigate={(path) => navigate(path)}
              />
            </>
          )}
        >
          <ConnectivityBanner />
          <Outlet />
        </AppShell>
        {!/^\/patients\/(?:new|[^/]+(?:\/edit)?)\/?$/.test(location.pathname) && (
          <div
            className="fixed inset-x-0 bottom-0 z-[var(--z-bottomnav)] border-t border-(--shell-border) bg-(--shell-sidebar) @2xl/app-shell:hidden"
            style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
          >
            <MobileBottomNav
              pathname={location.pathname}
              canViewTeam={canViewTeam}
              canManageSettings={canManageSettings}
              onMore={() => setMoreOpen(true)}
              onSearch={openPatientSearch}
            />
          </div>
        )}
      </div>

      <Dialog open={moreOpen} onOpenChange={setMoreOpen}>
        <DialogContent mobileSheet aria-describedby={undefined}>
          <DialogHeader className="sr-only">
            <DialogTitle>More</DialogTitle>
          </DialogHeader>
          <div className="flex items-center gap-3 px-1 pt-1 pb-3">
            {avatarUrl ? (
              <Avatar className="size-11 shrink-0">
                <AvatarImage src={avatarUrl} alt="" />
                <AvatarFallback className="bg-primary-soft text-sm font-semibold text-primary-hover">
                  {accountInitials}
                </AvatarFallback>
              </Avatar>
            ) : (
              <DicebearAvatar
                seed={avatarSeed}
                id={userId}
                name={userName ?? undefined}
                className="size-11 shrink-0"
              />
            )}
            <div className="min-w-0">
              <p className="truncate text-base font-semibold">{userName ?? "Your account"}</p>
              <p className="truncate text-sm text-text-muted">
                {userDesignation ? `${userDesignation} · ${roleLabel}` : roleLabel}
              </p>
            </div>
          </div>
          <nav aria-label="More destinations" className="flex flex-col">
            {[
              {
                label: "My profile",
                href: "/profile",
                icon: User,
                tint: "bg-primary-soft text-primary-hover",
              },
              ...(canViewTeam
                ? [
                    {
                      label: "Team & Access",
                      href: "/team",
                      icon: ShieldCheck,
                      tint: "bg-cat-violet-soft text-cat-violet",
                    },
                  ]
                : []),
              ...(canManageSettings
                ? [
                    {
                      label: "Clinic administration",
                      href: "/profile?tab=administration",
                      icon: Building2,
                      tint: "bg-cat-violet-soft text-cat-violet",
                    },
                  ]
                : []),
              {
                label: "Appearance & preferences",
                href: "/profile?tab=preferences",
                icon: Palette,
                tint: "bg-cat-teal-soft text-cat-teal",
              },
            ].map((item) => (
              <Link
                key={item.href + item.label}
                to={item.href}
                onClick={() => {
                  haptic("selection")
                  setMoreOpen(false)
                }}
                className="flex min-h-12 items-center gap-3 rounded-lg px-2 py-2 text-left text-base font-medium outline-none transition-colors duration-150 hover:bg-hover-subtle focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.99]"
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "flex size-9 shrink-0 items-center justify-center rounded-lg",
                    item.tint,
                  )}
                >
                  <item.icon className="size-[18px]" />
                </span>
                <span className="min-w-0 flex-1">{item.label}</span>
                <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-text-muted" />
              </Link>
            ))}
            {canInstallApp && (
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false)
                  void promptInstall()
                }}
                className="flex min-h-12 w-full items-center gap-3 rounded-lg px-2 py-2 text-left text-base font-medium outline-none transition-colors duration-150 hover:bg-hover-subtle focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.99]"
              >
                <span
                  aria-hidden="true"
                  className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-surface-low text-text-muted"
                >
                  <Download className="size-[18px]" />
                </span>
                <span className="flex-1">Install DentalLife</span>
                <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-text-muted" />
              </button>
            )}
            {showIosInstallHint && (
              <Link
                to="/profile"
                onClick={() => {
                  setMoreOpen(false)
                  dismissInstallPrompt()
                }}
                className="flex min-h-12 w-full items-center gap-3 rounded-lg px-2 py-2 text-left text-base font-medium outline-none transition-colors duration-150 hover:bg-hover-subtle focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.99]"
              >
                <span
                  aria-hidden="true"
                  className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-surface-low text-text-muted"
                >
                  <Download className="size-[18px]" />
                </span>
                <span className="flex-1">Install DentalLife</span>
                <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-text-muted" />
              </Link>
            )}
            <button
              type="button"
              onClick={() => {
                setMoreOpen(false)
                openFeedback()
              }}
              className="flex min-h-12 w-full items-center gap-3 rounded-lg px-2 py-2 text-left text-base font-medium outline-none transition-colors duration-150 hover:bg-hover-subtle focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.99]"
            >
              <span
                aria-hidden="true"
                className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary-hover"
              >
                <MessageCircleHeart className="size-[18px]" />
              </span>
              <span className="flex-1">Give feedback</span>
              <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-text-muted" />
            </button>
            <div className="mt-2 border-t border-border-subtle pt-2">
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false)
                  onSignOut()
                }}
                className="flex min-h-12 w-full items-center gap-3 rounded-lg px-2 py-2 text-left text-base font-medium text-(--shell-danger) outline-none transition-colors duration-150 hover:bg-hover-subtle focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.99]"
              >
                <span
                  aria-hidden="true"
                  className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-danger-soft text-danger-text"
                >
                  <LogOut className="size-[18px]" />
                </span>
                <span className="flex-1">Sign out</span>
              </button>
            </div>
          </nav>
        </DialogContent>
      </Dialog>

      <PatientCommandPalette
        open={commandOpen}
        onOpenChange={setCommandOpen}
        onReplayTour={handleReplayTour}
      />
      <FeedbackDialog
        open={feedbackOpen}
        onOpenChange={handleFeedbackOpenChange}
        initialCategory={feedbackInitialCategory}
      />
      <TourHost />
    </ShellHeaderProvider>
  )
}

/**
 * Touch-first bottom navigation (Pass III): Today / Patients / Search /
 * Calendar / More as one compact 64px bar. Search is an action (opens
 * the command palette sheet), not a route; the other four share the
 * animated accent pill. The bar is rendered inside the fixed shell
 * stack in ShellLayout (safe-area padding lives there) and hidden on
 * patient-record form routes so it never competes with the save bar.
 */
function MobileBottomNav({
  pathname,
  onMore,
  onSearch,
}: {
  pathname: string
  canViewTeam: boolean
  canManageSettings: boolean
  onMore: () => void
  onSearch: () => void
}) {
  if (/^\/patients\/(?:new|[^/]+(?:\/edit)?)\/?$/.test(pathname)) return null
  const destinations = buildNavigation(false)[0].items
    .filter((item) => item.id === "today" || item.id === "patients" || item.id === "calendar")
    .map((item) => ({
      id: item.id,
      label: item.label,
      href: item.href ?? "/today",
      icon: item.icon ?? LayoutDashboard,
      active:
        item.id === "today"
          ? pathname === "/today" || pathname === "/overview"
          : item.id === "patients"
            ? pathname === "/patients"
            : pathname.startsWith("/calendar"),
    }))
  const moreActive =
    pathname.startsWith("/profile") ||
    pathname.startsWith("/team") ||
    pathname.startsWith("/settings")

  type NavEntry =
    | { kind: "link"; id: string; label: string; href: string; icon: React.ElementType; active: boolean }
    | { kind: "search" | "more"; id: string; label: string; icon: React.ElementType; active: boolean }

  const entries: NavEntry[] = [
    ...destinations.slice(0, 2).map((d) => ({ kind: "link" as const, ...d })),
    { kind: "search", id: "search", label: "Search", icon: Search, active: false },
    ...destinations.slice(2).map((d) => ({ kind: "link" as const, ...d })),
    { kind: "more", id: "more", label: "More", icon: Ellipsis, active: moreActive },
  ]

  const itemClass = (active: boolean) =>
    cn(
      "flex h-16 flex-col items-center justify-center gap-1 px-1 text-xs leading-4 font-medium tracking-[0.01em] outline-none transition-[color,transform] duration-[var(--motion-press)] ease-[var(--ease-out)] active:scale-[0.97] active:duration-[var(--motion-ack)] motion-reduce:active:scale-100 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-(--shell-ring)",
      active
        ? "text-(--shell-accent)"
        : "text-(--shell-text-muted) hover:text-(--shell-foreground)",
    )

  return (
    <nav aria-label="Primary" className="@2xl/app-shell:hidden">
      <div className="mx-auto grid max-w-lg grid-cols-5">
        {entries.map((entry) => {
          const Icon = entry.icon
          if (entry.kind === "search") {
            return (
              <button
                key="search"
                type="button"
                data-onboarding-target="workspace.command-palette"
                onClick={() => {
                  haptic("selection")
                  onSearch()
                }}
                aria-label="Search patients, appointments, or commands"
                aria-haspopup="dialog"
                className={itemClass(false)}
              >
                <span className="flex size-9 items-center justify-center rounded-full bg-(--shell-accent-soft) text-(--shell-accent)">
                  <Icon aria-hidden="true" className="size-[22px]" />
                </span>
                {entry.label}
              </button>
            )
          }
          const inner = (
            <>
              <span className="relative flex items-center justify-center rounded-full px-3 py-0.5">
                {entry.active && (
                  <motion.span
                    layoutId="mobile-nav-pill"
                    transition={springs.responsive}
                    aria-hidden="true"
                    className="absolute inset-0 rounded-full bg-(--shell-accent-soft)"
                  />
                )}
                <Icon aria-hidden="true" className="relative size-[22px]" />
              </span>
              {entry.label}
            </>
          )
          if (entry.kind === "more") {
            return (
              <button
                key="more"
                type="button"
                data-onboarding-target="navigation.profile"
                onClick={() => {
                  haptic("selection")
                  onMore()
                }}
                aria-haspopup="dialog"
                aria-current={entry.active ? "page" : undefined}
                className={itemClass(entry.active)}
              >
                {inner}
              </button>
            )
          }
          return (
            <Link
              key={entry.id}
              to={entry.kind === "link" ? entry.href : "/today"}
              data-onboarding-target={ONBOARDING_NAV_TARGETS[entry.id]}
              aria-current={entry.active ? "page" : undefined}
              onClick={() => haptic("selection")}
              className={itemClass(entry.active)}
            >
              {inner}
            </Link>
          )
        })}
      </div>
    </nav>
  )
}
