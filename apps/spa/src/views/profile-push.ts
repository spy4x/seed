import { useEffect, useState } from "preact/hooks"
import { decodeBase64Url } from "@std/encoding"
import type { PushSubscribeRequest } from "@spy4x/platform/model"
import type { PushPublicKeyResponse } from "@domain/identity"
import { useAppText } from "@ui/shell/i18n.ts"
import { PROFILE_FAILURES } from "@ui/profile/profile-screen.tsx"
import { apiFetch } from "../state/api.ts"
import { isGuestSession } from "../state/guest.ts"
import { guestRefusal } from "../state/guest-refusal.ts"
import { profileStore } from "../state/profile.ts"
import {
  canReceivePush,
  currentPushDevice,
  hasPushSubscription,
  pushDeviceId,
} from "../state/push-device.ts"

/** State and handlers for registering and removing web push devices on the profile page. */
export interface ProfilePushControls {
  error: string | null
  busy: boolean
  /** This browser's device id, or `null` before it registered one. */
  device: string | null
  /** Whether this browser still holds its subscription. */
  subscribed: boolean
  /** Absent where this page cannot receive push ({@link canReceivePush}). */
  register?: () => Promise<void>
  remove: (deviceId: string) => Promise<void>
}

/**
 * Loads the server's web push public key for a signed-in user and wires browser push subscription
 * registration and removal to `profileStore`.
 */
export function useProfilePush(
  userId: number | undefined,
  isMfaRequired: boolean,
): ProfilePushControls {
  const t = useAppText()
  const supported = canReceivePush()
  const [publicKey, setPublicKey] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [device, setDevice] = useState(currentPushDevice)
  const [subscribed, setSubscribed] = useState(false)
  // Whether this browser still holds its subscription, asked again whenever the list changes.
  useEffect(() => void hasPushSubscription().then(setSubscribed), [
    profileStore.pushDevices.value,
  ])

  /** Reads the key and keeps it; `null` when the server refused it or could not be reached. */
  const readKey = async (): Promise<string | null> => {
    try {
      const res = await apiFetch<PushPublicKeyResponse>(`/api/push/public-key`)
      if (!res.ok) return null
      setPublicKey(res.data.publicKey)
      return res.data.publicKey
    } catch {
      return null
    }
  }

  useEffect(() => {
    if (userId === undefined || isMfaRequired || !supported) return
    // Without the key no device can be added: the push section says so rather than offering a
    // button that does nothing.
    void readKey().then((key) => {
      if (!key) setError(t.t(PROFILE_FAILURES.pushUnavailable))
    })
  }, [userId, isMfaRequired])

  const register = async () => {
    // Before the browser asks for permission: the server refuses a guest's device anyway.
    if (isGuestSession()) {
      guestRefusal.value = `push`
      return
    }
    setError(null)
    setBusy(true)
    try {
      // A failed read on opening the page is tried again, so "Try again later" holds.
      const key = publicKey ?? await readKey()
      if (!key) return setError(t.t(PROFILE_FAILURES.pushUnavailable))
      const registration = await navigator.serviceWorker.ready
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: decodeBase64Url(key),
      })
      const deviceId = pushDeviceId()
      setDevice(deviceId)
      const result = await profileStore.registerPush(deviceId, subscriptionToPayload(subscription))
      if (!result.ok) setError(result.error || t.t(PROFILE_FAILURES.push))
    } catch (_error) {
      setError(t.t(PROFILE_FAILURES.push))
    } finally {
      setBusy(false)
    }
  }

  const remove = async (deviceId: string) => {
    setError(null)
    setBusy(true)
    const result = await profileStore.removePush(deviceId)
    setBusy(false)
    if (!result.ok) setError(result.error || t.t(PROFILE_FAILURES.pushRemove))
  }

  return {
    error,
    busy,
    device,
    subscribed,
    register: supported ? register : undefined,
    remove,
  }
}

function subscriptionToPayload(
  subscription: PushSubscription,
): PushSubscribeRequest["subscription"] {
  const json = subscription.toJSON()
  if (!json.endpoint || !json.keys?.auth || !json.keys?.p256dh) {
    throw new Error(`Invalid push subscription`)
  }
  return {
    endpoint: json.endpoint,
    expirationTime: json.expirationTime ?? null,
    keys: {
      auth: json.keys.auth,
      p256dh: json.keys.p256dh,
    },
  }
}
