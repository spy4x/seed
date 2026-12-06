import { isIosDevice, isIosInAppBrowser } from "@spy4x/preact-signals/install-prompt"

/**
 * The device whose install steps the `/app` page puts first: an iPhone or iPad, one inside another
 * app's browser (Instagram, Gmail), an Android phone, a computer, or `unknown` for a crawler or an
 * agent that names no device.
 */
export type InstallDevice = `ios` | `ios-in-app` | `android` | `desktop` | `unknown`

/**
 * The longest part of a user agent read, in characters. Real ones are under 500; the header is
 * the visitor's to write, so a padded one costs no more than this.
 */
const MAX_AGENT_LENGTH = 512

/** The words a computer's browser names its system by: Windows, a Mac, Linux, ChromeOS. */
const DESKTOP_AGENT = /Windows NT|Macintosh|X11|CrOS/

/**
 * Reads the device from a request's `User-Agent`. iOS comes from preact-signals' checks, which see
 * no touch points on the server, so an iPad asking for desktop pages counts as a computer.
 * Android is checked before the computer words, because Android agents also say `Linux`.
 */
export function installDevice(userAgent: string | null): InstallDevice {
  const agent = (userAgent ?? ``).slice(0, MAX_AGENT_LENGTH)
  const navigator = { userAgent: agent }
  if (isIosInAppBrowser(navigator)) return `ios-in-app`
  if (isIosDevice(navigator)) return `ios`
  if (agent.includes(`Android`)) return `android`
  if (DESKTOP_AGENT.test(agent)) return `desktop`
  return `unknown`
}
