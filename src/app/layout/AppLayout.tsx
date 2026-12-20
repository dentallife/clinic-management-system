import { useQuery } from "@tanstack/react-query"
import { useAuth } from "@/features/auth/auth-core"
import { loadUserProfile, profileKeys, profilePolicy } from "@/features/profile"
import { notifyError } from "@/shared/lib/toast"
import { ANONYMOUS_IDENTITY } from "@/shared/lib/query-identity"
import { isSupabaseConfigured } from "@/shared/config/env"
import { dicebearSeedFromRef } from "@/shared/ui/dicebear-assets/index"
import { ShellLayout } from "./ShellLayout"

export function AppLayout() {
  const { state: authState, role, email, fullName, signOut } = useAuth()
  const identity =
    authState.status === "ready"
      ? { userId: authState.userId, role: authState.access.role }
      : ANONYMOUS_IDENTITY

  // Same cached profile query as the Profile page: the sidebar avatar and
  // the profile header share one identity source (photo + initials).
  const designation =
    authState.status === "ready" ? authState.access.designation : null
  const profileQuery = useQuery({
    queryKey: profileKeys.me(identity),
    queryFn: () => {
      if (!isSupabaseConfigured) throw new Error("Supabase is not configured.")
      return loadUserProfile()
    },
    enabled: authState.status === "ready",
    ...profilePolicy,
  })

  return (
    <ShellLayout
      userId={authState.status === "ready" ? authState.userId : undefined}
      userEmail={email ?? undefined}
      userName={fullName ?? undefined}
      userRole={role ?? undefined}
      userDesignation={designation ?? undefined}
      avatarUrl={profileQuery.data?.avatarSignedUrl ?? undefined}
      avatarSeed={dicebearSeedFromRef(profileQuery.data?.profile.avatar_url) ?? undefined}
      onSignOut={() => void signOut().catch(() => notifyError("Could not sign out. Please try again."))}
    />
  )
}
