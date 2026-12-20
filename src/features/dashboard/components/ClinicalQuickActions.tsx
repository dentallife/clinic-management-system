import { Link } from "react-router"
import { ArrowRight, CalendarPlus, Stethoscope, UserPlus } from "lucide-react"
import { cn } from "@/shared/lib/utils"

/**
 * Compact clinical action bar: the three essential workflows as equally
 * weighted tiles. Patient search lives in the global header / command
 * palette, so no duplicate search field appears here.
 */
export function ClinicalQuickActions({
  showNewPatient,
  showNewAppointment,
  showNewVisit,
  onNewAppointment,
  onNewVisit,
  className,
}: {
  showNewPatient: boolean
  showNewAppointment: boolean
  showNewVisit: boolean
  onNewAppointment: () => void
  onNewVisit: () => void
  className?: string
}) {
  // Mobile-first: stacked horizontal rows below @sm (labels fit at
  // 320px), three icon-over-label tiles from @sm, and the horizontal
  // desktop tile with description and arrow from @lg.
  const tileClass =
    "group flex min-h-16 w-full flex-row items-center gap-3 rounded-xl px-3.5 py-3 text-left transition-[background-color,border-color,transform] duration-150 ease-[var(--ease-out)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 active:scale-[0.97] motion-reduce:active:scale-100 @sm:min-h-[80px] @sm:flex-col @sm:justify-center @sm:gap-1.5 @sm:px-2 @sm:text-center @lg:min-h-[72px] @lg:flex-row @lg:justify-start @lg:gap-3.5 @lg:px-4 @lg:py-3.5 @lg:text-left"

  const arrow = (accentClass?: string) => (
    <ArrowRight
      aria-hidden="true"
      className={cn(
        "ml-auto hidden size-4 shrink-0 opacity-40 transition-[transform,opacity] duration-150 ease-[var(--ease-out)] motion-safe:group-hover:translate-x-[3px] group-hover:opacity-100 @lg:block",
        accentClass,
      )}
    />
  )

  const iconBox =
    "flex size-10 shrink-0 items-center justify-center rounded-lg transition-transform duration-150 ease-[var(--ease-out)] motion-safe:group-hover:-translate-y-px"

  return (
    <section aria-label="Quick actions" className={cn("grid grid-cols-1 gap-2.5 @sm:grid-cols-3 @lg:gap-3", className)}>
      {showNewPatient && (
        <Link
          to="/patients/new"
          className={cn(
            tileClass,
            "border border-primary/30 bg-primary-soft/60 text-foreground hover:border-primary/50 hover:bg-primary-soft dark:border-primary/25 dark:bg-primary-soft/40",
          )}
        >
          <span className={cn(iconBox, "bg-primary text-on-primary")}>
            <UserPlus aria-hidden="true" className="size-5" />
          </span>
          <span className="w-full min-w-0 @sm:text-center @lg:w-auto @lg:text-left">
            <span className="block max-w-full truncate text-sm font-semibold leading-5 text-primary-hover @sm:text-[13px] @sm:leading-4 @lg:text-sm @lg:leading-5">
              New patient
            </span>
            <span className="block truncate text-xs leading-4 text-text-muted @sm:hidden @lg:block">
              Register a patient.
            </span>
          </span>
          {arrow("text-primary-hover")}
        </Link>
      )}

      {showNewAppointment && (
        <button
          type="button"
          onClick={onNewAppointment}
          className={cn(
            tileClass,
            "border border-border bg-surface text-foreground hover:border-cat-violet/60 hover:bg-hover-subtle dark:hover:border-cat-violet/40",
          )}
        >
          <span className={cn(iconBox, "bg-cat-violet-soft text-cat-violet")}>
            <CalendarPlus aria-hidden="true" className="size-5" />
          </span>
          <span className="w-full min-w-0 @sm:text-center @lg:w-auto @lg:text-left">
            <span className="block max-w-full truncate text-sm font-medium leading-5 transition-colors duration-150 group-hover:text-cat-violet @sm:text-[13px] @sm:leading-4 @lg:text-sm @lg:leading-5">
              <span className="hidden @sm:inline @lg:hidden">Appointment</span>
              <span className="inline @sm:hidden @lg:inline">New appointment</span>
            </span>
            <span className="block truncate text-xs leading-4 text-text-muted @sm:hidden @lg:block">
              Schedule a consultation.
            </span>
          </span>
          {arrow("text-cat-violet")}
        </button>
      )}

      {showNewVisit && (
        <button
          type="button"
          onClick={onNewVisit}
          className={cn(
            tileClass,
            "border border-border bg-surface text-foreground hover:border-cat-teal/50 hover:bg-hover-subtle",
          )}
        >
          <span className={cn(iconBox, "bg-cat-teal-soft text-cat-teal")}>
            <Stethoscope aria-hidden="true" className="size-5" />
          </span>
          <span className="w-full min-w-0 @sm:text-center @lg:w-auto @lg:text-left">
            <span className="block max-w-full truncate text-sm font-medium leading-5 transition-colors duration-150 group-hover:text-cat-teal @sm:text-[13px] @sm:leading-4 @lg:text-sm @lg:leading-5">
              New visit
            </span>
            <span className="block truncate text-xs leading-4 text-text-muted @sm:hidden @lg:block">
              Record a walk-in or consultation.
            </span>
          </span>
          {arrow("text-cat-teal")}
        </button>
      )}
    </section>
  )
}
