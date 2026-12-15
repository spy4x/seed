import { useEffect, useState } from "preact/hooks"
import { decodeBase64Url } from "@std/encoding"
import type { PushSubscribeRequest } from "@spy4x/platform/model"
import type { PushPublicKeyResponse } from "@domain/identity"
import { useAppText } from "@ui/i18n.ts"
import { PROFILE_FAILURES } from "@ui/profile-screen.tsx"
import { apiFetch } from "../state/api.ts"
import { isGuestSession } from "../state/guest.ts"
import { guestRefusal } from "../state/guest-refusal.ts"
import { profileStore } from "../state/profile.ts"
import { currentPushDevice, hasPushSubscription, pushDeviceId } from "../state/push-device.ts"

/** State and handlers for registering and removing web push devices on the profile page. */
export interface ProfilePushControls {
  error: string | null
  busy: boolean
  /** This browser's device id, or `null` before it registered one. */
  device: string | null
  /** Whether this browser still holds its subscription. */
  subscribed: boolean
  register: () => Promise<void>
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
  const [publicKey, setPublicKey] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [device, setDevice] = useState(currentPushDevice)
  const [subscribed, setSubscribed] = useState(false)
  // Whether this browser still holds its subscription, asked again whenever the list changes.
  useEffect(() => void hasPushSubscription().then(setSubscribed), [
    profileStore.pushDevices.value,
  ])

  useEffect(() => {
    if (userId === undefined || isMfaRequired) return
    // Without the key no device can be added: the push section says so rather than offering a
    // button that does nothing.
    const pushUnavailable = () => setError(t.t(PROFILE_FAILURES.pushUnavailable))
    apiFetch<PushPublicKeyResponse>(`/api/push/public-key`).then((res) => {
      if (res.ok) setPublicKey(res.data.publicKey)
      else pushUnavailable()
    }, pushUnavailable)
  }, [userId, isMfaRequired])

  const register = async () => {
    // Before the browser asks for permission: the server refuses a guest's device anyway.
    if (isGuestSession()) {
      guestRefusal.value = `push`
      return
    }
    if (!publicKey) return setError(t.t(PROFILE_FAILURES.pushUnavailable))
    setError(null)
    setBusy(true)
    try {
      const registration = await navigator.serviceWorker.ready
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: decodeBase64Url(publicKey),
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

  return { error, busy, device, subscribed, register, remove }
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
