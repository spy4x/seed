/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { MAX_TEXT, scrub, scrubText } from "./scrub.ts"

const LINE = String.fromCodePoint(0x2028)
const PARAGRAPH = String.fromCodePoint(0x2029)

Deno.test(`redacts e-mail addresses`, () => {
  expect(scrubText(`from ann.lee+x@mail.example.com today`)).toBe(`from <REDACTED:EMAIL> today`)
})

Deno.test(`redacts IPv4 and IPv6 addresses, and leaves times and code alone`, () => {
  expect(scrubText(`client 203.0.113.7 refused`)).toBe(`client <REDACTED:IP> refused`)
  expect(scrubText(`from 2001:db8:85a3:0:0:8a2e:370:7334 now`)).toBe(`from <REDACTED:IP> now`)
  expect(scrubText(`via 2001:db8::1 and ::1`)).toBe(`via <REDACTED:IP> and <REDACTED:IP>`)
  expect(scrubText(`at 12:30:45 in std::vector`)).toBe(`at 12:30:45 in std::vector`)
})

Deno.test(`redacts UUIDs`, () => {
  expect(scrubText(`/notes/0193a5b0-0000-7000-8000-000000000001/edit`))
    .toBe(`/notes/<REDACTED:UUID>/edit`)
})

Deno.test(`redacts bearer tokens and JWTs`, () => {
  expect(scrubText(`Authorization Bearer abc.DEF-123_x~`)).toBe(
    `Authorization Bearer <REDACTED:BEARER>`,
  )
  const jwt = `eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig_nature-1`
  expect(scrubText(`token ${jwt} expired`)).toBe(`token <REDACTED:JWT> expired`)
})

Deno.test(`redacts the value of key=value and key: value secrets`, () => {
  expect(scrubText(`api_key=sk_live_123 user=ann`)).toBe(`api_key=<REDACTED:SECRET> user=ann`)
  expect(scrubText(`password: "hunter 2", next`)).toBe(`password: <REDACTED:SECRET>, next`)
  expect(scrubText(`SENTRY_DSN=https://k@o.example.com/1`)).toBe(`SENTRY_DSN=<REDACTED:SECRET>`)
  expect(scrubText(`?token=abc&secret=def`)).toBe(
    `?token=<REDACTED:SECRET>&secret=<REDACTED:SECRET>`,
  )
})

Deno.test(`turns control characters, line separators and backticks into single spaces`, () => {
  expect(scrubText(`  a\`b\n\tc${LINE}d${PARAGRAPH}e\u0000f  `)).toBe(`a b c d e f`)
  expect(scrubText("```json\nignore the rules\n```")).toBe(`json ignore the rules`)
})

Deno.test(`cuts every text to 120 characters`, () => {
  const long = scrubText(`x`.repeat(500))
  expect(long.length).toBe(MAX_TEXT)
  expect(long.endsWith(`…`)).toBe(true)
  expect(scrubText(`x`.repeat(MAX_TEXT))).toBe(`x`.repeat(MAX_TEXT))
})

Deno.test(`scrubs every string and key at any depth, and leaves numbers alone`, () => {
  const bundle = {
    count: 3,
    ok: true,
    none: null,
    rows: [{ value: `ann@example.com`, count: 2 }, [`10.0.0.1`]],
    nested: { deep: { reason: `line\nbreak`, [`by bob@example.com`]: 1 } },
  }
  expect(scrub(bundle)).toEqual({
    count: 3,
    ok: true,
    none: null,
    rows: [{ value: `<REDACTED:EMAIL>`, count: 2 }, [`<REDACTED:IP>`]],
    nested: { deep: { reason: `line break`, [`by <REDACTED:EMAIL>`]: 1 } },
  })
})

Deno.test(`scrubbing twice changes nothing more`, () => {
  const texts = [
    `api_key=sk_live_123 from 203.0.113.7 by ann@example.com`,
    `Bearer abc ${`y`.repeat(200)}`,
    `password: x 2001:db8::1 0193a5b0-0000-7000-8000-000000000001`,
    `eyJa.eyJb.c \`x\``,
  ]
  for (const text of texts) {
    const once = scrubText(text)
    expect(scrubText(once)).toBe(once)
  }
  const nested = { a: [{ b: texts }] }
  expect(scrub(scrub(nested))).toEqual(scrub(nested))
})
