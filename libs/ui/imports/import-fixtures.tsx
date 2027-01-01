/**
 * The imports and kinds the import screen's tests draw: the notes kind, a bank statement with a
 * review and two choice fields, and a check of each. Kept apart from the tests so the test file
 * stays small enough to read whole.
 */
import type { VNode } from "preact"
import { type ImportCheckResult, ImportStatus, type ImportSummary } from "@domain/imports"
import { type ImportKindView, importKindView } from "./import-kinds.ts"
import { ImportScreen, type ImportScreenProps } from "./import-screen.tsx"

export const NOTES = importKindView(`notes`, { notes: true })!

const WORDS = { account: `Account` }
const ACCOUNTS = [[``, `Choose`], [`a1`, `Main`]]

/** A product's kind with upload options and a review, as a bank statement has. */
export const BANK: ImportKindView = {
  ...NOTES,
  limits: { ...NOTES.limits, id: `bank` },
  options: {
    initial: { accountId: `` },
    // The test kind's own words come from a variable: the product's kind takes its catalog's.
    render: ({ value, onChange, disabled }) => (
      <label>
        {WORDS.account}
        <select
          id="bank-account"
          value={value.accountId}
          disabled={disabled}
          onChange={(event) => onChange({ accountId: event.currentTarget.value })}
        >
          {ACCOUNTS.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>
    ),
    ready: (value) => value.accountId !== ``,
  },
  review: {
    // A control for the category only: the transfer falls back to its suggestion as text.
    choice: (field, { id, label, value, onChange, disabled }) =>
      field === `category`
        ? (
          <select
            id={id}
            aria-label={label}
            value={value}
            disabled={disabled}
            onChange={(event) => onChange(event.currentTarget.value)}
          >
            {CATEGORIES.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        )
        : undefined,
  },
}
const CATEGORIES = [``, `food`, `rent`]

/** A statement read with a header: date, amount and payee, and two choice fields. */
export function bankSummary(overrides: Partial<ImportSummary> = {}): ImportSummary {
  return summary({
    kind: `bank`,
    fileName: `bank.csv`,
    fields: [
      { key: `date`, label: `Date`, required: true },
      { key: `amount`, label: `Amount`, required: true },
      { key: `payee`, label: `Payee` },
      { key: `category`, label: `Category`, choice: true },
      { key: `transfer`, label: `Transfer`, choice: true },
    ],
    preview: {
      columns: [`Date`, `Amount`, `Payee`],
      sample: [[`2026-11-01`, `-12.50`, `Cafe`]],
      mapping: { date: 0, amount: 1, payee: 2 },
      choices: {},
      keep: [],
    },
    rowCount: 3,
    ...overrides,
  })
}

/** Row 1 is saved, row 2 was saved before, row 3 matches a transfer the person may override. */
export const REVIEWED: ImportCheckResult = {
  rowCount: 3,
  valid: 3,
  withErrors: 0,
  rows: [],
  reviews: [
    {
      row: 1,
      cells: [`2026-11-01`, `-12.50`, `Cafe`],
      skip: null,
      suggestions: { category: `food` },
      overridable: false,
    },
    {
      row: 2,
      cells: [`2026-11-02`, `-900.00`, `Landlord`],
      skip: `Saved before`,
      suggestions: {},
      overridable: false,
    },
    {
      row: 3,
      cells: [`2026-11-03`, `-50.00`, `Savings`],
      skip: `Matches a transfer`,
      suggestions: { transfer: `t1` },
      overridable: true,
    },
  ],
}

/** `count` reviewed rows, every one saved. */
export function manyReviewed(count: number): ImportCheckResult {
  return {
    rowCount: count,
    valid: count,
    withErrors: 0,
    rows: [],
    reviews: Array.from({ length: count }, (_, index) => ({
      row: index + 1,
      cells: [`2026-11-01`, `-1.00`, `Payee ${index + 1}`],
      skip: null,
      suggestions: {},
      overridable: false,
    })),
  }
}

export function bankScreen(overrides: Partial<ImportScreenProps> = {}): VNode {
  return screen({
    kind: BANK,
    summary: bankSummary(),
    mapping: { date: 0, amount: 1, payee: 2, category: null, transfer: null },
    check: REVIEWED,
    ...overrides,
  })
}

export function summary(overrides: Partial<ImportSummary> = {}): ImportSummary {
  return {
    id: `0190a000-0000-7000-8000-000000000001`,
    groupId: `0190a000-0000-7000-8000-0000000000aa`,
    kind: `notes`,
    status: ImportStatus.READY,
    userId: 1,
    fileName: `notes.csv`,
    fileSize: 120,
    fields: [
      { key: `title`, label: `Title`, required: true },
      { key: `body`, label: `Body` },
    ],
    preview: {
      columns: [`Title`, `Body`],
      sample: [[`First`, `one`], [``, `two`], [`Third`, `three`]],
      mapping: { title: 0, body: 1 },
      choices: {},
      keep: [],
    },
    rowCount: 30,
    savedCount: null,
    errorCount: null,
    skippedCount: null,
    options: null,
    input: null,
    failure: null,
    refusal: null,
    keptUntil: null,
    createdAt: new Date(`2026-11-15T10:00:00Z`),
    readAt: new Date(`2026-11-15T10:00:01Z`),
    failedAt: null,
    commitRequestedAt: null,
    committedAt: null,
    undoneAt: null,
    ...overrides,
  }
}

/** A check that refused the sample's second row and two rows further down. */
export const CHECK: ImportCheckResult = {
  rowCount: 30,
  valid: 27,
  withErrors: 3,
  rows: [
    { row: 2, errors: [`Give the note a title.`] },
    { row: 9, errors: [`Give the note a title.`] },
    { row: 14, errors: [`The title is too long.`] },
  ],
}

export function screen(overrides: Partial<ImportScreenProps> = {}): VNode {
  return (
    <ImportScreen
      kind={NOTES}
      groupName="Family"
      summary={summary()}
      mapping={{ title: 0, body: 1 }}
      check={CHECK}
      {...overrides}
    />
  )
}
