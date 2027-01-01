import { expect } from "@std/expect"
import { checked, pipelinePages, reuse } from "./ci-check.ts"

const head = { number: 8, ref: `refs/pull/3/merge`, commit: `abc`, branch: `main` }
const earlier = { ...head, number: 7, status: `success`, event: `pull_request` }

Deno.test(`#1733 reuse a green check only on this pull request, target and head`, () => {
  expect(checked(head, [earlier])).toBe(true)
  for (
    const change of [
      { number: 8 },
      { ref: `refs/pull/4/merge` },
      { branch: `other` },
      { commit: `def` },
      { status: `failure` },
      { status: `running` },
      { status: `canceled` },
      { event: `push` },
    ]
  ) expect(checked(head, [{ ...earlier, ...change }])).toBe(false)
})

Deno.test(`#1733 a running WIP must finish green before promotion can reuse it`, async () => {
  const delays: number[] = []
  let calls = 0
  expect(
    await reuse(head, () =>
      Promise.resolve([
        { ...earlier, status: ++calls === 1 ? `running` : `success` },
      ]), (ms) => {
      delays.push(ms)
      return Promise.resolve()
    }),
  ).toBe(true)
  expect(delays).toEqual([60000])
  expect(
    await reuse(
      head,
      () => Promise.resolve([{ ...earlier, status: `running` }]),
      () => Promise.resolve(),
    ),
  ).toBe(false)
})

const other = { ...earlier, status: `failure` }
const full = (): typeof earlier[] => Array.from({ length: 50 }, () => other)

Deno.test(`#1910 a passed check on page 2 of the pipelines is found`, async () => {
  const runs = await pipelinePages((page) => Promise.resolve(page === 1 ? full() : [earlier]))
  expect(runs.length).toBe(51)
  expect(checked(head, runs)).toBe(true)
})

Deno.test(`#1910 paging stops at a page shorter than 50`, async () => {
  const pages: number[] = []
  const runs = await pipelinePages((page) => {
    pages.push(page)
    return Promise.resolve(page === 1 ? full() : [earlier])
  })
  expect(pages).toEqual([1, 2])
  expect(runs.length).toBe(51)
})

Deno.test(`#1910 a failed page 2 keeps the runs of page 1`, async () => {
  const runs = await pipelinePages((page) => Promise.resolve(page === 1 ? full() : undefined))
  expect(runs.length).toBe(50)
})

Deno.test(`#1910 a failed page 1 gives no runs`, async () => {
  expect(await pipelinePages(() => Promise.resolve(undefined))).toEqual([])
})

Deno.test(`#1910 paging reads at most 20 pages when every page is full`, async () => {
  let calls = 0
  const runs = await pipelinePages(() => {
    calls++
    return Promise.resolve(full())
  })
  expect(calls).toBe(20)
  expect(runs.length).toBe(1000)
})
