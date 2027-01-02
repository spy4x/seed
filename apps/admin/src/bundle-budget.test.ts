import { expect } from "@std/expect"
import { it } from "@std/testing/bdd"
import { ADMIN_ENTRY_BUDGET_BYTES, checkAdminEntryBudget } from "./bundle-budget.ts"

it(`passes when the entry chunk is under or exactly at the budget`, () => {
  expect(() =>
    checkAdminEntryBudget([
      { fileName: `assets/index-abc.js`, isEntry: true, bytes: ADMIN_ENTRY_BUDGET_BYTES - 1 },
      { fileName: `assets/blog-def.js`, isEntry: false, bytes: ADMIN_ENTRY_BUDGET_BYTES * 2 },
    ])
  ).not.toThrow()
  expect(() =>
    checkAdminEntryBudget([
      { fileName: `assets/index-abc.js`, isEntry: true, bytes: ADMIN_ENTRY_BUDGET_BYTES },
    ])
  ).not.toThrow()
})

it(`throws an actionable error when the entry chunk exceeds the budget`, () => {
  const over = ADMIN_ENTRY_BUDGET_BYTES + 1024
  expect(() =>
    checkAdminEntryBudget([
      { fileName: `assets/index-over.js`, isEntry: true, bytes: over },
    ])
  ).toThrow(/assets\/index-over\.js.*ADMIN_ENTRY_BUDGET_BYTES/)
})

it(`throws when no entry chunk is present`, () => {
  expect(() =>
    checkAdminEntryBudget([
      { fileName: `assets/blog-def.js`, isEntry: false, bytes: 1000 },
    ])
  ).toThrow(/no entry JS chunk/i)
})
