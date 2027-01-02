/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { runReports } from "./reports.ts"

const setup = {
  baseUrl: `https://stats.example.com`,
  token: `test-only`,
  websiteId: `0193a5b0-0000-7000-8000-000000000001`,
  goal: `try-demo`,
}

for (
  const [reason, config, args, message] of [
    [`missing credentials`, null, [], `UMAMI_API_TOKEN`],
    [`missing goal`, { ...setup, goal: null }, [], `Set SIGNALS_GOAL_EVENT`],
    [`app event`, { ...setup, goal: `signed-up` }, [`--apply`], `app`],
    [`app event trial-started`, { ...setup, goal: `trial-started` }, [`--apply`], `app`],
    [`unknown event`, { ...setup, goal: setup.baseUrl }, [], `website event`],
    [`unknown argument`, setup, [setup.token], `Usage`],
    [`duplicate apply`, setup, [`--apply`, `--apply`], `Usage`],
  ] as const
) {
  Deno.test(`reports refuse ${reason} before contacting Umami`, async () => {
    let requests = 0
    const result = await runReports(
      args,
      config && {
        ...config,
        fetch: () => {
          requests++
          throw new Error()
        },
      },
    )
    expect(result.success).toBe(false)
    expect(result.output).toContain(message)
    expect(result.output).not.toContain(setup.baseUrl)
    expect(result.output).not.toContain(setup.token)
    expect(requests).toBe(0)
  })
}

/** Save writes in memory so a second sync sees exactly what the first one sent. */
function fixture() {
  const saved = new Map([
    [`other`, { id: `other`, type: `goal`, name: `Private report` }],
    [`old`, { id: `old`, type: `goal`, name: `Signals website goal` }],
  ])
  const requests: string[] = []
  const fetch: typeof globalThis.fetch = (input, init) => {
    const url = new URL(String(input))
    requests.push(`${init?.method ?? `GET`} ${url.pathname}`)
    if (init?.method === `POST`) {
      const id = url.pathname === `/api/reports` ? `new` : url.pathname.split(`/`).at(-1)!
      saved.set(id, { ...JSON.parse(String(init.body)), id })
      return Promise.resolve(Response.json({ id }))
    }
    return Promise.resolve(Response.json({ data: [...saved.values()], count: saved.size }))
  }
  return { saved, requests, fetch }
}

Deno.test(`preview plans both changes without writing or judging a quiet website`, async () => {
  const { requests, fetch } = fixture()
  const result = await runReports([], { ...setup, fetch })
  expect(result.success).toBe(true)
  expect(result.output).toContain(`update Signals website goal`)
  expect(result.output).toContain(`create Signals website funnel`)
  expect(result.output).toContain(`inconclusive`)
  expect(result.output).not.toContain(`Private report`)
  for (const link of [`Header`, `Hero`, `Closing banner`]) {
    expect(result.output).toContain(`${link} → /try → try-demo (counts)`)
  }
  expect(requests).toEqual([`GET /api/reports`])
})

Deno.test(`a product's three sign-up links count only where the event matches`, async () => {
  const { fetch } = fixture()
  const result = await runReports([], { ...setup, fetch, goal: `sign-up` }, [
    { label: `Header`, destination: `/sign-up`, event: `try-demo` },
    { label: `Hero`, destination: `/sign-up`, event: `join` },
    { label: `Closing banner`, destination: `/sign-up`, event: `sign-up` },
  ])
  expect(result.output).toContain(`Header → /sign-up → try-demo (excluded)`)
  expect(result.output).toContain(`Hero → /sign-up → join (excluded)`)
  expect(result.output).toContain(`Closing banner → /sign-up → sign-up (counts)`)
})

Deno.test(`apply replaces both targets once and leaves unrelated reports alone`, async () => {
  const { fetch, saved, requests } = fixture()
  const config = { ...setup, fetch, goal: `join` }
  const links = [{ label: `Header`, destination: `/sign-up`, event: `join` }]
  const first = await runReports([`--apply`], config, links)
  expect(first.success).toBe(true)
  const target = { type: `event`, value: `join` }
  expect(saved.get(`old`)).toMatchObject({ parameters: target })
  expect(saved.get(`new`)).toMatchObject({
    parameters: { window: 60, steps: [{ type: `path`, value: `/*` }, target] },
  })
  const second = await runReports([`--apply`], config, links)
  expect(second.output).toContain(`unchanged Signals website goal`)
  expect(second.output).toContain(`unchanged Signals website funnel`)
  expect(requests).toEqual([
    `GET /api/reports`,
    `POST /api/reports/old`,
    `POST /api/reports`,
    `GET /api/reports`,
  ])
  expect(saved.get(`other`)).toEqual({ id: `other`, type: `goal`, name: `Private report` })
})

Deno.test(`a failed request gives safe guidance without the remote error`, async () => {
  const result = await runReports([], {
    ...setup,
    fetch: () => {
      throw new Error(`${setup.baseUrl}/private?key=${setup.token}`)
    },
  })
  expect(result.success).toBe(false)
  expect(result.output).toContain(`permissions`)
  expect(result.output).not.toContain(setup.baseUrl)
  expect(result.output).not.toContain(setup.token)
})
