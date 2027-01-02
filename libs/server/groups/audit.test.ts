/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { auditText } from "./audit.ts"

Deno.test(`auditText leaves short, empty and exactly 100 character text unchanged`, () => {
  for (const text of [`Trip`, ``, `a`.repeat(100)]) expect(auditText(text)).toBe(text)
})

Deno.test(`auditText cuts 101 letters to 100`, () => {
  expect(auditText(`a`.repeat(101))).toBe(`a`.repeat(100))
})

Deno.test(`auditText keeps an emoji that is character 100 whole`, () => {
  expect(auditText(`${`a`.repeat(99)}😀tail`)).toBe(`${`a`.repeat(99)}😀`)
})

Deno.test(`auditText drops an emoji that is character 101`, () => {
  expect(auditText(`${`a`.repeat(100)}😀`)).toBe(`a`.repeat(100))
})

Deno.test(`auditText cuts 200 emoji to 100 whole ones`, () => {
  const kept = auditText(`😀`.repeat(200))
  expect(kept).toBe(`😀`.repeat(100))
  expect(kept.isWellFormed()).toBe(true)
})
