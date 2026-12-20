import { currentIsoTimestamp } from "@/shared/lib/date"
import * as React from "react"
import { DicebearAvatar } from "@/shared/ui/primitives/dicebear-avatar"
import { Skeleton } from "@/shared/ui/primitives/skeleton"
import { EmptyState } from "@/shared/ui/composites/empty-state"
import { Link, useParams, useSearchParams } from "react-router"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  CalendarDays,
  CalendarPlus,
  Check,
  ChevronDown,
  ChevronRight,
  TriangleAlert,
  ClipboardList,
  Copy,
  Droplets,
  Download,
  Ellipsis,
  FolderOpen,
  History,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Stethoscope,
} from "lucide-react"
import { useAuth, hasCapability } from "@/features/auth"
import {
  AppointmentDialog,
  AppointmentResolveDialog,
  listAppointmentsForPatient,
  transitionAppointmentStatus,
  type AppointmentStatus,
  type NormalizedAppointment,
} from "@/features/appointments"
import { ClinicalVisitDialog } from "@/features/clinical-records"
import {
  loadPatientAmendments,
  loadPatientVisitRecords,
  visitsKeys,
  visitsPolicy,
  type VisitRecord,
  type VisitRevision,
} from "@/features/clinical-records"
import {
  FilePreviewDialog,
  SavedPatientFileRow,
  buildPreviewItems,
  downloadAllPatientFiles,
  loadPatientFiles,
  previewIndexForSaved,
} from "@/features/patient-files"
import { listPatientTreatments } from "@/features/treatments"
import { hasTamilScript } from "@/shared/lib/text"
import { ANONYMOUS_IDENTITY } from "@/shared/lib/query-identity"
import {
  formatDateIN,
  formatKolkataDateTime,
  getTodayInKolkata,
  isoToKolkataParts,
} from "@/shared/lib/date"
import { notifyError, notifySuccess } from "@/shared/lib/toast"
import { Badge } from "@/shared/ui/primitives/badge"
import { Input } from "@/shared/ui/primitives/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/ui/primitives/select"
import { Button } from "@/shared/ui/primitives/button"
import { ConfirmDialog } from "@/shared/ui/composites/confirm-dialog"
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/shared/ui/composites"
import { useShellHeader } from "@/shared/ui/shell"
import { motion } from "motion/react"
import { springs } from "@/shared/lib/motion"
import { haptic } from "@/shared/lib/haptics"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/primitives/dialog"
import { recordRecentPatient } from "../api/patient-search"
import { loadPatient, setPatientArchived, type PatientRow } from "../api/patients"
import { patientsKeys, patientRecordPolicy } from "../api/query-keys"
import { patientAgeLabel } from "../model/demographics"

function Section({
  title,
  count,
  children,
  id,
  action,
}: {
  title: string
  count?: number
  children: React.ReactNode
  id?: string
  action?: React.ReactNode
}) {
  return (
    <section
      id={id}
      className="scroll-mt-24 rounded-xl border border-border bg-surface p-4 shadow-elev-1 sm:p-5"
    >
      <div className="flex items-baseline gap-2 border-b border-border pb-2.5">
        <h2 className="font-heading text-base font-semibold tracking-[-0.015em]">
          {title}
        </h2>
        {count !== undefined && (
          <span className="text-sm text-text-muted tabular-nums">{count}</span>
        )}
        {action && <div className="ml-auto self-center">{action}</div>}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  )
}

function SummaryCard({
  icon: Icon,
  iconClassName,
  label,
  value,
  sub,
  href,
  highlight = false,
}: {
  icon: React.ElementType
  iconClassName: string
  label: string
  value: string
  sub?: string
  href?: string
  highlight?: boolean
}) {
  const content = (
    <>
      <span
        aria-hidden="true"
        className={`flex size-8 shrink-0 items-center justify-center rounded-lg sm:size-9 ${iconClassName}`}
      >
        <Icon className="size-[18px]" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-xs leading-tight font-medium text-text-muted">{label}</span>
        <span
          title={value}
          className="mt-0.5 block break-words font-heading text-lg leading-6 font-semibold tracking-[-0.015em] tabular-nums sm:truncate"
        >
          {value}
        </span>
        {sub && (
          <span title={sub} className="block break-words text-[13px] text-text-muted sm:truncate">
            {sub}
          </span>
        )}
      </span>
    </>
  )
  const cls = `flex items-center gap-3 rounded-xl border p-3.5 text-left transition hover:border-border-strong hover:shadow-elev-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
    highlight
      ? "border-warning/50 bg-warning-soft/60"
      : "border-border bg-surface"
  }`
  return href ? (
    <a href={href} className={cls}>
      {content}
    </a>
  ) : (
    <div className={cls}>{content}</div>
  )
}

function DetailRow({
  label,
  value,
  href,
  copyValue,
}: {
  label: string
  value: string | null | undefined
  href?: string
  copyValue?: string
}) {
  const [copied, setCopied] = React.useState(false)
  if (!value) return null
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-border py-2.5 last:border-b-0">
      <dt className="shrink-0 text-sm text-text-muted">{label}</dt>
      <dd className="flex min-w-0 items-center gap-1 text-right text-sm font-medium">
        <span className="min-w-0 truncate tabular-nums">
          {href ? (
            <a href={href} className="underline-offset-4 hover:text-primary-hover hover:underline">
              {value}
            </a>
          ) : (
            value
          )}
        </span>
        {copyValue && (
          <button
            type="button"
            aria-label={`Copy ${label}`}
            title={`Copy ${label}`}
            className="shrink-0 rounded p-1 text-text-muted transition-colors hover:bg-hover-subtle hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onClick={() => {
              void navigator.clipboard?.writeText(copyValue).then(() => {
                setCopied(true)
                notifySuccess(`${label} copied.`)
                window.setTimeout(() => setCopied(false), 1600)
              })
            }}
          >
            {copied ? (
              <Check aria-hidden="true" className="size-3.5 text-success" />
            ) : (
              <Copy aria-hidden="true" className="size-3.5" />
            )}
          </button>
        )}
      </dd>
    </div>
  )
}

