/**
 * Auth core surface for `src/app` (entry chunk): providers, context,
 * capability model, and the auth API functions the guards need —
 * deliberately NO components. The component subtrees (LoginCard,
 * passkey adoption, invite accept) live behind the main barrel and
 * code-split on demand; importing this file keeps them out of the
 * first-paint bundle for signed-in users.
 *
 * Arch note: `src/app` may import feature `index.ts` files (or page
 * files). This file is re-exported from `index.ts` below via the
 * named `auth-core` entry so both paths satisfy the boundary rule
 * while the bundler tree-shakes components out of the eager graph.
 */
export { AuthProvider } from "./providers/AuthProvider.tsx"
export { AuthTelemetryBridge } from "./api/telemetry-bridge.tsx"
export { useAuth } from "./providers/auth-context.ts"
export type { UseAuthResult } from "./providers/auth-context.ts"
export { hasCapability } from "./model/capabilities.ts"
export type { Capability } from "./model/capabilities.ts"
export { authCallbackError } from "./api/auth.ts"
export { captureReturnTo, consumeReturnTo } from "./model/return-to.ts"
