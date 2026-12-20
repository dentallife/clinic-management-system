export {
  AuthProvider,
  AuthTelemetryBridge,
  authCallbackError,
  captureReturnTo,
  consumeReturnTo,
  hasCapability,
  useAuth,
  type Capability,
  type UseAuthResult,
} from "./auth-core.ts"
export { AccessStatusScreen } from "./components/AccessStatusScreen.tsx"
export { LoginCard } from "./components/LoginCard.tsx"
export type { ClinicRole } from "./api/types.ts"
export type { MemberAction } from "./model/capabilities.ts"
export {
  changeUserPassword,
  classifyPasskeyError,
  clearGoogleSignInIntent,
  consumeGoogleSignInIntent,
  deletePasskey,
  isConditionalMediationSupported,
  isPasskeySupported,
  listPasskeys,
  markGoogleSignInIntent,
  registerPasskey,
  renamePasskey,
  requestEmailChange,
  signInWithGoogle,
  signInWithPasskey,
  signOutOtherDevices,
  signOutEverywhere,
  type PasskeyErrorKind,
  type PasskeyRecord,
} from "./api/auth.ts"
export {
  getPasskeyAdoptionState,
  recordPasskeyCompleted,
  recordPasskeyDismissed,
  recordPasskeyPromptShown,
  sanitizePasskeyAdoptionState,
  shouldPromptPasskey,
  type PasskeyAdoptionStatus,
} from "./api/passkey-adoption.ts"
export {
  usePasskeyRegistration,
  type PasskeyRegistrationOutcome,
  type PasskeyRegistrationPhase,
  type PasskeyRegistrationSurface,
} from "./providers/use-passkey-registration.ts"
export {
  PasskeyAdoptionPanel,
  type PasskeyAdoptionSurface,
} from "./components/PasskeyAdoptionPanel.tsx"
export {
  PasskeyAdoptionModal,
} from "./components/PasskeyAdoptionModal.tsx"
export { PasskeyAdoptionGate } from "./components/PasskeyAdoptionGate.tsx"
export { PasswordStrengthMeter } from "./components/PasswordStrength.tsx"
