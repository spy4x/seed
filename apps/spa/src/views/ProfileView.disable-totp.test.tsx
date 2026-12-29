import { expect } from "@std/expect"
import { afterAll, afterEach, beforeEach, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { options, render } from "preact"
import { act } from "preact/test-utils"
import { Router } from "wouter-preact"
import { memoryLocation } from "wouter-preact/memory-location"
import { TwoFactorProof } from "@ui/auth/two-factor.ts"
import { ProfileScreen, type ProfileScreenProps } from "@ui/profile/profile-screen.tsx"
import { ProfileView } from "./ProfileView.tsx"

const window = new Window({ url: `http://app.localhost/profile/security` })
const original = { document: globalThis.document, location: globalThis.location, fetch }
const previous = options.vnode
let screen: ProfileScreenProps
let response: Promise<Response>
let sent: unknown[]

beforeEach(async () => {
  // Exercise the view's callback directly, including choices the dialog does not yet offer.
  options.vnode = (node) => {
    if (node.type === ProfileScreen) screen = node.props as typeof node.props & ProfileScreenProps
    previous?.(node)
  }
  Object.assign(globalThis, { document: window.document, location: window.location })
  sent = []
  response = Promise.resolve(Response.json({ success: true }))
  globalThis.fetch = (input, init) => {
    sent.push([String(input), init?.body])
    return response
  }
  const { hook } = memoryLocation({ path: `/profile/security` })
  await act(() =>
    render(
      <Router hook={hook}>
        <ProfileView section="security" />
      </Router>,
      document.body,
    )
  )
})

afterEach(async () => {
  await act(() => render(null, document.body))
  options.vnode = previous
  Object.assign(globalThis, original)
})

afterAll(() => window.happyDOM.close())

describe(`ProfileView turning off two-factor`, () => {
  for (
    const [name, proof, typed, body] of [
      [`passkey with an empty field`, TwoFactorProof.Passkey, ``, {}],
      [`passkey with stale text`, TwoFactorProof.Passkey, `old password`, {}],
      [`code`, TwoFactorProof.Code, `123456`, { otp: `123456` }],
      [`password`, TwoFactorProof.Password, `long enough`, { password: `long enough` }],
    ] as const
  ) {
    it(`sends only the selected ${name}, keeps text on refusal and clears it on success`, async () => {
      await act(() => screen.onValueChange(`twoFactorProof`, typed))
      if (proof === TwoFactorProof.Passkey) {
        await act(() => screen.onDisableTotp!(TwoFactorProof.Code))
        expect(screen.errors.fields.twoFactorProof).toBeTruthy()
        expect(sent).toEqual([])
      }

      for (const ok of [false, true]) {
        const reply = Promise.withResolvers<Response>()
        response = reply.promise
        let request: Promise<void>
        await act(() => {
          request = Promise.resolve(screen.onDisableTotp!(proof))
        })
        expect(sent.splice(0)).toEqual([[`/api/auth/totp/disconnect`, JSON.stringify(body)]])
        expect(screen.errors.fields.twoFactorProof).toBeUndefined()
        expect(screen.errors.totp).toBeNull()
        expect(screen.pending.totp).toBe(true)
        await act(async () => {
          reply.resolve(
            ok
              ? Response.json({ success: true })
              : Response.json({ error: `Refused` }, { status: 400 }),
          )
          await request
        })
        expect(screen.pending.totp).toBe(false)
        expect(screen.errors.totp).toBe(ok ? null : `Refused`)
        expect(screen.values.twoFactorProof).toBe(ok ? `` : typed)
      }
    })
  }

  for (const proof of [TwoFactorProof.Code, TwoFactorProof.Password]) {
    const name = TwoFactorProof[proof].toLowerCase()
    it(`rejects an invalid ${name} at the field without submitting`, async () => {
      await act(() => screen.onValueChange(`twoFactorProof`, `123`))
      await act(() => screen.onDisableTotp!(proof))
      expect(screen.errors.fields.twoFactorProof).toBeTruthy()
      expect(sent).toEqual([])
      expect(screen.pending.totp).toBe(false)
    })
  }
})
