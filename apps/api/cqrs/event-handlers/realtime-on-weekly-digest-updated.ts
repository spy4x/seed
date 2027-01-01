import { realtime } from "@api/services/realtimeHub.ts"
import { createWeeklyDigestHintListener } from "./user-change-hints.ts"

export const realtimeOnWeeklyDigestUpdatedHandler = createWeeklyDigestHintListener((userId) =>
  realtime.notifyUserChange(userId)
)
