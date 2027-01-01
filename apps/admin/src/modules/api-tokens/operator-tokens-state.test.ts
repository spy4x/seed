import { expect } from "@std/expect"
import { it } from "@std/testing/bdd"
import { createToastStore } from "@spy4x/preact-signals/toast"
import { ApiTokenAccess } from "@domain/api-tokens"
import { UserRole } from "@domain/identity"
import type { OperatorToken } from "@domain/operator-tokens"
import type { AdminApiResult, AdminFetch } from "../../state.ts"
import { createOperatorTokensState } from "./operator-tokens-state.ts"

const token: OperatorToken = {
  id: "01920000-0000-7000-8000-000000000001",
  name: "Support bot",
  role: UserRole.OPERATOR,
  access: ApiTokenAccess.READ,
  createdBy: 1,
  createdAt: "2026-10-01T10:00:00.000Z",
  expiresAt: "2026-12-30T10:00:00.000Z",
  lastUsedAt: null,
}
const PATH = `/api/admin/operator-tokens`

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
      ? ok({ token, secret: "tpo_sentinel" }, 201)
      : ok(null, 204)
    return answer(call, body) ?? Promise.resolve(fallback)
  }) as AdminFetch
  return { request, calls, bodies }
}

it("reads the live tokens", async () => {
  const { request, calls } = fakeRequest()
  const state = createOperatorTokensState(request, createToastStore())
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
  const state = createOperatorTokensState(request, createToastStore())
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
  const state = createOperatorTokensState(request, createToastStore())
  expect(state.demo.value).toBe(null)
  await state.readDemo()
  expect(state.demo.value).toBe(true)
})

it("knows the operator may manage tokens outside the demo, and asks only once", async () => {
  const { request, calls } = fakeRequest()
  const state = createOperatorTokensState(request, createToastStore())
  await state.readDemo()
  await state.readDemo()
  expect(state.demo.value).toBe(false)
  expect(calls).toEqual([`GET /api/auth/demo`])
})

it("revokes the confirmed token, says so in a toast and reads the list again", async () => {
  const toasts = createToastStore()
  const { request, calls } = fakeRequest()
  const state = createOperatorTokensState(request, toasts)
  state.ask(token)
  await state.confirmRevoke()
  expect(calls).toEqual([`DELETE ${PATH}/${token.id}`, `GET ${PATH}`])
  expect(state.confirm.value).toEqual({ target: null, error: null, pending: false })
  expect(toasts.list.value.map((toast) => toast.body)).toEqual([`Support bot revoked.`])
})

for (
  const [status, reason] of [[404, `TOKEN_NOT_FOUND`], [409, `TOKEN_ALREADY_REVOKED`]] as const
) {
  it(`keeps the dialog open with the refusal on ${reason}, and reads the list again`, async () => {
    const { request, calls } = fakeRequest((call) =>
      call.startsWith(`DELETE`)
        ? Promise.resolve(fail(status, { message: "This token is gone.", reason }))
        : undefined
    )
    const state = createOperatorTokensState(request, createToastStore())
    state.ask(token)
    await state.confirmRevoke()
    expect(state.confirm.value).toEqual({
      target: token,
      error: "This token is gone.",
      pending: false,
    })
    expect(calls).toEqual([`DELETE ${PATH}/${token.id}`, `GET ${PATH}`])
  })
}

it("names an empty name and password before sending anything", async () => {
  const { request, calls } = fakeRequest()
  const state = createOperatorTokensState(request, createToastStore())
  state.startCreate()
  state.setValue(`name`, `   `)
  await state.create()
  expect(calls).toEqual([])
  expect(state.errors.value).toEqual({
    name: "Fill this in.",
    role: null,
    password: "Fill this in.",
    form: null,
  })
})

it("starts the form read-only, for 90 days, with the lowest role", () => {
  const { request } = fakeRequest()
  const state = createOperatorTokensState(request, createToastStore())
  state.startCreate()
  expect(state.values.value).toEqual({
    name: ``,
    role: UserRole.OPERATOR,
    access: ApiTokenAccess.READ,
    expiresInDays: 90,
    password: ``,
  })
})

it("creates a token with every field, and keeps its secret only until Done", async () => {
  const { request, bodies } = fakeRequest()
  const state = createOperatorTokensState(request, createToastStore())
  state.startCreate()
  state.setValue(`name`, `Support bot`)
  state.setValue(`role`, UserRole.SUPERVISOR)
  state.setValue(`access`, ApiTokenAccess.WRITE)
  state.setValue(`expiresInDays`, 365)
  state.setValue(`password`, `Passw0rd!`)
  await state.create()
  expect(bodies).toEqual([{
    name: `Support bot`,
    role: UserRole.SUPERVISOR,
    access: ApiTokenAccess.WRITE,
    expiresInDays: 365,
    password: `Passw0rd!`,
  }])
  expect(state.created.value?.secret).toBe(`tpo_sentinel`)
  expect(state.values.value.password).toBe(``)
  state.dismissSecret()
  expect(state.created.value).toBe(null)
})

it("forgets a secret shown before when the create page opens again", async () => {
  const { request } = fakeRequest()
  const state = createOperatorTokensState(request, createToastStore())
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
  const state = createOperatorTokensState(request, createToastStore())
  state.setValue(`name`, `Support bot`)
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
    role: null,
    password: "Wrong password. Try again.",
    form: null,
  })
  expect(state.values.value.password).toBe(``)
  expect(state.values.value.name).toBe(`Support bot`)
})

it("puts a refused name under the name field", async () => {
  const state = await refusedCreate({
    message: "Remove line breaks and invisible characters.",
    reason: "INVALID_REQUEST",
    fields: { name: { code: "unsafeCharacters" } },
  })
  expect(state.errors.value).toEqual({
    name: "Remove line breaks and invisible characters.",
    role: null,
    password: null,
    form: null,
  })
})

it("puts a role above the operator's own under the role field", async () => {
  const state = await refusedCreate(
    { message: "A token's role can be no higher than your own.", reason: "ROLE_TOO_HIGH" },
    403,
  )
  expect(state.errors.value).toEqual({
    name: null,
    role: "A token's role can be no higher than your own.",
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
    role: null,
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
  const offline = createOperatorTokensState(request, createToastStore())
  offline.setValue(`name`, `A`)
  offline.setValue(`password`, `p`)
  await offline.create()
  expect(offline.errors.value.form).toBe("Something went wrong. Try again.")
  expect(offline.creating.value).toBe(false)
})
