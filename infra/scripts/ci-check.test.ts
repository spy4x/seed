import { expect } from "@std/expect"
import { checked, reuse } from "./ci-check.ts"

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
