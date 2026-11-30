import { expect } from "@std/expect"
import { it } from "@std/testing/bdd"
import { createToastStore } from "@spy4x/preact-signals/toast"
import type { BlogUploadToken } from "@domain/blog"
import type { AdminApiResult, AdminFetch } from "../../state.ts"
import { createUploadTokensState } from "./upload-tokens-state.ts"

const token: BlogUploadToken = {
  id: "01920000-0000-7000-8000-000000000001",
  name: "Studio laptop",
  createdBy: 1,
  createdAt: "2026-10-01T10:00:00.000Z",
  expiresAt: "2026-12-30T10:00:00.000Z",
  lastUsedAt: null,
}
const PATH = `/api/admin/blog/upload-tokens`

const ok = <T>(data: T, status = 200) => ({ ok: true, status, data }) as AdminApiResult<T>
const fail = <T>(status: number, error: Record<string, unknown>) =>
  ({ ok: false, status, error: { status, ...error } }) as AdminApiResult<T>

type Answer = (call: string, body: unknown) => Promise<AdminApiResult<unknown>> | undefined

/** A `request` that answers from `answer` (or a plain success) and records each call and body. */
function fakeRequest(answer: Answer = () => undefined) {
  const calls: string[] = []
  const bodies: unknown[] = []
  const request = ((path: string, init?: RequestInit) => {
    const call = `${init?.method ?? "GET"} ${path}`
    calls.push(call)
    const body = init?.body ? JSON.parse(String(init.body)) : undefined
    if (body !== undefined) bodies.push(body)
    const fallback = call === `GET ${PATH}`
      ? ok({ tokens: [token] })
      : call === `GET /api/auth/demo`
      ? ok({ admin: null })
      : call === `POST ${PATH}`
      ? ok({ token, secret: "tpu_secret" }, 201)
      : ok(null, 204)
    return answer(call, body) ?? Promise.resolve(fallback)
  }) as AdminFetch
  return { request, calls, bodies }
}

it("reads the live tokens", async () => {
  const { request, calls } = fakeRequest()
  const state = createUploadTokensState(request, createToastStore())
  await state.load()
  expect(calls).toEqual([`GET ${PATH}`])
  expect(state.list.value).toEqual({ tokens: [token], pending: false, error: null })
})

it("keeps the list it has and says why when a read fails, the network included", async () => {
  let down = false
  const { request } = fakeRequest((call) => {
    if (call !== `GET ${PATH}` || !down) return undefined
    return Promise.reject(new TypeError("Failed to fetch"))
  })
  const state = createUploadTokensState(request, createToastStore())
  await state.load()
  down = true
  await state.load()
  expect(state.list.value.tokens).toEqual([token])
  expect(state.list.value.error).toBe("Something went wrong. Try again.")
})

it("knows the operator is the public demo's admin when the demo's address is theirs", async () => {
  const { request } = fakeRequest((call) =>
    call === `GET /api/auth/demo`
      ? Promise.resolve(ok({ admin: { email: "demo-admin@example.com", password: "x" } }))
      : call === `GET /api/auth/email`
      ? Promise.resolve(ok({ email: "Demo-Admin@example.com", proven: true, pending: null }))
      : undefined
  )
  const state = createUploadTokensState(request, createToastStore())
  expect(state.demo.value).toBe(null)
  await state.readDemo()
  expect(state.demo.value).toBe(true)
})

it("knows the operator may manage tokens outside the demo, and asks only once", async () => {
  const { request, calls } = fakeRequest()
  const state = createUploadTokensState(request, createToastStore())
  await state.readDemo()
  await state.readDemo()
  expect(state.demo.value).toBe(false)
  expect(calls).toEqual([`GET /api/auth/demo`])
})

it("knows another operator in the demo may manage tokens", async () => {
  const { request } = fakeRequest((call) =>
    call === `GET /api/auth/demo`
      ? Promise.resolve(ok({ admin: { email: "demo-admin@example.com", password: "x" } }))
      : call === `GET /api/auth/email`
      ? Promise.resolve(ok({ email: "admin@example.com", proven: true, pending: null }))
      : undefined
  )
  const state = createUploadTokensState(request, createToastStore())
  await state.readDemo()
  expect(state.demo.value).toBe(false)
})

it("revokes the confirmed token, says so in a toast and reads the list again", async () => {
  const toasts = createToastStore()
  const { request, calls } = fakeRequest()
  const state = createUploadTokensState(request, toasts)
  state.ask(token)
  await state.confirmRevoke()
  expect(calls).toEqual([`DELETE ${PATH}/${token.id}`, `GET ${PATH}`])
  expect(state.confirm.value).toEqual({ target: null, error: null, pending: false })
  expect(toasts.list.value.map((toast) => toast.body)).toEqual([`Studio laptop revoked.`])
})

