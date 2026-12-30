/**
 * The CSV export in the header of the Newsletter, Users and Audit pages, rendered in a browser
 * DOM (happy-dom): the three are one action, so they must look alike.
 */
import { expect } from "@std/expect"
import { afterAll, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { act } from "preact/test-utils"
import { ADMIN_SUBSCRIBERS_NO_FILTER } from "@domain/subscribers"
import { ADMIN_AUDIT_NO_FILTER, ADMIN_NO_FILTER } from "@domain/identity"
import { AdminAuditScreen } from "./audit-screen.tsx"
import { AdminNewsletterScreen } from "./newsletter-screen.tsx"
import { AdminUsersScreen } from "./users-screen.tsx"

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

/** Renders a page on its own and returns how its export is drawn. */
async function exportLook(node: VNode, dataE2E: string) {
  const root = document.createElement(`div`)
  document.body.append(root)
  await act(() => render(node, root))
  const action = root.querySelector(`[data-e2e=${dataE2E}]`)!
  const look = {
    classes: action.className,
    icon: action.querySelector(`svg`)?.innerHTML,
  }
  await act(() => render(null, root))
  root.remove()
  return look
}

const nothing = () => {}

describe(`the admin CSV exports`, () => {
  it(`draws the same button and icon on Newsletter, Users and Audit`, async () => {
    const audit = await exportLook(
      <AdminAuditScreen
        filter={ADMIN_AUDIT_NO_FILTER}
        operators={[]}
        view="table"
        entries={[]}
        hasMore={false}
        pending={false}
        loadingMore={false}
        error={null}
        exportHref="/api/admin/audit/export.csv"
        onFilter={nothing}
        onView={nothing}
        onMore={nothing}
      />,
      `admin-audit-export`,
    )
    const users = await exportLook(
      <AdminUsersScreen
        filter={ADMIN_NO_FILTER}
        list={null}
        pending={false}
        error={null}
        onSearch={nothing}
        onPage={nothing}
        exportHref="/api/admin/users/export.csv"
      />,
      `admin-users-export`,
    )
    const newsletter = await exportLook(
      <AdminNewsletterScreen
        tab="subscribers"
        onTab={nothing}
        stats={null}
        statsError={null}
        filter={ADMIN_SUBSCRIBERS_NO_FILTER}
        list={null}
        pending={false}
        error={null}
        onSearch={nothing}
        onPage={nothing}
        sends={null}
        sendsError={null}
        onRetry={nothing}
        dialog={null}
        dialogError={null}
        dialogPending={false}
        onOpenDialog={nothing}
        onCloseDialog={nothing}
        onConfirm={nothing}
        done={0}
        exporting={false}
        onExport={nothing}
      />,
      `admin-newsletter-export`,
    )

    expect(audit.icon).toBeTruthy()
    expect(users).toEqual(audit)
    expect(newsletter).toEqual(audit)
  })
})
