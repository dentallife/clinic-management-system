export {
  captureHandledError,
  captureTelemetry,
  captureTelemetryError,
  captureTestEvent,
  durationBucket,
  logTelemetry,
  displayPostHogSurvey,
  getTelemetryStatus,
  initTelemetry,
  resetTelemetryIdentity,
  sanitizeTelemetryError,
  type TelemetryLogLevel,
  type TelemetryErrorSource,
} from "./client.ts"
export type {
  FoundationSyntheticCheckProps,
  TelemetryEventMap,
  TelemetryEventName,
} from "./events.ts"
