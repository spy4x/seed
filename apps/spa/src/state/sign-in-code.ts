import { SIGN_IN_CODE_MINUTES } from "@domain/identity"

/**
 * The sign-in or sign-up code this tab asked for last: the address and when, in
 * `sessionStorage`, so a reload of the code step keeps the wait before a new code. The sign-in
 * address expires with the code. The server's cookie decides whether a code still waits; blocked
 * storage only loses the wait.
 */
export interface SentCode {
  email: string
  /** When the code was asked for, in milliseconds since the epoch. */
  sentAt: number
}

/** Which code step the code is for: each keeps its own. */
export type CodeKind = "sign-in" | "sign-up"

const key = (kind: CodeKind) => `${kind}-code:sent`
let expiry: ReturnType<typeof setTimeout> | undefined

/** Keeps the code just asked for. */
export function rememberSentCode(sent: SentCode, kind: CodeKind = "sign-in"): void {
  try {
    globalThis.sessionStorage?.setItem(key(kind), JSON.stringify(sent))
    if (kind === "sign-in") readSentCode()
  } catch (_blocked) {
    // Nothing kept: a reload loses only the wait.
  }
}

/** Restore the remaining lifetime on reload. A delayed timer checks the latest send again. */
export function readSentCode(kind: CodeKind = "sign-in"): SentCode | null {
  try {
    const raw = globalThis.sessionStorage?.getItem(key(kind))
    if (raw == null) return null
    const value = JSON.parse(raw)
    if (typeof value?.email === "string" && typeof value?.sentAt === "number") {
      if (kind === "sign-up") return value
      const age = Date.now() - value.sentAt
      const lifetime = SIGN_IN_CODE_MINUTES * 60_000
      if (age >= 0 && age < lifetime) {
        clearTimeout(expiry)
        expiry = setTimeout(() => readSentCode(), lifetime - age)
        return value
      }
    }
  } catch (_blocked) {
    // Unreadable records cannot restore the wait.
  }
  if (kind === "sign-in") forgetSentCode()
  return null
}

/** Forgets the code: "Use a different one", or a code was used. */
export function forgetSentCode(kind: CodeKind = "sign-in"): void {
  if (kind === "sign-in") clearTimeout(expiry)
  try {
    globalThis.sessionStorage?.removeItem(key(kind))
  } catch (_blocked) {
    // Nothing to forget.
  }
}

/**
 * The tab's record of the code the server says waits for `email`: the kept one when it names that
 * address, as typed or as the server keeps it, otherwise one sent long ago, so a new code is
 * offered at once.
 */
export function sentCodeFor(kept: SentCode | null, email: string): SentCode {
  const same = (address: string) => address.trim().toLowerCase()
  return kept && same(kept.email) === same(email)
    ? { email, sentAt: kept.sentAt }
    : { email, sentAt: 0 }
}