function VisitEntry({
  visit,
  amendments,
  defaultOpen = false,
  onHistoryOpen,
}: {
  visit: VisitRecord
  amendments: VisitRevision[]
  defaultOpen?: boolean
  onHistoryOpen?: () => void
}) {
  const [open, setOpen] = React.useState(defaultOpen)
  const headline = visit.diagnosis || visit.chief_complaint || "Clinical visit"
  const fields: [string, string | null][] = [
    ["Chief complaint", visit.chief_complaint],
    ["Clinical findings", visit.clinical_findings],
    ["Diagnosis", visit.diagnosis],
    ["Procedures performed", visit.procedures_performed],
    ["Clinical notes", visit.clinical_notes],
    ["Consent", visit.consent_details],
  ]
  const visible = fields.filter(
    ([label, value]) => value && !(label === "Diagnosis" && value === headline),
  )
  return (
    <li className="relative pb-8 pl-8 last:pb-0">
      <span
        aria-hidden="true"
        className={`absolute top-1.5 -left-[7px] size-[13px] rounded-full ring-2 ring-surface ${
          visit.amended_at ? "bg-warning" : "bg-cat-teal"
        }`}
      />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h3 className="font-heading text-base font-semibold tracking-[-0.015em]" lang={hasTamilScript(headline) ? "ta" : undefined}>{headline}</h3>
        {visit.finalized_at && <Badge variant="completed">Finalized</Badge>}
        {visit.amended_at && <Badge variant="checked-in">Amended</Badge>}
        {(visible.length > 0 || amendments.length > 0) && (
          <button
            type="button"
            onClick={() => {
              if (!open) onHistoryOpen?.()
              setOpen((v) => !v)
            }}
            aria-expanded={open}
            className="ml-auto inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-cat-teal transition-colors hover:bg-cat-teal-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {open ? "Hide details" : "Show details"}
            <ChevronDown
              aria-hidden="true"
              className={`size-3.5 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
            />
          </button>
        )}
      </div>
      <p className="mt-0.5 text-sm text-text-muted tabular-nums">
        {formatKolkataDateTime(visit.visited_at)}
      </p>
      {open && visible.length > 0 && (
        <dl className="mt-3 grid gap-x-6 gap-y-3 rounded-lg border border-border-subtle bg-surface-low/60 px-4 py-3 sm:grid-cols-2">
          {visible.map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs font-medium text-cat-teal">{label}</dt>
              <dd className="mt-0.5 text-sm whitespace-pre-wrap" lang={hasTamilScript(value ?? "") ? "ta" : undefined}>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {open && amendments.length > 0 && (
        <div className="mt-3 space-y-2">
          {[...amendments].reverse().map((amendment) => (
            <blockquote
              key={amendment.id}
              className="border-l-2 border-warning bg-warning-soft/60 py-2 pr-3 pl-3"
            >
              <p className="text-sm font-medium">
                Amendment {amendment.revision_number} ·{" "}
                <span className="font-normal text-text-muted tabular-nums">
                  {formatKolkataDateTime(amendment.amended_at)}
                </span>
              </p>
              <p className="mt-0.5 text-sm whitespace-pre-wrap" lang={hasTamilScript(amendment.amendment_reason) ? "ta" : undefined}>{amendment.amendment_reason}</p>
              {(amendment.previous_data.diagnosis || amendment.previous_data.chief_complaint) && (
                <p className="mt-1 text-xs text-text-muted" lang={hasTamilScript(amendment.previous_data.diagnosis ?? "") || hasTamilScript(amendment.previous_data.chief_complaint ?? "") ? "ta" : undefined}>
                  Previously:{" "}
                  {[amendment.previous_data.chief_complaint, amendment.previous_data.diagnosis]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              )}
            </blockquote>
          ))}
        </div>
      )}
    </li>
  )
}

function SectionSkeleton({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <div aria-busy="true">
      <span className="sr-only">{label}</span>
      <div aria-hidden="true">{children}</div>
    </div>
  )
}

function AppointmentsSectionSkeleton() {
  return (
    <SectionSkeleton label="Getting appointments ready…">
      <ul className="space-y-2">
        {/* Group heading row mirrors the real Upcoming/Past separators */}
        <li className="pt-1">
          <Skeleton className="h-4 w-20" />
        </li>
        {[0, 1].map((row) => (
          <li
            key={row}
            className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-border-subtle bg-surface-low/50 p-3"
          >
            <Skeleton className="h-12 w-14 shrink-0 rounded-lg" />
            <span className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-3.5 w-1/3" />
            </span>
            <Skeleton className="h-6 w-20 shrink-0 rounded-full" />
            <Skeleton className="h-8 w-24 shrink-0" />
          </li>
        ))}
      </ul>
    </SectionSkeleton>
  )
}

function VisitsTimelineSkeleton() {
  return (
    <SectionSkeleton label="Retrieving patient history…">
      <ol className="relative ml-1.5 border-l border-border">
        {[0, 1].map((row) => (
          <li key={row} className="relative pb-8 pl-8 last:pb-0">
            <Skeleton className="absolute top-1.5 -left-[7px] size-[13px] rounded-full" />
            <Skeleton className="h-5 w-48" />
            <Skeleton className="mt-2 h-4 w-36" />
            {row === 0 && <Skeleton className="mt-3 h-4 w-2/3" />}
          </li>
        ))}
      </ol>
    </SectionSkeleton>
  )
}

function TreatmentsSectionSkeleton() {
  return (
    <SectionSkeleton label="Getting treatments ready…">
      <ul className="space-y-2.5">
        {[0, 1].map((row) => (
          <li
            key={row}
            className="rounded-lg border border-border-subtle border-l-[3px] bg-surface-low/60 p-3.5"
          >
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-5 w-20 rounded-full" />
              <Skeleton className="ml-auto h-4 w-28" />
            </div>
            <div className="mt-2.5 space-y-2">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-4 w-1/2" />
            </div>
            <Skeleton className="mt-2.5 h-3.5 w-44" />
          </li>
        ))}
      </ul>
    </SectionSkeleton>
  )
}

function FilesSectionSkeleton() {
  return (
    <SectionSkeleton label="Retrieving clinical documents…">
      <div className="flex flex-wrap items-center gap-2">
        <Skeleton className="h-9 min-w-[180px] flex-1" />
        <Skeleton className="h-9 w-[150px]" />
        <Skeleton className="h-9 w-[150px]" />
      </div>
      <div className="mt-2 divide-y divide-border">
        {[0, 1, 2].map((row) => (
          <div key={row} className="flex items-center gap-3 py-3">
            <Skeleton className="size-10 shrink-0 rounded-lg" />
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-4 w-48" />
              <Skeleton className="h-3.5 w-32" />
            </div>
            <Skeleton className="hidden h-8 w-16 shrink-0 sm:block" />
          </div>
        ))}
      </div>
    </SectionSkeleton>
  )
}

function SummaryCardSkeleton() {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-border bg-surface p-3.5">
      <Skeleton className="size-8 shrink-0 rounded-lg sm:size-9" />
      {/* Heights mirror SummaryCard: label leading-tight, value mt-0.5
          leading-6, sub at text-[13px] line height. */}
      <div className="min-w-0 flex-1">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="mt-0.5 h-6 w-32" />
        <Skeleton className="h-5 w-20" />
      </div>
    </div>
  )
}

/** Full-page skeleton shown only while the patient query has no data yet. */
function PatientRecordSkeleton() {
  return (
    <div
      aria-busy="true"
      className="mx-auto flex w-full max-w-[1400px] flex-col px-4 py-5 sm:px-6"
    >
      <span className="sr-only">Loading patient record…</span>
      <div aria-hidden="true" className="flex flex-col">
        {/* Identity header */}
        <header className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4 shadow-elev-1 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-x-6 sm:gap-y-4 sm:p-5">
          <div className="flex min-w-0 items-center gap-3 sm:gap-4">
            <Skeleton className="size-14 shrink-0 rounded-2xl" />
            <div className="min-w-0 space-y-2.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <Skeleton className="h-7 w-56 max-w-full" />
                <Skeleton className="h-6 w-16 rounded-full" />
              </div>
              <Skeleton className="h-4 w-64 max-w-full" />
            </div>
          </div>
          <div className="hidden shrink-0 items-center gap-2 sm:flex">
            <Skeleton className="h-10 w-32" />
            <Skeleton className="h-10 w-40" />
            <Skeleton className="h-10 w-36" />
            <Skeleton className="size-10 shrink-0" />
          </div>
        </header>

        {/* Mobile quick-action strip (real: mt-3 grid-cols-4, min-h-[72px] tiles) */}
        <div className="mt-3 grid grid-cols-4 gap-2 sm:hidden">
          {[0, 1, 2, 3].map((tile) => (
            <div
              key={tile}
              className="flex min-h-[72px] flex-col items-center justify-center gap-1.5 rounded-xl border border-border bg-surface px-1 py-2.5"
            >
              <Skeleton className="size-11 rounded-full" />
              <Skeleton className="h-4 w-10" />
            </div>
          ))}
        </div>

        {/* Section navigation: real links are min-h-11 at every width */}
        <nav className="mt-3 flex gap-1 overflow-x-auto border-b border-border bg-surface px-4 sm:mt-4 sm:rounded-lg sm:border sm:px-1 sm:py-1 sm:shadow-elev-1">
          {[0, 1, 2, 3, 4].map((tab) => (
            <Skeleton key={tab} className="h-11 w-24 shrink-0 rounded-md" />
          ))}
        </nav>

        {/* Summary cards (desktop) / next-appointment band (mobile) */}
        <div className="mt-4 hidden grid-cols-2 gap-3 sm:grid lg:grid-cols-4">
          {[0, 1, 2, 3].map((card) => (
            <SummaryCardSkeleton key={card} />
          ))}
        </div>
        <div className="mt-4 flex flex-col gap-3 sm:hidden">
          <div className="flex items-center gap-3 rounded-xl border border-border bg-surface p-3.5">
            <Skeleton className="size-12 shrink-0 rounded-lg" />
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-3.5 w-1/2" />
            </div>
          </div>
        </div>

        <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(320px,380px)]">
          <div className="min-w-0 space-y-6">
            <Section title="Appointments">
              <AppointmentsSectionSkeleton />
            </Section>
            <Section title="Visits">
              <VisitsTimelineSkeleton />
            </Section>
            <Section title="Treatments">
              <TreatmentsSectionSkeleton />
            </Section>
            <Section title="Photos & documents">
              <FilesSectionSkeleton />
            </Section>
          </div>
          <Section title="Patient information">
            <dl>
              {[0, 1, 2, 3].map((row) => (
                <div
                  key={row}
                  className="flex items-baseline justify-between gap-4 border-b border-border py-2.5 last:border-b-0"
                >
                  <Skeleton className="h-4 w-20 shrink-0" />
                  <Skeleton className="h-4 w-28" />
                </div>
              ))}
            </dl>
          </Section>
        </div>
      </div>
    </div>
  )
}

/**
 * Read-oriented patient record (Phase 12.3, redesigned 13.x): identity
 * masthead with a ranked-figures glance strip, next-appointment band,
 * visit timeline with amendment history, treatments, and a sticky
 * details/files rail. Editing stays in the form at /patients/:id/edit.
 */
export function PatientRecordPage() {
  const { id } = useParams()
  const { state: authState } = useAuth()
  const queryClient = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()
  const [bookOpen, setBookOpen] = React.useState(false)
  const [historyRequested, setHistoryRequested] = React.useState(false)
  const [visitOpen, setVisitOpen] = React.useState(false)
  const [visitAppointment, setVisitAppointment] =
    React.useState<NormalizedAppointment | null>(null)
  const [resolveAppt, setResolveAppt] =
    React.useState<NormalizedAppointment | null>(null)
  const [resolving, setResolving] = React.useState(false)
  const [editingAppt, setEditingAppt] =
    React.useState<NormalizedAppointment | null>(null)
  const [showAllAppointments, setShowAllAppointments] = React.useState(false)
  const [docSearch, setDocSearch] = React.useState("")
  const [docFilter, setDocFilter] = React.useState("all")
  const [docSort, setDocSort] = React.useState("newest")
  const [downloadingAll, setDownloadingAll] = React.useState(false)
  const [downloadAllProgress, setDownloadAllProgress] = React.useState<number | null>(null)
  const [archiveOpen, setArchiveOpen] = React.useState(false)
  const [archiving, setArchiving] = React.useState(false)
  const [previewIndex, setPreviewIndex] = React.useState<number | null>(null)

  const identity = React.useMemo(
    () =>
      authState.status === "ready"
        ? { userId: authState.userId, role: authState.access.role }
        : ANONYMOUS_IDENTITY,
    [authState],
  )
  const canManage = authState.status === "ready" && hasCapability(authState.access.role, "patients.manage")
  const enabled = Boolean(id) && authState.status === "ready"
  const recordKey = patientsKeys.record(identity, id ?? "")

  const patientQuery = useQuery({
    queryKey: recordKey,
    queryFn: () => loadPatient(id as string),
    enabled,
    ...patientRecordPolicy,
  })
  const visitsQuery = useQuery({
    queryKey: visitsKeys.patient(identity, id ?? ""),
    queryFn: () => loadPatientVisitRecords(id as string),
    enabled,
    ...visitsPolicy,
  })
  // Amendment history loads only when a visit's details are first
  // expanded — most record opens never need the revision payload.
  const amendmentsQuery = useQuery({
    queryKey: [...recordKey, "amendments"],
    queryFn: () => loadPatientAmendments(id as string),
    enabled: enabled && historyRequested,
    ...patientRecordPolicy,
  })
  const appointmentsQuery = useQuery({
    queryKey: [...recordKey, "appointments"],
    queryFn: () => listAppointmentsForPatient(id as string),
    enabled,
    ...patientRecordPolicy,
  })
  const treatmentsQuery = useQuery({
    queryKey: [...recordKey, "treatments"],
    queryFn: () => listPatientTreatments(id as string),
    enabled,
    ...patientRecordPolicy,
  })
  const sessionsByTreatment = React.useMemo(
    () =>
      new Map(
        (treatmentsQuery.data ?? []).map((treatment) => [
          treatment.id,
          treatment.treatment_sessions ?? [],
        ]),
      ),
    [treatmentsQuery.data],
  )

  const filesQuery = useQuery({
    queryKey: [...recordKey, "files"],
    queryFn: () => loadPatientFiles(id as string),
    enabled,
    ...patientRecordPolicy,
  })

  const patient: PatientRow | undefined = patientQuery.data?.patient
  const registrationDate = patientQuery.data?.registrationDate
  const visits = visitsQuery.data ?? []
  const amendmentsByVisit = React.useMemo(() => {
    const map = new Map<string, VisitRevision[]>()
    for (const amendment of amendmentsQuery.data ?? []) {
      const list = map.get(amendment.visit_id) ?? []
      list.push(amendment)
      map.set(amendment.visit_id, list)
    }
    return map
  }, [amendmentsQuery.data])
  const appointments = appointmentsQuery.data ?? []
  const treatments = treatmentsQuery.data ?? []
  const savedFiles = React.useMemo(() => filesQuery.data ?? [], [filesQuery.data])
  // Summary strips derive from these queries; while any is still pending
  // they show skeletons instead of fabricated empty values.
  const subqueriesPending =
    appointmentsQuery.isPending ||
    visitsQuery.isPending ||
    treatmentsQuery.isPending ||
    filesQuery.isPending
  const previewItems = React.useMemo(() => buildPreviewItems(savedFiles, []), [savedFiles])
  const ageLabel = patient ? patientAgeLabel(patient, getTodayInKolkata()) : null
  const archived = Boolean(patient?.archived_at)

  const [isMobileRecord, setIsMobileRecord] = React.useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(max-width: 767px)").matches,
  )
  React.useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)")
    const onChange = () => setIsMobileRecord(mq.matches)
    mq.addEventListener("change", onChange)
    return () => mq.removeEventListener("change", onChange)
  }, [])
  const [activeTab, setActiveTab] = React.useState("patient-overview")
  const recordTabRefs = React.useRef(new Map<string, HTMLElement>())
  React.useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setActiveTab(entry.target.id)
        }
      },
      { rootMargin: "-30% 0px -60% 0px", threshold: 0 },
    )
    for (const id of ["patient-overview", "appointments", "visits", "treatments", "documents"]) {
      const el = document.getElementById(id)
      if (el) observer.observe(el)
    }
    return () => observer.disconnect()
  }, [patient?.id])
  React.useEffect(() => {
    recordTabRefs.current
      .get(activeTab)
      ?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" })
  }, [activeTab])
  const [moreSheetOpen, setMoreSheetOpen] = React.useState(false)
  const [callSheetOpen, setCallSheetOpen] = React.useState(false)

  const headerConfig = React.useMemo(
    () => ({
      title: isMobileRecord ? "Patient record" : (patient?.full_name ?? "Patient record"),
      breadcrumbs: [{ label: "Patients", href: "/patients" }],
    }),
    [isMobileRecord, patient?.full_name],
  )
  useShellHeader(headerConfig)

  // Session-scoped recent record for the Command Palette (in memory only).
  const recentUserId = authState.status === "ready" ? authState.userId : null
  React.useEffect(() => {
    if (patient && recentUserId) {
      recordRecentPatient(recentUserId, {
        id: patient.id,
        op_number: patient.op_number,
        full_name: patient.full_name,
        phone: patient.phone,
      })
    }
  }, [patient?.id, recentUserId]) // eslint-disable-line react-hooks/exhaustive-deps

  const [now] = React.useState(() => currentIsoTimestamp())
  const upcoming = appointments.filter(
    (a) => a.status === "scheduled" && a.start_at >= now,
  )
  const nextAppointment = upcoming.length > 0 ? upcoming[upcoming.length - 1] : undefined
  const pastAppointments = appointments.filter((a) => a !== nextAppointment)
  const activeTreatments = treatments.filter((t) => t.status !== "completed").length
  const activeTreatment =
    treatments.find((t) => t.status === "in_progress") ??
    treatments.find((t) => t.status !== "completed")
  const sortedTreatments = [...treatments].sort(
    (a, b) => Number(a.status === "completed") - Number(b.status === "completed"),
  )

  // Earliest still-scheduled appointment from before today — offered in
  // the New visit dialog as an optional, explicit association only.
  const unresolvedPastAppointment =
    [...appointments]
      .filter((a) => a.status === "scheduled" && a.start_at < now)
      .sort((a, b) => a.start_at.localeCompare(b.start_at))[0] ?? null
  const nextAppointmentParts = nextAppointment
    ? isoToKolkataParts(nextAppointment.start_at)
    : null
  const nextAppointmentMonthLabel = nextAppointmentParts
    ? new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", month: "short" }).format(
        new Date(
          Date.UTC(
            Number(nextAppointmentParts.date.slice(0, 4)),
            Number(nextAppointmentParts.date.slice(5, 7)) - 1,
            Number(nextAppointmentParts.date.slice(8)),
            12,
          ),
        ),
      )
    : ""
  const orderedAppointments = [
    ...(nextAppointment ? [nextAppointment] : []),
    ...pastAppointments,
  ]
  const visibleAppointments = showAllAppointments
    ? orderedAppointments
    : orderedAppointments.slice(0, 5)
  const appointmentGroups = [
    {
      label: "Upcoming",
      items: visibleAppointments
        .filter((a) => a.status === "scheduled" && a.start_at >= now)
        .sort((a, b) => a.start_at.localeCompare(b.start_at)),
    },
    {
      label: "Past",
      items: visibleAppointments
        .filter((a) => !(a.status === "scheduled" && a.start_at >= now))
        .sort((a, b) => b.start_at.localeCompare(a.start_at)),
    },
  ].filter((group) => group.items.length > 0)

  const handleResolveStatus = async (status: AppointmentStatus) => {
    if (!resolveAppt || resolving) return
    setResolving(true)
    try {
      const result = await transitionAppointmentStatus(resolveAppt, status)
      if (!result.ok) {
        notifyError(
          result.stale
            ? "Appointment changed elsewhere. Reload to see the latest details."
            : "Could not update this appointment.",
          result.stale ? undefined : { description: result.message },
        )
        void queryClient.invalidateQueries({
          queryKey: [...recordKey, "appointments"],
        })
        return
      }
      notifySuccess(
        status === "completed"
          ? "Appointment completed without a visit."
          : status === "no_show"
            ? "Appointment marked no-show."
            : "Appointment cancelled.",
      )
      setResolveAppt(null)
      void queryClient.invalidateQueries({
        queryKey: [...recordKey, "appointments"],
      })
    } catch {
      notifyError("Could not update this appointment. Check your connection and try again.")
    } finally {
      setResolving(false)
    }
  }

  const finalizedFiles = savedFiles.filter((f) => f.upload_status === "finalized")
  const filteredDocuments = savedFiles
    .filter((file) => {
      if (docFilter === "photos" && !(file.mime_type.startsWith("image/") && file.upload_status !== "archived")) return false
      if (docFilter === "documents" && !(file.mime_type === "application/pdf" && file.upload_status !== "archived")) return false
      if (docFilter === "archived" && file.upload_status !== "archived") return false
      const q = docSearch.trim().toLowerCase()
      return !q || file.original_file_name.toLowerCase().includes(q)
    })
    .sort((a, b) => {
      if (docSort === "oldest") return (a.created_at ?? "").localeCompare(b.created_at ?? "")
      if (docSort === "name") return a.original_file_name.localeCompare(b.original_file_name)
      return (b.created_at ?? "").localeCompare(a.created_at ?? "")
    })

  const handleDownloadAll = async () => {
    if (downloadingAll || finalizedFiles.length === 0) return
    setDownloadingAll(true)
    setDownloadAllProgress(0)
    try {
      await downloadAllPatientFiles(
        savedFiles,
        `${patient?.full_name ?? "Patient"} files`,
        setDownloadAllProgress,
      )
      notifySuccess("All files downloaded as a ZIP.")
    } catch {
      notifyError("Could not download all files. Try downloading them individually.")
    } finally {
      setDownloadingAll(false)
      setDownloadAllProgress(null)
    }
  }

  const handleArchiveToggle = async () => {
    if (!patient || archiving) return
    setArchiving(true)
    try {
      const outcome = await setPatientArchived({
        patientId: patient.id,
        expectedRevision: patient.revision,
        archived: !archived,
      })
      if (outcome.outcome === "ok") {
        notifySuccess(archived ? "Patient restored." : "Patient archived.")
        setArchiveOpen(false)
        void queryClient.invalidateQueries({ queryKey: recordKey, exact: true })
      } else if (outcome.outcome === "conflict") {
        notifyError("This record changed elsewhere. Reload to see the latest version.")
        void queryClient.invalidateQueries({ queryKey: recordKey, exact: true })
      } else {
        notifyError("Could not update the patient. Try again.")
      }
    } catch {
      notifyError("Could not update the patient. Check your connection and try again.")
    } finally {
      setArchiving(false)
    }
  }

  const openVisit = React.useCallback(
    (appointment: NormalizedAppointment | null = null) => {
      if (!patient || archived) return
      setVisitAppointment(appointment)
      setVisitOpen(true)
    },
    [patient, archived],
  )

  // New-patient handoff (Phase 13.8): registration lands here with
  // ?startVisit=1 so the consultation can be recorded immediately.
  const autoStartVisitRef = React.useRef(false)
  React.useEffect(() => {
    if (
      autoStartVisitRef.current ||
      !patient ||
      archived ||
      !canManage ||
      searchParams.get("startVisit") !== "1"
    ) {
      return
    }
    autoStartVisitRef.current = true
    setSearchParams({}, { replace: true })
    openVisit(null)
  }, [patient, archived, canManage, searchParams, setSearchParams, openVisit])

  // Command Palette "Start visit" for the current patient (Phase 13.8).
  React.useEffect(() => {
    const onStartVisitEvent = (event: Event) => {
      const detail = (event as CustomEvent<{ patientId?: string }>).detail
      if (!patient || detail?.patientId !== patient.id) return
      openVisit(null)
    }
    window.addEventListener("dentallife:start-visit", onStartVisitEvent)
    return () => window.removeEventListener("dentallife:start-visit", onStartVisitEvent)
  }, [patient, openVisit])

  if (patientQuery.isPending) {
    return <PatientRecordSkeleton />
  }
  if (patientQuery.isError || !patient) {
    return (
      <div className="px-4 py-10">
        <p className="text-sm text-danger-text" role="alert">
          Could not load this patient. They may not exist or you may not have access.
        </p>
        <Button asChild variant="outline" className="mt-4">
          <Link to="/patients">
            <ArrowLeft data-icon="inline-start" aria-hidden="true" />
            Back to patients
          </Link>
        </Button>
      </div>
    )
  }

  return (
    <div id="patient-overview" className="animate-in fade-in-0 mx-auto flex w-full max-w-[1400px] flex-col scroll-mt-24 px-4 py-5 duration-300 sm:px-6">
      <header className="order-1 flex flex-col gap-3 rounded-xl border border-border bg-surface p-4 shadow-elev-1 sm:order-none sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-x-6 sm:gap-y-4 sm:p-5">
        <div className="flex min-w-0 items-center gap-3 sm:gap-4">
          <DicebearAvatar
            id={patient.id}
            name={patient.full_name}
            className="size-14 shrink-0 rounded-2xl"
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-heading text-[22px] leading-7 font-semibold tracking-[-0.02em] break-words sm:text-[1.75rem] sm:leading-8">
                {patient.full_name}
              </h1>
              <span className="inline-flex items-center gap-1">
                <Badge variant="neutral" className="tabular-nums">
                  OP {patient.op_number}
                </Badge>
                <button
                  type="button"
                  aria-label="Copy OP number"
                  title="Copy OP number"
                  className="flex size-7 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-hover-subtle hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={() => {
                    void navigator.clipboard?.writeText(patient.op_number).then(() => {
                      notifySuccess("OP number copied.")
                      haptic("selection")
                    })
                  }}
                >
                  <Copy aria-hidden="true" className="size-3.5" />
                </button>
              </span>
              {archived && (
                <Badge
                  variant="neutral"
                  className="bg-surface-low text-text-muted"
                >
                  Archived
                </Badge>
              )}
            </div>
            <p className="mt-1 flex flex-wrap items-center gap-x-3.5 gap-y-1 text-sm text-text-muted">
              {ageLabel && (
                <span className="inline-flex items-center gap-1.5">
                  <CalendarDays aria-hidden="true" className="size-3.5 text-cat-teal" />
                  <span className="font-medium text-text">
                    <span className="hidden sm:inline">{ageLabel}</span>
                    <span className="sm:hidden">{ageLabel.split(" recorded")[0]}</span>
                  </span>
                </span>
              )}
              {patient.sex && <span>{patient.sex}</span>}
              {patient.blood_group && (
                <span className="inline-flex items-center gap-1.5">
                  <Droplets aria-hidden="true" className="size-3.5 text-danger-text" />
                  Blood {patient.blood_group}
                </span>
              )}
              {registrationDate && (
                <span className="inline-flex items-center gap-1.5">
                  <CalendarDays aria-hidden="true" className="size-3.5 text-primary" />
                  Registered {formatDateIN(registrationDate)}
                </span>
              )}
            </p>
          </div>
        </div>
        <div className="hidden w-full shrink-0 flex-wrap items-center gap-2 sm:flex sm:w-auto sm:flex-nowrap">
          {canManage && !archived && (
            <Button variant="primary" className="h-11 flex-1 px-4 sm:h-10 sm:flex-none" onClick={() => openVisit(null)}>
              <Stethoscope data-icon="inline-start" aria-hidden="true" />
              New visit
            </Button>
          )}
          <Button variant="outline" className="h-11 flex-1 px-4 sm:h-10 sm:flex-none" onClick={() => setBookOpen(true)}>
            <CalendarPlus data-icon="inline-start" aria-hidden="true" />
            Book appointment
          </Button>
          {canManage && (
            <>
              <Button asChild variant="secondary" className="hidden h-10 px-4 sm:inline-flex">
                <Link to={`/patients/${patient.id}/edit`}>
                  <Pencil data-icon="inline-start" aria-hidden="true" />
                  Edit patient
                </Link>
              </Button>
              <Menu>
                <MenuTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="More patient actions"
                    title="More patient actions"
                    className="size-10 text-text-muted"
                  >
                    <Ellipsis aria-hidden="true" />
                  </Button>
                </MenuTrigger>
                <MenuContent align="end" className="w-48">
                  <MenuItem className="min-h-10 sm:hidden" asChild>
                    <Link to={`/patients/${patient.id}/edit`}>
                      <Pencil aria-hidden="true" /> Edit patient
                    </Link>
                  </MenuItem>
                  <MenuItem
                    onSelect={() => setArchiveOpen(true)}
                    className={
                      "min-h-10 " +
                      (archived ? "" : "text-destructive data-[highlighted]:text-destructive")
                    }
                  >
                    {archived ? (
                      <ArchiveRestore aria-hidden="true" />
                    ) : (
                      <Archive aria-hidden="true" />
                    )}
                    {archived ? "Restore patient" : "Archive patient"}
                  </MenuItem>
                </MenuContent>
              </Menu>
            </>
          )}
        </div>
      </header>

      {/* Mobile quick-action strip: the four primary patient operations */}
      <div
        className="order-2 mt-3 grid grid-cols-4 gap-2 sm:hidden"
        role="group"
        aria-label="Patient quick actions"
      >
        <button
          type="button"
          onClick={() => {
            haptic("selection")
            const numbers = [patient.phone, patient.phone_secondary].filter(Boolean) as string[]
            if (numbers.length === 1) {
              window.location.href = `tel:${numbers[0].replace(/[^+\d]/g, "")}`
            } else {
              setCallSheetOpen(true)
            }
          }}
          className="flex min-h-[72px] flex-col items-center justify-center gap-1.5 rounded-xl border border-border bg-surface px-1 py-2.5 text-[12px] font-medium text-text outline-none transition-[transform,background-color] duration-150 focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.97]"
        >
          <span className="flex size-11 items-center justify-center rounded-full bg-cat-teal-soft text-cat-teal">
            <Phone aria-hidden="true" className="size-5" />
          </span>
          Call
        </button>
        <button
          type="button"
          disabled={archived}
          onClick={() => {
            haptic("selection")
            setBookOpen(true)
          }}
          className="flex min-h-[72px] flex-col items-center justify-center gap-1.5 rounded-xl border border-border bg-surface px-1 py-2.5 text-[12px] font-medium text-text outline-none transition-[transform,background-color] duration-150 focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.97] disabled:opacity-45"
        >
          <span className="flex size-11 items-center justify-center rounded-full bg-cat-violet-soft text-cat-violet">
            <CalendarPlus aria-hidden="true" className="size-5" />
          </span>
          Appointment
        </button>
        <button
          type="button"
          disabled={!canManage || archived}
          onClick={() => {
            haptic("selection")
            openVisit(null)
          }}
          className="flex min-h-[72px] flex-col items-center justify-center gap-1.5 rounded-xl border border-primary/25 bg-primary-soft/60 px-1 py-2.5 text-[12px] font-semibold text-primary-hover outline-none transition-[transform,background-color] duration-150 focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.97] disabled:opacity-45"
        >
          <span className="flex size-11 items-center justify-center rounded-full bg-primary text-on-primary">
            <Stethoscope aria-hidden="true" className="size-5" />
          </span>
          New visit
        </button>
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => {
            haptic("selection")
            setMoreSheetOpen(true)
          }}
          className="flex min-h-[72px] flex-col items-center justify-center gap-1.5 rounded-xl border border-border bg-surface px-1 py-2.5 text-[12px] font-medium text-text outline-none transition-[transform,background-color] duration-150 focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.97]"
        >
          <span className="flex size-11 items-center justify-center rounded-full bg-surface-low text-text-muted">
            <Ellipsis aria-hidden="true" className="size-5" />
          </span>
          More
        </button>
      </div>

      <nav
        aria-label="Patient sections"
        className="sticky top-0 z-20 order-4 -mx-4 mt-3 overflow-x-auto border-b border-border bg-surface/95 px-4 backdrop-blur [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:order-none sm:mx-0 sm:mt-4 sm:rounded-lg sm:border sm:bg-surface sm:px-1 sm:py-1 sm:shadow-elev-1 sm:backdrop-blur-none"
      >
        <div className="flex gap-1">
          {(
            [
              ["patient-overview", "Overview"],
              ["appointments", "Appointments"],
              ["visits", "Visits"],
              ["treatments", "Treatments"],
              ["documents", "Documents"],
            ] as const
          ).map(([sectionId, label]) => {
            const active = activeTab === sectionId
            return (
              <a
                key={sectionId}
                href={`#${sectionId}`}
                ref={(node) => {
                  if (node) recordTabRefs.current.set(sectionId, node)
                }}
                onClick={() => setActiveTab(sectionId)}
                aria-current={active ? "true" : undefined}
                className={`relative flex min-h-11 shrink-0 items-center px-3 text-[13px] font-medium whitespace-nowrap transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:rounded-md sm:py-1.5 ${
                  active
                    ? "font-semibold text-primary-hover"
                    : "text-text-muted hover:text-foreground"
                }`}
              >
                {label}
                {active && (
                  <motion.span
                    layoutId="record-tab-underline"
                    transition={springs.responsive}
                    aria-hidden="true"
                    className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-primary sm:hidden"
                  />
                )}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-1 bottom-0 hidden h-0.5 rounded-full bg-primary sm:block"
                  />
                )}
              </a>
            )
          })}
        </div>
      </nav>

      {patient.medical_alerts && (
        <div className="order-3 mt-3 rounded-xl border border-warning/50 bg-warning-soft px-3.5 py-3 sm:order-none sm:mt-4 sm:px-4">
          <p className="flex items-center gap-2 text-sm font-semibold text-warning-text">
            <TriangleAlert aria-hidden="true" className="size-4 shrink-0" />
            Medical alerts
            {canManage && (
              <Link
                to={`/patients/${patient.id}/edit`}
                aria-label="Edit medical alerts"
                title="Edit medical alerts"
                className="ml-auto flex size-9 items-center justify-center rounded-full text-warning-text transition-colors hover:bg-warning-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Pencil aria-hidden="true" className="size-4" />
              </Link>
            )}
          </p>
          {patient.medical_alerts.split(/\n|;/).map((alert) => alert.trim()).filter(Boolean).length > 1 ? (
            <ul className="mt-1.5 list-disc space-y-0.5 pl-6 text-sm">
              {patient.medical_alerts
                .split(/\n|;/)
                .map((alert) => alert.trim())
                .filter(Boolean)
                .map((alert) => (
                  <li key={alert}>{alert}</li>
                ))}
            </ul>
          ) : (
            <p className="mt-1 text-sm">{patient.medical_alerts}</p>
          )}
        </div>
      )}

      <div className="order-5 mt-4 hidden grid-cols-2 gap-3 sm:order-none sm:grid lg:grid-cols-4">
        {subqueriesPending ? (
          <div aria-busy="true" className="contents">
            <span className="sr-only">Loading patient summary…</span>
            <div aria-hidden="true" className="contents">
              {[0, 1, 2, 3].map((card) => (
                <SummaryCardSkeleton key={card} />
              ))}
            </div>
          </div>
        ) : (
          <>
        <SummaryCard
          icon={CalendarDays}
          iconClassName="bg-primary-soft text-primary-hover"
          label="Next appointment"
          value={
            nextAppointment
              ? formatKolkataDateTime(nextAppointment.start_at)
              : unresolvedPastAppointment
                ? formatKolkataDateTime(unresolvedPastAppointment.start_at)
                : "—"
          }
          sub={
            nextAppointment
              ? nextAppointment.reason || "Scheduled"
              : unresolvedPastAppointment
                ? "Past due — resolve needed"
                : "Nothing upcoming"
          }
          href="#appointments"
          highlight={Boolean(unresolvedPastAppointment && !nextAppointment)}
        />
        <SummaryCard
          icon={Stethoscope}
          iconClassName="bg-cat-teal-soft text-cat-teal"
          label="Last visit"
          value={visits[0] ? formatDateIN(visits[0].visited_at) : "—"}
          sub={
            visits[0]
              ? `${visits.length} visit${visits.length === 1 ? "" : "s"} recorded`
              : "No visits yet"
          }
          href="#visits"
        />
        <SummaryCard
          icon={ClipboardList}
          iconClassName="bg-cat-violet-soft text-cat-violet"
          label="Active treatments"
          value={
            activeTreatment
              ? activeTreatment.treatment_type.replaceAll("_", " ")
              : "—"
          }
          sub={
            activeTreatment
              ? `${activeTreatment.status.replaceAll("_", " ")}${activeTreatments > 1 ? ` · +${activeTreatments - 1} more` : ""}`
              : "Nothing active"
          }
          href="#treatments"
        />
        <SummaryCard
          icon={FolderOpen}
          iconClassName="bg-surface-low text-text-muted"
          label="Photos & documents"
          value={String(finalizedFiles.length)}
          sub={finalizedFiles.length === 1 ? "Saved file" : "Saved files"}
          href="#documents"
        />
          </>
        )}
      </div>

      {/* Mobile overview: prominent next appointment, compact clinical
          summary and essential patient information (desktop keeps the
          four summary cards + side information card) */}
      <div className="order-5 mt-4 flex flex-col gap-3 sm:hidden">
        {subqueriesPending ? (
          <div aria-busy="true">
            <span className="sr-only">Loading patient summary…</span>
            <div aria-hidden="true" className="flex flex-col gap-3">
              <div className="flex items-center gap-3 rounded-xl border border-border bg-surface p-3.5">
                <Skeleton className="size-12 shrink-0 rounded-lg" />
                <div className="min-w-0 flex-1 space-y-2">
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-3.5 w-1/2" />
                </div>
              </div>
              <div className="divide-y divide-border-subtle overflow-hidden rounded-xl border border-border bg-surface">
                {[0, 1, 2].map((row) => (
                  <div key={row} className="flex min-h-12 items-center gap-3 px-3.5 py-2.5">
                    <Skeleton className="size-9 shrink-0 rounded-lg" />
                    <Skeleton className="h-4 w-32" />
                    <Skeleton className="ml-auto h-4 w-24" />
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <>
        {nextAppointment ? (
          <a
            href="#appointments"
            className="flex items-center gap-3 rounded-xl border border-border bg-primary-soft/50 p-3.5 outline-none transition-colors duration-150 hover:border-primary/40 focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={`Next appointment: ${nextAppointment.reason || "Appointment"} on ${formatDateIN(isoToKolkataParts(nextAppointment.start_at).date)}`}
          >
            <span
              aria-hidden="true"
              className="flex w-12 shrink-0 flex-col items-center rounded-lg bg-primary-soft py-1.5 text-primary-hover tabular-nums"
            >
              <span className="font-heading text-xl leading-5 font-semibold">
                {isoToKolkataParts(nextAppointment.start_at).date.slice(8)}
              </span>
              <span className="text-[10px] leading-3 font-medium tracking-wide uppercase opacity-80">
                {nextAppointmentMonthLabel}
              </span>
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm leading-snug font-semibold">
                {nextAppointment.reason || "Appointment"}
              </span>
              <span className="mt-0.5 block text-[13px] text-text-muted tabular-nums">
                {formatDateIN(isoToKolkataParts(nextAppointment.start_at).date)} ·{" "}
                {isoToKolkataParts(nextAppointment.start_at).timeLabel}
              </span>
            </span>
            <Badge variant="scheduled" className="shrink-0 capitalize">
              {nextAppointment.status.replace("_", " ")}
            </Badge>
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-text-muted" />
          </a>
        ) : unresolvedPastAppointment ? (
          <a
            href="#appointments"
            className="flex items-center gap-3 rounded-xl border border-warning/50 bg-warning-soft/60 p-3.5 outline-none transition-colors duration-150 hover:border-warning focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span
              aria-hidden="true"
              className="flex size-10 shrink-0 items-center justify-center rounded-full bg-warning-soft text-warning-text"
            >
              <TriangleAlert className="size-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm leading-snug font-semibold text-warning-text">
                Past-due appointment needs attention
              </span>
              <span className="mt-0.5 block text-[13px] text-text-muted tabular-nums">
                {formatKolkataDateTime(unresolvedPastAppointment.start_at)}
                {unresolvedPastAppointment.reason ? ` · ${unresolvedPastAppointment.reason}` : ""}
              </span>
            </span>
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-text-muted" />
          </a>
        ) : (
          <div className="flex items-center gap-3 rounded-xl border border-border bg-surface p-3.5">
            <span
              aria-hidden="true"
              className="flex size-10 shrink-0 items-center justify-center rounded-full bg-surface-low text-text-muted"
            >
              <CalendarDays className="size-5" />
            </span>
            <p className="min-w-0 flex-1 text-sm font-medium">No upcoming appointments</p>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={archived}
              onClick={() => setBookOpen(true)}
            >
              Book appointment
            </Button>
          </div>
        )}

        <div className="divide-y divide-border-subtle overflow-hidden rounded-xl border border-border bg-surface">
          <a
            href="#visits"
            className="flex min-h-12 items-center gap-3 px-3.5 py-2.5 outline-none transition-colors duration-150 hover:bg-hover-subtle focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          >
            <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-cat-teal-soft text-cat-teal">
              <Stethoscope className="size-[18px]" />
            </span>
            <span className="flex-1 text-sm font-medium">Last visit</span>
            <span className="text-sm text-text-muted tabular-nums">
              {visits[0] ? formatDateIN(visits[0].visited_at) : "No visits yet"}
            </span>
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-text-muted" />
          </a>
          <a
            href="#treatments"
            className="flex min-h-12 items-center gap-3 px-3.5 py-2.5 outline-none transition-colors duration-150 hover:bg-hover-subtle focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          >
            <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-cat-violet-soft text-cat-violet">
              <ClipboardList className="size-[18px]" />
            </span>
            <span className="flex-1 text-sm font-medium">Active treatments</span>
            <span className="max-w-[45%] truncate text-sm text-text-muted">
              {activeTreatment
                ? activeTreatment.treatment_type.replaceAll("_", " ")
                : "No active treatments"}
            </span>
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-text-muted" />
          </a>
          <a
            href="#documents"
            className="flex min-h-12 items-center gap-3 px-3.5 py-2.5 outline-none transition-colors duration-150 hover:bg-hover-subtle focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          >
            <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-surface-low text-text-muted">
              <FolderOpen className="size-[18px]" />
            </span>
            <span className="flex-1 text-sm font-medium">Photos &amp; documents</span>
            <span className="text-sm text-text-muted tabular-nums">
              {finalizedFiles.length > 0
                ? `${finalizedFiles.length} saved`
                : "No files yet"}
            </span>
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-text-muted" />
          </a>
        </div>
          </>
        )}

        <section
          aria-label="Patient information"
          className="rounded-xl border border-border bg-surface p-3.5"
        >
          <h2 className="text-sm font-semibold">Patient information</h2>
          <dl className="mt-1">
            <DetailRow
              label="Phone"
              value={patient.phone}
              href={patient.phone ? `tel:${patient.phone.replace(/[^+\d]/g, "")}` : undefined}
              copyValue={patient.phone ?? undefined}
            />
            <DetailRow
              label="Email"
              value={patient.email}
              href={patient.email ? `mailto:${patient.email}` : undefined}
              copyValue={patient.email ?? undefined}
            />
            <DetailRow
              label="Date of birth"
              value={patient.date_of_birth ? formatDateIN(patient.date_of_birth) : null}
            />
            <DetailRow
              label="Recorded age"
              value={ageLabel && !patient.date_of_birth ? ageLabel : null}
            />
            <DetailRow label="Sex" value={patient.sex} />
            <DetailRow label="Blood group" value={patient.blood_group} />
          </dl>
          {patient.address && (
            <p className="mt-2 text-sm whitespace-pre-wrap text-text-muted">{patient.address}</p>
          )}
          <a
            href="#patient-info"
            className="mt-2 inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            View all details
            <ChevronRight aria-hidden="true" className="size-4" />
          </a>
        </section>
      </div>

      <div className="order-6 mt-6 grid items-start gap-6 sm:order-none lg:grid-cols-[minmax(0,1fr)_minmax(320px,380px)]">
        <div className="min-w-0 space-y-6">
          <Section
            title="Appointments"
            count={
              appointmentsQuery.isPending || appointmentsQuery.isError
                ? undefined
                : appointments.length
            }
            id="appointments"
            action={
              <Button
                variant="outline"
                size="sm"
                disabled={archived}
                onClick={() => setBookOpen(true)}
              >
                <CalendarPlus data-icon="inline-start" aria-hidden="true" />
                Book appointment
              </Button>
            }
          >
            {appointmentsQuery.isPending ? (
              <AppointmentsSectionSkeleton />
            ) : appointmentsQuery.isError ? (
              <div>
                <p role="alert" className="text-sm text-danger-text">
                  Couldn’t load appointments for this patient.
                </p>
                <Button
                  variant="ghost"
                  size="sm"
                  className="mt-2"
                  onClick={() => void appointmentsQuery.refetch()}
                >
                  Try again
                </Button>
              </div>
            ) : appointments.length === 0 ? (
              <EmptyState
                icon={<CalendarPlus className="size-6" />}
                title="A little breathing room."
                hint="No appointments scheduled for this patient yet. Book the first one to start the schedule."
                action={
                  <Button variant="outline" size="sm" className="mt-2" onClick={() => setBookOpen(true)}>
                    Book appointment
                  </Button>
                }
              />
            ) : (
              <>
                <ul className="space-y-2">
                  {appointmentGroups.flatMap((group) => [
                    <li
                      key={`heading-${group.label}`}
                      aria-hidden="true"
                      className="pt-1 text-[11px] font-semibold tracking-[0.08em] text-text-muted uppercase"
                    >
                      {group.label}
                    </li>,
                    ...group.items.map((appointment) => {
                    const parts = isoToKolkataParts(appointment.start_at)
                    const [y, m, d] = parts.date.split("-").map(Number)
                    const monthLabel = new Intl.DateTimeFormat("en-IN", {
                      timeZone: "Asia/Kolkata",
                      month: "short",
                    }).format(new Date(Date.UTC(y, m - 1, d, 12)))
                    const pastDue =
                      appointment.status === "scheduled" && appointment.start_at < now
                    const isNext = appointment.id === nextAppointment?.id
                    const hasVisit = visits.some(
                      (v) => v.appointment_id === appointment.id,
                    )
                    return (
                      <li
                        key={appointment.id}
                        className={`flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border p-3 ${
                          pastDue
                            ? "border-warning/50 bg-warning-soft/50"
                            : isNext
                              ? "border-border bg-primary-soft/50"
                              : "border-border-subtle bg-surface-low/50"
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`flex w-14 shrink-0 flex-col items-center rounded-lg py-1.5 tabular-nums ${
                            pastDue
                              ? "bg-warning-soft text-warning-text"
                              : "bg-primary-soft text-primary-hover"
                          }`}
                        >
                          <span className="font-heading text-xl leading-5 font-semibold">
                            {String(d).padStart(2, "0")}
                          </span>
                          <span className="text-[10px] leading-3 font-medium tracking-wide uppercase opacity-80">
                            {monthLabel} {y}
                          </span>
                        </span>
                        <span className="min-w-0 flex-1">
                          <span
                            className="block text-sm font-medium break-words sm:truncate"
                            title={appointment.reason || "No reason recorded"}
                          >
                            {appointment.reason || "No reason recorded"}
                          </span>
                          <span className="block text-[13px] break-words text-text-muted tabular-nums sm:truncate">
                            {formatKolkataDateTime(appointment.start_at)}
                            {appointment.invitation_status === "sent" &&
                              " · Invitation requested"}
                            {appointment.invitation_status === "failed" && (
                              <span className="text-danger-text">
                                {" "}
                                · Invitation failed — retry from Calendar
                              </span>
                            )}
                          </span>
                        </span>
                        <span className="flex w-full flex-wrap items-center gap-2 pl-[68px] sm:w-auto sm:pl-0">
                        <Badge
                          variant={
                            appointment.status === "no_show"
                              ? "no-show"
                              : appointment.status
                          }
                        >
                          {appointment.status.replace("_", " ").replace(/^\w/, (c) => c.toUpperCase())}
                        </Badge>
                        {pastDue && (
                          <Badge variant="warning">Past due</Badge>
                        )}
                        {canManage &&
                          !archived &&
                          appointment.status === "scheduled" &&
                          (pastDue ? (
                            <Button
                              size="sm"
                              variant="secondary"
                              className="shrink-0"
                              onClick={() => setResolveAppt(appointment)}
                            >
                              Resolve
                            </Button>
                          ) : (
                            <Button
                              size="sm"
                              variant="secondary"
                              className="shrink-0"
                              onClick={() => openVisit(appointment)}
                            >
                              Start visit
                            </Button>
                          ))}
                        {appointment.status === "completed" &&
                          (hasVisit ? (
                            <a
                              href="#visits"
                              className="shrink-0 text-xs font-semibold text-primary underline-offset-4 hover:underline"
                            >
                              View visit
                            </a>
                          ) : (
                            canManage &&
                            !archived && (
                              <Button
                                size="sm"
                                variant="secondary"
                                className="shrink-0"
                                onClick={() => openVisit(appointment)}
                              >
                                Record visit
                              </Button>
                            )
                          ))}
                        </span>
                      </li>
                    )
                    }),
                  ])}
                </ul>
                {orderedAppointments.length > 5 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="mt-2 text-primary"
                    aria-expanded={showAllAppointments}
                    onClick={() => setShowAllAppointments((v) => !v)}
                  >
                    {showAllAppointments
                      ? "Show fewer appointments"
                      : `Show all ${orderedAppointments.length} appointments`}
                    <ChevronDown
                      aria-hidden="true"
                      className={`size-3.5 transition-transform duration-200 ${showAllAppointments ? "rotate-180" : ""}`}
                    />
                  </Button>
                )}
              </>
            )}
          </Section>

          <Section
            title="Visits"
            count={visitsQuery.isPending || visitsQuery.isError ? undefined : visits.length}
            id="visits"
          >
            {visitsQuery.isPending ? (
              <VisitsTimelineSkeleton />
            ) : visitsQuery.isError ? (
              <div>
                <p role="alert" className="text-sm text-danger-text">
                  Couldn’t load this patient’s visits.
                </p>
                <Button
                  variant="ghost"
                  size="sm"
                  className="mt-2"
                  onClick={() => void visitsQuery.refetch()}
                >
                  Try again
                </Button>
              </div>
            ) : visits.length === 0 ? (
              <EmptyState
                icon={<Stethoscope className="size-6" />}
                title="The story starts here."
                hint="Recorded visits will appear here as care progresses. Walk-ins do not need an appointment first."
                action={
                  canManage && !archived ? (
                    <Button variant="outline" size="sm" className="mt-2" onClick={() => openVisit(null)}>
                      New visit
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <>
                {historyRequested && amendmentsQuery.isPending && (
                  <div className="mb-3 flex items-center gap-2">
                    <Skeleton className="h-4 w-44" />
                    <span className="sr-only" role="status">
                      Loading amendment history…
                    </span>
                  </div>
                )}
                {historyRequested && amendmentsQuery.isError && (
                  <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1">
                    <p role="alert" className="text-sm text-danger-text">
                      Couldn’t load amendment history.
                    </p>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => void amendmentsQuery.refetch()}
                    >
                      Try again
                    </Button>
                  </div>
                )}
              <ol className="relative ml-1.5 border-l border-border">
                {visits.map((visit, index) => (
                  <VisitEntry
                    key={visit.id}
                    visit={visit}
                    amendments={amendmentsByVisit.get(visit.id) ?? []}
                    defaultOpen={index === 0}
                    onHistoryOpen={() => setHistoryRequested(true)}
                  />
                ))}
              </ol>
              </>
            )}
          </Section>

          <Section
            title="Treatments"
            count={
              treatmentsQuery.isPending || treatmentsQuery.isError
                ? undefined
                : treatments.length
            }
            id="treatments"
          >
            {treatmentsQuery.isPending ? (
              <TreatmentsSectionSkeleton />
            ) : treatmentsQuery.isError ? (
              <div>
                <p role="alert" className="text-sm text-danger-text">
                  Couldn’t load treatments for this patient.
                </p>
                <Button
                  variant="ghost"
                  size="sm"
                  className="mt-2"
                  onClick={() => void treatmentsQuery.refetch()}
                >
                  Try again
                </Button>
              </div>
            ) : treatments.length === 0 ? (
              <EmptyState
                icon={<ClipboardList className="size-6" />}
                title="No treatments recorded"
                hint="Treatments saved on the patient form appear here with their progress."
              />
            ) : (
              <ul className="space-y-2.5">
                {sortedTreatments.map((treatment) => {
                  const sessions = sessionsByTreatment.get(treatment.id) ?? []
                  const completed = treatment.status === "completed"
                  const statusTint =
                    treatment.status === "in_progress"
                      ? "bg-cat-violet-soft text-cat-violet ring-cat-violet/30"
                      : completed
                        ? "bg-success-soft text-success-text ring-success/30"
                        : "bg-primary-soft text-primary-hover ring-primary/30"
                  const lastSession = sessions[sessions.length - 1]
                  return (
                    <li
                      key={treatment.id}
                      className={`rounded-lg border border-border-subtle border-l-[3px] p-3.5 ${
                        completed
                          ? "border-l-border-strong bg-surface-low/50 opacity-80"
                          : "border-l-cat-violet bg-surface-low/60"
                      }`}
                    >
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                        <span className="font-heading text-base font-semibold capitalize">
                          {treatment.treatment_type.replaceAll("_", " ")}
                        </span>
                        <span
                          className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ring-1 ring-inset ${statusTint}`}
                        >
                          {treatment.status.replaceAll("_", " ")}
                        </span>
                        {treatment.treatment_date && (
                          <span className="ml-auto text-[13px] text-text-muted tabular-nums">
                            Started {formatDateIN(treatment.treatment_date)}
                          </span>
                        )}
                      </div>
                      {treatment.tooth_numbers && treatment.tooth_numbers.length > 0 && (
                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          <span className="text-xs text-text-muted">Teeth</span>
                          {treatment.tooth_numbers.map((tooth) => (
                            <span
                              key={tooth}
                              className="rounded-sm border border-cat-violet/30 bg-cat-violet-soft px-1.5 py-0.5 text-xs font-medium tabular-nums text-cat-violet"
                            >
                              {tooth}
                            </span>
                          ))}
                        </div>
                      )}
                      {treatment.description && (
                        <p className="mt-1.5 text-sm whitespace-pre-wrap text-text-muted">{treatment.description}</p>
                      )}
                      {treatment.notes && (
                        <p className="mt-1 text-sm whitespace-pre-wrap">{treatment.notes}</p>
                      )}
                      <p className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-text-muted">
                        <History aria-hidden="true" className="size-3.5 text-cat-violet" />
                        {sessions.length > 0 ? (
                          <>
                            {sessions.length} session{sessions.length === 1 ? "" : "s"}
                            {lastSession
                              ? ` · Last activity ${formatDateIN(lastSession.performed_at)}`
                              : ""}
                          </>
                        ) : (
                          "No sessions recorded yet"
                        )}
                        {treatment.estimated_date && (
                          <span className="tabular-nums">
                            · Estimate {formatDateIN(treatment.estimated_date)}
                          </span>
                        )}
                      </p>
                    </li>
                  )
                })}
              </ul>
            )}
          </Section>

          <Section
            title="Photos & documents"
            count={filesQuery.isPending || filesQuery.isError ? undefined : savedFiles.length}
            id="documents"
            action={
              finalizedFiles.length > 0 ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={downloadingAll}
                  onClick={() => void handleDownloadAll()}
                >
                  <Download data-icon="inline-start" aria-hidden="true" />
                  {downloadingAll
                    ? `Preparing ${downloadAllProgress ?? 0}%`
                    : `Download all (${finalizedFiles.length})`}
                </Button>
              ) : undefined
            }
          >
            {filesQuery.isPending ? (
              <FilesSectionSkeleton />
            ) : filesQuery.isError ? (
              <div>
                <p role="alert" className="text-sm text-danger-text">
                  Couldn’t load photos and documents for this patient.
                </p>
                <Button
                  variant="ghost"
                  size="sm"
                  className="mt-2"
                  onClick={() => void filesQuery.refetch()}
                >
                  Try again
                </Button>
              </div>
            ) : savedFiles.length === 0 ? (
              <EmptyState
                icon={<FolderOpen className="size-6" />}
                title="A place for every document."
                hint="X-rays, photos and documents belong here — add them from Edit patient."
                action={
                  canManage ? (
                    <Button asChild variant="outline" size="sm" className="mt-2">
                      <Link to={`/patients/${patient.id}/edit`}>Add files</Link>
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative min-w-[180px] flex-1">
                    <Input
                      value={docSearch}
                      onChange={(e) => setDocSearch(e.target.value)}
                      placeholder="Search files by name…"
                      aria-label="Search files by name"
                      className="h-9 bg-surface dark:bg-surface"
                    />
                  </div>
                  <Select value={docFilter} onValueChange={setDocFilter}>
                    <SelectTrigger aria-label="Filter files" className="h-9 w-[150px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All files</SelectItem>
                      <SelectItem value="photos">Photos</SelectItem>
                      <SelectItem value="documents">Documents</SelectItem>
                      <SelectItem value="archived">Archived</SelectItem>
                    </SelectContent>
                  </Select>
                  <Select value={docSort} onValueChange={setDocSort}>
                    <SelectTrigger aria-label="Sort files" className="h-9 w-[150px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="newest">Newest first</SelectItem>
                      <SelectItem value="oldest">Oldest first</SelectItem>
                      <SelectItem value="name">Name</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {filteredDocuments.length === 0 ? (
                  <EmptyState
                    className="mt-3"
                    icon={<FolderOpen className="size-6" />}
                    title="Nothing quite matches."
                    description="No files match the current search and filters."
                  />
                ) : (
                  <div className="mt-2 divide-y divide-border">
                    {filteredDocuments.map((file) => (
                      <SavedPatientFileRow
                        key={file.id}
                        file={file}
                        visits={visits}
                        previewIndex={previewIndexForSaved(previewItems, file.id)}
                        canRemove={false}
                        busy={false}
                        onPreview={setPreviewIndex}
                        onRequestDelete={() => undefined}
                      />
                    ))}
                  </div>
                )}
              </>
            )}
          </Section>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-20">
          <section
            id="patient-info"
            aria-labelledby="patient-info-title"
            className="scroll-mt-24 rounded-xl border border-border bg-surface p-4 shadow-elev-1 sm:p-5"
          >
            <h2
              id="patient-info-title"
              className="border-b border-border pb-2.5 font-heading text-base font-semibold tracking-[-0.015em]"
            >
              Patient information
            </h2>

            <h3 className="mt-4 text-sm font-semibold text-text">Demographics</h3>
            <dl className="mt-1">
              <DetailRow label="Date of birth" value={patient.date_of_birth ? formatDateIN(patient.date_of_birth) : null} />
              <DetailRow label="Recorded age" value={ageLabel && !patient.date_of_birth ? ageLabel : null} />
              <DetailRow label="Sex" value={patient.sex} />
              <DetailRow label="Blood group" value={patient.blood_group} />
            </dl>

            <h3 className="mt-5 text-sm font-semibold text-text">Contact information</h3>
            <dl className="mt-1">
              <DetailRow
                label="Phone"
                value={patient.phone}
                href={patient.phone ? `tel:${patient.phone.replace(/[^+\d]/g, "")}` : undefined}
                copyValue={patient.phone ?? undefined}
              />
              <DetailRow
                label="Second phone"
                value={patient.phone_secondary}
                href={patient.phone_secondary ? `tel:${patient.phone_secondary.replace(/[^+\d]/g, "")}` : undefined}
                copyValue={patient.phone_secondary ?? undefined}
              />
              <DetailRow
                label="Email"
                value={patient.email}
                href={patient.email ? `mailto:${patient.email}` : undefined}
                copyValue={patient.email ?? undefined}
              />
            </dl>
            {patient.address && (
              <div className="mt-3">
                <p className="flex items-center gap-1.5 text-xs font-medium text-text-muted">
                  <MapPin aria-hidden="true" className="size-3.5" /> Address
                </p>
                <p className="mt-0.5 text-sm whitespace-pre-wrap">{patient.address}</p>
              </div>
            )}

            <div className="mt-4 flex gap-2.5">
              {patient.phone && (
                <a
                  href={`tel:${patient.phone.replace(/[^+\d]/g, "")}`}
                  className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-lg border border-border-standard bg-surface px-4 text-sm font-semibold text-foreground shadow-elev-1 transition-colors hover:border-border-strong hover:bg-hover-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:bg-surface"
                >
                  <Phone aria-hidden="true" className="size-[18px] shrink-0" /> Call
                </a>
              )}
              {patient.email && (
                <a
                  href={`mailto:${patient.email}`}
                  className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-lg border border-border-standard bg-surface px-4 text-sm font-semibold text-foreground shadow-elev-1 transition-colors hover:border-border-strong hover:bg-hover-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:bg-surface"
                >
                  <Mail aria-hidden="true" className="size-[18px] shrink-0" /> Email
                </a>
              )}
            </div>

            {patient.general_notes && (
              <div className="mt-4 rounded-lg bg-surface-low p-3">
                <h3 className="text-sm font-semibold text-text">Additional notes</h3>
                <p className="mt-1 text-sm whitespace-pre-wrap">{patient.general_notes}</p>
              </div>
            )}

            {canManage && (
              <Button asChild variant="secondary" className="mt-4 w-full">
                <Link to={`/patients/${patient.id}/edit`}>
                  <Pencil data-icon="inline-start" aria-hidden="true" />
                  Edit patient
                </Link>
              </Button>
            )}
          </section>

          <section
            aria-labelledby="recent-files-title"
            className="rounded-xl border border-border bg-surface p-4 shadow-elev-1 sm:p-5"
          >
            <div className="flex items-baseline justify-between gap-2 border-b border-border pb-2.5">
              <h2
                id="recent-files-title"
                className="font-heading text-base font-semibold tracking-[-0.015em]"
              >
                Recent files
              </h2>
              <span className="text-sm text-text-muted tabular-nums">
                {finalizedFiles.length}
              </span>
            </div>
            {finalizedFiles.length === 0 ? (
              <p className="mt-3 text-sm text-text-muted">
                No saved files yet. Photos and documents can be added from
                Edit patient.
              </p>
            ) : (
              <>
                <div className="mt-1 divide-y divide-border">
                  {finalizedFiles.slice(0, 3).map((file) => (
                    <SavedPatientFileRow
                      key={file.id}
                      file={file}
                      visits={visits}
                      previewIndex={previewIndexForSaved(previewItems, file.id)}
                      canRemove={false}
                      busy={false}
                      onPreview={setPreviewIndex}
                      onRequestDelete={() => undefined}
                    />
                  ))}
                </div>
                <a
                  href="#documents"
                  className="mt-2 inline-block text-xs font-semibold text-primary underline-offset-4 hover:underline"
                >
                  View all documents
                </a>
              </>
            )}
          </section>
        </aside>
      </div>

      <FilePreviewDialog
        open={previewIndex !== null}
        items={previewItems}
        index={previewIndex}
        onIndexChange={setPreviewIndex}
        onRemove={() => undefined}
        canRemove={() => false}
      />

      <ClinicalVisitDialog
        open={visitOpen}
        onOpenChange={(open) => {
          setVisitOpen(open)
          if (!open) setVisitAppointment(null)
        }}
        patient={{
          id: patient.id,
          full_name: patient.full_name,
          op_number: patient.op_number,
          phone: patient.phone,
          email: patient.email,
          medical_alerts: patient.medical_alerts,
        }}
        appointment={
          visitAppointment
            ? {
                id: visitAppointment.id,
                start_at: visitAppointment.start_at,
                reason: visitAppointment.reason,
                status: visitAppointment.status,
              }
            : null
        }
        treatmentSummary={
          activeTreatment
            ? `${activeTreatment.treatment_type.replaceAll("_", " ")} (${activeTreatment.status.replaceAll("_", " ")})`
            : null
        }
        unresolvedAppointment={
          !visitAppointment && unresolvedPastAppointment
            ? {
                id: unresolvedPastAppointment.id,
                start_at: unresolvedPastAppointment.start_at,
                reason: unresolvedPastAppointment.reason,
                status: unresolvedPastAppointment.status,
              }
            : null
        }
        onSaved={() => {
          void queryClient.invalidateQueries({
            queryKey: visitsKeys.patient(identity, patient.id),
          })
          void queryClient.invalidateQueries({
            queryKey: [...recordKey, "appointments"],
          })
        }}
        onBookFollowUp={() => setBookOpen(true)}
      />

      <AppointmentResolveDialog
        appointment={resolveAppt}
        saving={resolving}
        onOpenChange={(open) => !open && setResolveAppt(null)}
        onRecordPastVisit={(appt) => {
          setResolveAppt(null)
          openVisit(appt)
        }}
        onReschedule={(appt) => {
          setResolveAppt(null)
          setEditingAppt(appt)
          setBookOpen(true)
        }}
        onStatusChange={(status) => void handleResolveStatus(status)}
      />

      <AppointmentDialog
        open={bookOpen}
        onOpenChange={(open) => {
          setBookOpen(open)
          if (!open) setEditingAppt(null)
        }}
        editingAppointment={editingAppt}
        prefillPatient={{
          id: patient.id,
          full_name: patient.full_name,
          op_number: patient.op_number,
          phone: patient.phone,
          email: patient.email,
        }}
        onSaved={() => {
          void queryClient.invalidateQueries({ queryKey: [...recordKey, "appointments"] })
        }}
      />

      <Dialog open={callSheetOpen} onOpenChange={setCallSheetOpen}>
        <DialogContent mobileSheet aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>Call {patient.full_name}</DialogTitle>
          </DialogHeader>
          {[patient.phone, patient.phone_secondary].filter(Boolean).length > 0 ? (
            <div className="flex flex-col gap-2">
              {[patient.phone, patient.phone_secondary]
                .filter(Boolean)
                .map((number, index) => (
                  <a
                    key={`${number}-${index}`}
                    href={`tel:${String(number).replace(/[^+\d]/g, "")}`}
                    className="flex min-h-12 items-center gap-3 rounded-xl border border-border px-4 text-base font-medium tabular-nums outline-none transition-colors duration-150 hover:bg-hover-subtle focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="flex size-9 items-center justify-center rounded-full bg-cat-teal-soft text-cat-teal">
                      <Phone aria-hidden="true" className="size-4" />
                    </span>
                    {String(number)}
                    <span className="ml-auto text-xs text-text-muted">
                      {index === 0 ? "Primary" : "Secondary"}
                    </span>
                  </a>
                ))}
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <p className="text-sm leading-relaxed text-text-muted">
                No contact number is recorded for this patient yet.
              </p>
              {canManage && (
                <Button asChild variant="secondary" size="sm" className="self-start">
                  <Link to={`/patients/${patient.id}/edit`}>
                    <Pencil aria-hidden="true" /> Edit patient information
                  </Link>
                </Button>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={moreSheetOpen} onOpenChange={setMoreSheetOpen}>
        <DialogContent mobileSheet aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>More actions</DialogTitle>
          </DialogHeader>
          <nav aria-label="Patient actions" className="flex flex-col">
            {[
              ...(canManage
                ? [
                    {
                      label: "Edit patient details",
                      icon: Pencil,
                      onSelect: undefined as (() => void) | undefined,
                      href: `/patients/${patient.id}/edit`,
                    },
                  ]
                : []),
              {
                label: "View patient information",
                icon: ClipboardList,
                onSelect: () =>
                  document.getElementById("patient-info")?.scrollIntoView({ behavior: "smooth", block: "start" }),
                href: undefined as string | undefined,
              },
              {
                label: "View patient history",
                icon: History,
                onSelect: () =>
                  document.getElementById("visits")?.scrollIntoView({ behavior: "smooth", block: "start" }),
                href: undefined as string | undefined,
              },
              {
                label: "Add treatment",
                icon: ClipboardList,
                onSelect: () =>
                  document.getElementById("treatments")?.scrollIntoView({ behavior: "smooth", block: "start" }),
                href: undefined as string | undefined,
              },
              {
                label: "Upload photo or document",
                icon: FolderOpen,
                onSelect: () =>
                  document.getElementById("documents")?.scrollIntoView({ behavior: "smooth", block: "start" }),
                href: undefined as string | undefined,
              },
              ...(patient.phone
                ? [
                    {
                      label: "Copy phone number",
                      icon: Phone,
                      onSelect: () => {
                        void navigator.clipboard?.writeText(patient.phone ?? "").then(() => {
                          notifySuccess("Phone number copied.")
                        })
                      },
                      href: undefined as string | undefined,
                    },
                  ]
                : []),
              {
                label: "Copy OP number",
                icon: Copy,
                onSelect: () => {
                  void navigator.clipboard?.writeText(patient.op_number).then(() => {
                    notifySuccess("OP number copied.")
                  })
                },
                href: undefined as string | undefined,
              },
              ...(canManage
                ? [
                    {
                      label: archived ? "Restore patient" : "Archive patient",
                      icon: archived ? ArchiveRestore : Archive,
                      onSelect: () => setArchiveOpen(true),
                      href: undefined as string | undefined,
                      danger: true,
                    },
                  ]
                : []),
            ].map((item) => {
              const Icon = item.icon
              const rowClass = `flex min-h-12 w-full items-center gap-3 rounded-lg px-2 py-2 text-left text-base font-medium outline-none transition-colors duration-150 hover:bg-hover-subtle focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.99] ${"danger" in item && item.danger ? "text-danger-text" : "text-text"}`
              const inner = (
                <>
                  <span
                    aria-hidden="true"
                    className={`flex size-9 shrink-0 items-center justify-center rounded-lg ${"danger" in item && item.danger ? "bg-danger-soft text-danger-text" : "bg-surface-low text-text-muted"}`}
                  >
                    <Icon className="size-[18px]" />
                  </span>
                  <span className="min-w-0 flex-1">{item.label}</span>
                  <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-text-muted" />
                </>
              )
              return item.href ? (
                <Link
                  key={item.label}
                  to={item.href}
                  onClick={() => {
                    haptic("selection")
                    setMoreSheetOpen(false)
                  }}
                  className={rowClass}
                >
                  {inner}
                </Link>
              ) : (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => {
                    haptic("selection")
                    setMoreSheetOpen(false)
                    item.onSelect?.()
                  }}
                  className={rowClass}
                >
                  {inner}
                </button>
              )
            })}
          </nav>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={archiveOpen}
        onOpenChange={setArchiveOpen}
        title={archived ? "Restore this patient?" : "Archive this patient?"}
        description={
          archived
            ? "The patient will become active again and visible in the directory."
            : "The patient will be hidden from the active directory. Their record and history are kept."
        }
        cancelLabel="Cancel"
        confirmLabel={archived ? "Restore patient" : "Archive patient"}
        tone="danger"
        confirmDisabled={archiving}
        onConfirm={() => void handleArchiveToggle()}
      />
    </div>
  )
}
