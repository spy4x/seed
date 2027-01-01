/**
 * "View as this person" on the person page, driven in a browser DOM (happy-dom): when the menu
 * offers it, why a disabled entry is off, its palette command and its dialog.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render } from "preact"
import { act } from "preact/test-utils"
import { type AdminUserDetail, DEFAULT_PREFERENCES, UserRole } from "@domain/identity"
import { I18nContext } from "@spy4x/preact-ui/i18n"
import { ADMIN_ENGLISH, ADMIN_PSEUDO, englishLeft } from "../shell/i18n-testing.ts"
import {
  adminUserPageCommands,
  AdminUserScreen,
  type AdminUserScreenProps,
  viewAsBlock,
} from "./user-screen.tsx"

const window = new Window({ url: `http://admin.localhost/` })
const own = {
  document: globalThis.document,
  FormData: globalThis.FormData,
  getComputedStyle: globalThis.getComputedStyle,
}

beforeAll(() => {
  Object.assign(globalThis, {
    document: window.document,
    FormData: window.FormData,
    getComputedStyle: window.getComputedStyle.bind(window),
  })
})

afterAll(async () => {
  Object.assign(globalThis, own)
  await window.happyDOM.close()
})

let root: HTMLElement | null = null

afterEach(async () => {
  if (root) await act(() => render(null, root!))
  document.body.innerHTML = ``
  root = null
})

const ENTRY = `[data-e2e=admin-view-as-open]`
const BLOCKED_AT = `2026-10-10T10:00:00.000Z`

const detail: AdminUserDetail = {
  user: {
    id: 42,
    firstName: `Ada`,
    lastName: `Lovelace`,
    email: `ada@example.com`,
    role: UserRole.VIEWER,
    blockedAt: null,
    createdAt: `2026-10-01T10:00:00.000Z`,
    lastSeenAt: null,
  },
  methods: [],
  sessions: [],
  groups: [],
  audits: [],
  trialUsedAt: null,
  twoFactorOn: false,
  preferences: {
    value: DEFAULT_PREFERENCES,
    version: 0,
    updatedAt: null,
    firstTimeZone: null,
    firstLocale: null,
  },
}

const administrator = { id: 7, role: UserRole.ADMIN }

const person = (user: Partial<AdminUserDetail["user"]>): AdminUserDetail => ({
  ...detail,
  user: { ...detail.user, ...user },
})

function props(props: Partial<AdminUserScreenProps> = {}): AdminUserScreenProps {
  return {
    detail,
    error: null,
    operator: administrator,
    viewAs: { on: true, demo: false },
    tab: `overview`,
    onTab: () => {},
    dialog: null,
    onOpenDialog: () => {},
    onCloseDialog: () => {},
    actionError: null,
    pending: false,
    onAction: () => {},
    ...props,
  }
}

async function mount(page: AdminUserScreenProps, text = ADMIN_ENGLISH): Promise<void> {
  root = document.createElement(`div`)
  document.body.append(root)
  await act(() =>
    render(
      <I18nContext.Provider value={text}>
        <AdminUserScreen {...page} />
      </I18nContext.Provider>,
      root!,
    )
  )
}

async function click(selector: string): Promise<void> {
  await act(() => {
    document.querySelector(selector)!.dispatchEvent(
      new window.MouseEvent(`click`, { bubbles: true, cancelable: true }) as unknown as Event,
    )
  })
}

describe(`the "View as this person" menu entry`, () => {
  for (
    const [name, page, block, reason] of [
      [`the API does not offer it`, { viewAs: { on: false, demo: false } }, `absent`, null],
      [`nothing says whether it is offered`, { viewAs: undefined }, `absent`, null],
      [`the person is the operator`, { detail: person({ id: 7 }) }, `absent`, null],
      [
        `the person's role is not below the operator's`,
        {
          operator: { id: 7, role: UserRole.OPERATOR },
          detail: person({ role: UserRole.OPERATOR }),
        },
        `absent`,
        null,
      ],
      [
        `the person is an operator below the administrator`,
        { detail: person({ role: UserRole.OPERATOR }) },
        `AdminUser.viewAsOperator`,
        `Not available for operators and higher roles`,
      ],
      [
        `the person is blocked`,
        { detail: person({ blockedAt: BLOCKED_AT }) },
        `AdminUser.viewAsBlocked`,
        `Not available while they're blocked`,
      ],
      [
        `the operator is the public demo's account`,
        { viewAs: { on: true, demo: true } },
        `AdminUser.viewAsDemo`,
        `Not available in the public demo`,
      ],
      [`nothing stands against it`, {}, null, null],
    ] as [string, Partial<AdminUserScreenProps>, string | null, string | null][]
  ) {
    const shown = block === `absent`
      ? `absent`
      : block === null
      ? `enabled`
      : `disabled, saying why,`
    it(`is ${shown} when ${name}, with a palette command only while enabled`, async () => {
      const screen = props(page)
      expect(viewAsBlock(screen.viewAs, screen.operator, screen.detail!.user)).toBe(block)

      await mount(screen)
      const entry = document.querySelector<HTMLButtonElement>(ENTRY)
      expect(entry === null).toBe(block === `absent`)
      if (entry) {
        expect(entry.disabled).toBe(block !== null)
        expect(entry.textContent).toBe(`View as this person${reason ?? ``}`)
      }

      const ids = adminUserPageCommands(ADMIN_ENGLISH, { ...screen, extraTabs: [] }, {
        onTab: () => {},
        onOpenDialog: () => {},
      }).map((command) => command.id)
      expect(ids.includes(`user-view-as`)).toBe(block === null)
    })
  }

  it(`comes first in the menu and only opens its dialog, as its command does`, async () => {
    const opened: string[] = []
    const onOpenDialog = (action: string) => void opened.push(action)
    await mount(props({ onOpenDialog }))
    expect(document.querySelector(`[role=menuitem]`)?.getAttribute(`data-e2e`)).toBe(
      `admin-view-as-open`,
    )
    await click(ENTRY)
    adminUserPageCommands(ADMIN_ENGLISH, { ...props(), extraTabs: [] }, {
      onTab: () => {},
      onOpenDialog,
    }).find((command) => command.id === `user-view-as`)!.run()
    expect(opened).toEqual([`view-as`, `view-as`])
  })
})

describe(`the "View as this person" dialog`, () => {
  it(`says what the view does and replaces, shows a failure and confirms with "Open view"`, async () => {
    const asked: string[] = []
    await mount(
      props({
        dialog: `view-as`,
        actionError: `The API said no`,
        onAction: (action) => void asked.push(action),
      }),
    )
    const dialog = document.querySelector(`[data-e2e=admin-action-dialog]`)!
    expect(dialog.textContent).toContain(`View the app as Ada Lovelace?`)
    expect(dialog.textContent).toContain(`replaces whatever account is signed in to the app`)
    expect(dialog.textContent).toContain(`The API said no`)
    const confirm = document.querySelector(`[data-e2e=admin-action-submit]`)!
    expect(confirm.textContent).toBe(`Open view`)
    await click(`[data-e2e=admin-action-submit]`)
    expect(asked).toEqual([`view-as`])
  })

  it(`shows no English outside the catalog`, async () => {
    await mount(props({ dialog: `view-as`, viewAs: { on: true, demo: true } }), ADMIN_PSEUDO)
    expect(englishLeft(document.body, [`Ada Lovelace`, `AL`, `ada@example.com`])).toEqual([])
  })
})
