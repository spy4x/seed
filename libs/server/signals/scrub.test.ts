/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { MAX_TEXT, scrub, scrubText } from "./scrub.ts"

const LINE = String.fromCodePoint(0x2028)
const PARAGRAPH = String.fromCodePoint(0x2029)

Deno.test(`redacts e-mail addresses`, () => {
  expect(scrubText(`from ann.lee+x@mail.example.com today`)).toBe(`from <REDACTED:EMAIL> today`)
})

Deno.test(`leaves no tail of a webhook secret or restricted key`, () => {
  for (const tail of [`+tail/x=`, `/tail`, `_tail`, `-tail`]) {
    for (const start of [`whsec_`, `rk_live_`]) {
      expect(scrubText(`secret=${start}abcdefgh12${tail}`)).toBe(`secret=<REDACTED:SECRET>`)
    }
    expect(scrubText(`got whsec_abcdefgh12${tail} here`)).toBe(`got <REDACTED:SECRET> here`)
  }
})

Deno.test(`redacts every e-mail address of a joined list`, () => {
  for (const joint of [`%2C`, `%20`, `+`, `-`, `_`, `,`]) {
    expect(scrubText(`to=ann@example.com${joint}bob@example.org`)).not.toMatch(/ann|bob|example/)
  }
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

Deno.test(`redacts the user and password in any URL, whether its host has a dot or not`, () => {
  expect(scrubText(`Invalid URL: 'postgres://reader:p4ssAb/Cd+Ef=@db:5432/app'`)).toBe(
    `Invalid URL: 'postgres://<REDACTED:URL_CREDENTIALS>@db:5432/app'`,
  )
  expect(scrubText(`via https://ann:pw@stats.example.com/api`)).toBe(
    `via https://<REDACTED:URL_CREDENTIALS>@stats.example.com/api`,
  )
})

Deno.test(`redacts the password in a URL whose user name is empty`, () => {
  expect(scrubText(`redis://:s3cret@cache:6379 refused`)).toBe(
    `redis://<REDACTED:URL_CREDENTIALS>@cache:6379 refused`,
  )
})

Deno.test(`leaves a URL with a port and an at sign in its query unchanged`, () => {
  expect(scrubText(`http://host:8080/a?x=a@b`)).toBe(`http://host:8080/a?x=a@b`)
})

Deno.test(`still redacts the credentials of a URL that has a port and an at sign in its query`, () => {
  expect(scrubText(`http://u:pw@host:8080/a?x=a@b`)).toBe(
    `http://<REDACTED:URL_CREDENTIALS>@b`,
  )
})

Deno.test(`redacts GitHub, Stripe and Slack tokens by their prefix`, () => {
  const cases: [string, string][] = [
    [`ghp_abcdefghijklmnopqrstuvwxyz0123456789`, `<REDACTED:SECRET>`],
    [`github_pat_11ABCDEFG0abcdefghijkl_mnopqrstuvwxyz`, `<REDACTED:SECRET>`],
    [`sk_live_51Habcdefghijklmn`, `<REDACTED:SECRET>`], // gitleaks:allow
    [`sk_test_51Habcdefghijklmn`, `<REDACTED:SECRET>`], // gitleaks:allow
    [`xoxb-123-456-abc`, `<REDACTED:SECRET>`],
    [
      `failed with ghp_abcdefghijklmnopqrstuvwxyz0123456789 today`,
      `failed with <REDACTED:SECRET> today`,
    ],
  ]
  for (const [text, expected] of cases) {
    expect(scrubText(text), text).toBe(expected)
    expect(scrubText(expected), text).toBe(expected)
  }
})

Deno.test(`redacts Stripe's restricted keys and webhook secrets by their prefix`, () => {
  for (const prefix of [`rk_live`, `rk_test`, `whsec`]) {
    expect(scrubText(`failed for ${prefix}_${`a1B2`.repeat(5)} today`)).toBe(
      `failed for <REDACTED:SECRET> today`,
    )
  }
})

Deno.test(`scrubs the longest log message in well under a second, whatever it repeats`, () => {
  for (
    const part of [
      `key.`,
      `token-`,
      `a.`,
      `a@`,
      `eyJa.`,
      `a://b:c`,
      `tpl_`,
      `Authorization":`,
      `Authorization\\":\\"[`,
      `Authorization\\",\\"value\\":\\"`,
      `Authorization: `,
    ]
  ) {
    const start = performance.now()
    scrubText(part.repeat(4_096).slice(0, 4_096))
    expect(performance.now() - start, part).toBeLessThan(1_000)
  }
})

Deno.test(`redacts standalone API, operator and upload tokens through their last character`, () => {
  for (const prefix of [`tpl_`, `tpo_`, `tpu_`]) {
    const short = prefix + `a`.repeat(21)
    expect(scrubText(`${prefix} ${short}`)).toBe(`${prefix} ${short}`)
    for (const end of [`Q`, `-`, `_`]) {
      const token = short + end
      expect(scrubText(`(${token}), ${token}!`)).toBe(`(<REDACTED:SECRET>), <REDACTED:SECRET>!`)
      expect(scrubText(`Bearer ${token}`)).toBe(`Bearer <REDACTED:BEARER>`)
      expect(scrubText(`secret=${token}/tail`)).toBe(`secret=<REDACTED:SECRET>`)
    }
  }
  const overlap = `tpl_a-sk_live_${`b`.repeat(12)}`
  expect(scrubText(overlap)).toBe(`<REDACTED:SECRET>`)
  expect(scrubText(`Authorization: Basic ${overlap}/tail`)).toBe(
    `Authorization: Basic <REDACTED:BASIC>`,
  )
  expect(scrubText(``)).toBe(``)
})

Deno.test(`redacts Basic credentials in quoted and plain authorization fields`, () => {
  for (
    const field of [`Authorization: `, `authorization=`, `"AUTHORIZATION": "`, `'Authorization'='`]
  ) {
    expect(scrubText(`${field}bAsIc ab+/cd==`)).toBe(`${field}Basic <REDACTED:BASIC>`)
  }
})

Deno.test(`redacts Basic credentials in double-encoded JSON, header pairs and array-valued headers`, () => {
  const basic = `YW5uOmh1bnRlcjI=`
  const cases: [string, string][] = [
    [
      JSON.stringify(JSON.stringify({ Authorization: `Basic ${basic}` })),
      JSON.stringify(JSON.stringify({ Authorization: `Basic <REDACTED:BASIC>` })),
    ],
    [
      JSON.stringify({ name: `Authorization`, value: `Basic ${basic}` }),
      JSON.stringify({ name: `Authorization`, value: `Basic <REDACTED:BASIC>` }),
    ],
    [
      JSON.stringify(JSON.stringify({ name: `Authorization`, value: `Basic ${basic}` })),
      JSON.stringify(JSON.stringify({ name: `Authorization`, value: `Basic <REDACTED:BASIC>` })),
    ],
    [
      JSON.stringify({ name: `authorization`, value: `bAsIc ${basic}` }),
      JSON.stringify({ name: `authorization`, value: `Basic <REDACTED:BASIC>` }),
    ],
    [
      JSON.stringify({ Authorization: [`Basic ${basic}`] }),
      JSON.stringify({ Authorization: [`Basic <REDACTED:BASIC>`] }),
    ],
    [
      JSON.stringify(JSON.stringify({ Authorization: [`Basic ${basic}`] })),
      JSON.stringify(JSON.stringify({ Authorization: [`Basic <REDACTED:BASIC>`] })),
    ],
    [
      `{"Authorization": [ "Basic ${basic}" ]}`,
      `{"Authorization": [ "Basic <REDACTED:BASIC>" ]}`,
    ],
    [
      JSON.stringify({ Authorization: `Basic ${basic}` }),
      JSON.stringify({ Authorization: `Basic <REDACTED:BASIC>` }),
    ],
  ]
  for (const [text, expected] of cases) {
    const once = scrubText(text)
    expect(once, text).toBe(expected)
    expect(scrubText(once), text).toBe(once)
  }
})

Deno.test(`leaves non-header Basic prose unchanged`, () => {
  for (
    const text of [`Basic auth failed`, `Basic plan expired`, `Authorization failed. Basic ok`]
  ) {
    expect(scrubText(text), text).toBe(text)
  }
})

Deno.test(`redacts native tokens after encoded delimiters, identifiers and other tokens`, () => {
  const body = `aB9-_`.repeat(4) + `_Q`
  const [api, operator, upload] = [`tpl_`, `tpo_`, `tpu_`].map((p) => p + body)
  const cases: [string, string][] = [
    [`x%3D${api}`, `x%3D<REDACTED:SECRET>`],
    [`x%3D${operator}`, `x%3D<REDACTED:SECRET>`],
    [`x%3D${upload}`, `x%3D<REDACTED:SECRET>`],
    [`Bearer%20${api}`, `Bearer%20<REDACTED:SECRET>`],
    [`id_${api}`, `id_<REDACTED:SECRET>`],
    [`id_${operator}`, `id_<REDACTED:SECRET>`],
    [`id_${upload}`, `id_<REDACTED:SECRET>`],
    [`${api}${operator}`, `<REDACTED:SECRET><REDACTED:SECRET>`],
    [`${operator}${upload}`, `<REDACTED:SECRET><REDACTED:SECRET>`],
  ]
  for (const [text, expected] of cases) {
    const once = scrubText(text)
    expect(once, text).toBe(expected)
    expect(scrubText(once), text).toBe(once)
  }
  const shortJoined = `id_tpl_${`a`.repeat(21)}`
  expect(scrubText(shortJoined)).toBe(shortJoined)
})

Deno.test(`serialized nested signals retain no native or Basic credentials after one scrub`, () => {
  const [api, operator, upload] = [`tpl_`, `tpo_`, `tpu_`].map((p) => p + `aB9-_`.repeat(4) + `_Q`)
  const bundle = {
    rows: [{ [api]: [operator, upload, `{"Authorization":"Basic YWJjZA=="}`] }],
  }
  const clean = scrub(bundle)
  expect(JSON.stringify(clean)).toBe(
    JSON.stringify({
      rows: [{
        "<REDACTED:SECRET>": [
          `<REDACTED:SECRET>`,
          `<REDACTED:SECRET>`,
          `{"Authorization":"Basic <REDACTED:BASIC>"}`,
        ],
      }],
    }),
  )
  expect(scrub(clean)).toEqual(clean)
})

Deno.test(`serialized bundle with nested Basic headers and joined tokens retains no credentials`, () => {
  const basic = `YW5uOmh1bnRlcjI=`
  const [api, operator] = [`tpl_`, `tpo_`].map((p) => p + `aB9-_`.repeat(4) + `_Q`)
  const bundle = {
    doubleEncoded: JSON.stringify(JSON.stringify({ Authorization: `Basic ${basic}` })),
    headerPair: JSON.stringify({ name: `Authorization`, value: `Basic ${basic}` }),
    arrayHeader: JSON.stringify({ Authorization: [`Basic ${basic}`] }),
    encodedEq: `x%3D${api}`,
    joinedId: `id_${api}`,
    joinedTokens: `${api}${operator}`,
  }
  const clean = scrub(bundle)
  const serialized = JSON.stringify(clean)
  for (const secret of [basic, api, operator]) {
    expect(serialized).not.toContain(secret)
  }
  expect(clean).toEqual({
    doubleEncoded: JSON.stringify(JSON.stringify({ Authorization: `Basic <REDACTED:BASIC>` })),
    headerPair: JSON.stringify({ name: `Authorization`, value: `Basic <REDACTED:BASIC>` }),
    arrayHeader: JSON.stringify({ Authorization: [`Basic <REDACTED:BASIC>`] }),
    encodedEq: `x%3D<REDACTED:SECRET>`,
    joinedId: `id_<REDACTED:SECRET>`,
    joinedTokens: `<REDACTED:SECRET><REDACTED:SECRET>`,
  })
  expect(scrub(clean)).toEqual(clean)
})

Deno.test(`leaves a token prefix with too short a body alone`, () => {
  expect(scrubText(`ghp_abc sk_live_123 xoxb-1`)).toBe(`ghp_abc sk_live_123 xoxb-1`)
})

Deno.test(`redacts a code query parameter, and leaves names that end in code alone`, () => {
  expect(scrubText(`/cb?code=abc123&state=x`)).toBe(`/cb?code=<REDACTED:SECRET>&state=x`)
  expect(scrubText(`/cb?a=1&code=abc#top`)).toBe(`/cb?a=1&code=<REDACTED:SECRET>#top`)
  expect(scrubText(`statusCode=500 zipcode=12345 ?statuscode=1`)).toBe(
    `statusCode=500 zipcode=12345 ?statuscode=1`,
  )
  const once = scrubText(`/cb?code=abc&state=x`)
  expect(scrubText(once)).toBe(once)
})

Deno.test(`redacts Basic authorization and a JSON-quoted secret`, () => {
  expect(scrubText(`Authorization: Basic YW5uOmh1bnRlcjI=`)).toBe(
    `Authorization: Basic <REDACTED:BASIC>`,
  )
  expect(scrubText(`{"password":"hunter 2","user":"x"}`)).toBe(
    `{"password":<REDACTED:SECRET>,"user":"x"}`,
  )
})

Deno.test(`removes zero-width characters, direction marks and isolates, and the byte order mark`, () => {
  const isolated = `${String.fromCodePoint(0x2066)}x${String.fromCodePoint(0x2069)}`
  expect(scrubText(isolated)).toBe(`x`)
  const hidden = [0x200b, 0x200f, 0x202e, 0x2067, 0xfeff].map((c) => String.fromCodePoint(c))
  expect(scrubText(`a${hidden.join(`b`)}c`)).toBe(`a b b b b c`)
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
    `postgres://reader:p4ss@db/app Authorization: Basic YW5u {"password":"x"}`,
  ]
  for (const text of texts) {
    const once = scrubText(text)
    expect(scrubText(once)).toBe(once)
  }
  const nested = { a: [{ b: texts }] }
  expect(scrub(scrub(nested))).toEqual(scrub(nested))
})