it("keeps the dialog open with the refusal when the token is gone, and reads the list again", async () => {
  const { request, calls } = fakeRequest((call) =>
    call.startsWith(`DELETE`)
      ? Promise.resolve(fail(404, {
        message: "This token no longer exists.",
        reason: "TOKEN_NOT_FOUND",
      }))
      : undefined
  )
  const state = createUploadTokensState(request, createToastStore())
  state.ask(token)
  await state.confirmRevoke()
  expect(state.confirm.value).toEqual({
    target: token,
    error: "This token no longer exists.",
    pending: false,
  })
  expect(calls).toEqual([`DELETE ${PATH}/${token.id}`, `GET ${PATH}`])
})

it("names an empty name and password before sending anything", async () => {
  const { request, calls } = fakeRequest()
  const state = createUploadTokensState(request, createToastStore())
  state.startCreate()
  state.setValue(`name`, `   `)
  await state.create()
  expect(calls).toEqual([])
  expect(state.errors.value).toEqual({
    name: "Fill this in.",
    password: "Fill this in.",
    form: null,
  })
})

it("creates a token with the name, lifetime and password, and keeps its secret until Done", async () => {
  const { request, bodies } = fakeRequest()
  const state = createUploadTokensState(request, createToastStore())
  state.startCreate()
  state.setValue(`name`, `Studio laptop`)
  state.setValue(`expiresInDays`, 365)
  state.setValue(`password`, `Passw0rd!`)
  await state.create()
  expect(bodies).toEqual([{ name: `Studio laptop`, expiresInDays: 365, password: `Passw0rd!` }])
  expect(state.created.value?.secret).toBe(`tpu_secret`)
  expect(state.values.value.password).toBe(``)
  state.dismissSecret()
  expect(state.created.value).toBe(null)
})

it("forgets a secret shown before when the create page opens again", async () => {
  const { request } = fakeRequest()
  const state = createUploadTokensState(request, createToastStore())
  state.setValue(`name`, `A`)
  state.setValue(`password`, `p`)
  await state.create()
  state.startCreate()
  expect(state.created.value).toBe(null)
})

/** Fills the form and sends it against an API that refuses with `error`. */
async function refusedCreate(error: Record<string, unknown>, status = 400) {
  const { request } = fakeRequest((call) =>
    call === `POST ${PATH}` ? Promise.resolve(fail(status, error)) : undefined
  )
  const state = createUploadTokensState(request, createToastStore())
  state.setValue(`name`, `Studio laptop`)
  state.setValue(`password`, `wrong`)
  await state.create()
  return state
}

it("puts a wrong password under the password field and empties it", async () => {
  const state = await refusedCreate({
    message: "Wrong password. Try again.",
    reason: "PASSWORD_INVALID",
  })
  expect(state.errors.value).toEqual({
    name: null,
    password: "Wrong password. Try again.",
    form: null,
  })
  expect(state.values.value.password).toBe(``)
  expect(state.values.value.name).toBe(`Studio laptop`)
})

it("puts a refused name under the name field", async () => {
  const state = await refusedCreate({
    message: "Remove line breaks and invisible characters.",
    reason: "INVALID_REQUEST",
    fields: { name: { code: "unsafeCharacters" } },
  })
  expect(state.errors.value).toEqual({
    name: "Remove line breaks and invisible characters.",
    password: null,
    form: null,
  })
})

it("puts too many wrong passwords, the demo's refusal and a failed network under the form", async () => {
  const locked = await refusedCreate(
    {
      message: "Too many wrong passwords. Wait a while and try again.",
      reason: "PASSWORD_LOCKED",
    },
    429,
  )
  expect(locked.errors.value).toEqual({
    name: null,
    password: null,
    form: "Too many wrong passwords. Wait a while and try again.",
  })
  const demo = await refusedCreate(
    { message: "Not available in the public demo", reason: "DEMO_REFUSED" },
    403,
  )
  expect(demo.errors.value.form).toBe("Not available in the public demo")

  const { request } = fakeRequest((call) =>
    call === `POST ${PATH}` ? Promise.reject(new TypeError("Failed to fetch")) : undefined
  )
  const offline = createUploadTokensState(request, createToastStore())
  offline.setValue(`name`, `A`)
  offline.setValue(`password`, `p`)
  await offline.create()
  expect(offline.errors.value.form).toBe("Something went wrong. Try again.")
  expect(offline.creating.value).toBe(false)
})
