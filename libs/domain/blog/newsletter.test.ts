/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { isNewsletterHeld } from "./+lib.ts"

Deno.test(`a newsletter is held once its live post is over 7 days old and unsent`, () => {
  const now = Date.parse(`2026-11-10T00:00:00.000Z`)
  const post = {
    status: `published`,
    newsletterList: `news`,
    newsletterSentAt: null,
    publishAt: `2026-11-02T23:59:59.999Z`,
  }
  expect(isNewsletterHeld(post, now)).toBe(true)
  for (
    const other of [
      { publishAt: `2026-11-03T00:00:00.000Z` },
      { publishAt: null },
      { status: `scheduled` },
      { status: `draft` },
      { newsletterList: null },
      { newsletterSentAt: `2026-11-03T00:00:00.000Z` },
    ]
  ) {
    expect(isNewsletterHeld({ ...post, ...other }, now)).toBe(false)
  }
})
