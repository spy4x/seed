/** The group page's header: how many members, out of how many the plan allows. */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { act } from "preact/test-utils"
import { createTranslator } from "@spy4x/platform/universal/i18n"
import { I18nContext } from "@spy4x/preact-ui/i18n"
import appEn from "@i18n/app/en.ts"
import appRu from "@i18n/app/ru.ts"
import { GroupRole } from "@domain/groups"
import { SellingContext } from "../billing/selling.ts"
import { GROUP_PATHS } from "../shell/progressive.tsx"
import {
  EMPTY_GROUP_DRAFT,
  GroupEditorScreen,
  type GroupEditorScreenProps,
  GroupTab,
} from "./group-editor-screen.tsx"

const window = new Window({ url: "http://app.localhost/" })
const own = {
  document: globalThis.document,
  location: globalThis.location,
  getComputedStyle: globalThis.getComputedStyle,
}

beforeAll(() => {
  Object.assign(globalThis, {
    document: window.document,
    location: window.location,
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
  document.body.innerHTML = ""
  root = null
})

async function mount(node: VNode): Promise<void> {
  root = document.createElement("div")
  document.body.append(root)
  await act(() => render(node, root!))
}

const team = { id: "019a0000-0000-7000-8000-000000000001", name: "Team", role: GroupRole.OWNER }
const defaults: GroupEditorScreenProps = {
  group: team,
  current: false,
  loading: false,
  value: EMPTY_GROUP_DRAFT,
  onChange: () => {},
  tab: GroupTab.MEMBERS,
  memberCount: 49,
}

/** The header's member count: its text, and the link's name when it is a link. */
function count() {
  const element = root!.querySelector("[data-e2e=group-member-count]")!
  return {
    text: element.textContent,
    label: element.getAttribute("aria-label"),
    href: element.getAttribute("href"),
  }
}

describe("GroupEditorScreen member limit", () => {
  it("counts the members against the plan's cap, in the link and its name", async () => {
    await mount(<GroupEditorScreen {...defaults} memberLimit={50} />)
    expect(count()).toEqual({
      text: "49 of 50 members",
      label: "49 of 50 members: open the Billing tab",
      href: GROUP_PATHS.billing(team.id),
    })
  })

  it("shows the count alone without a cap", async () => {
    for (const memberLimit of [null, undefined]) {
      await mount(<GroupEditorScreen {...defaults} memberLimit={memberLimit} />)
      expect(count().text).toBe("49 members")
      expect(count().label).toBe("49 members: open the Billing tab")
      await act(() => render(null, root!))
      document.body.innerHTML = ""
    }
  })

  it("shows a group over its cap, and formats both numbers", async () => {
    await mount(<GroupEditorScreen {...defaults} memberCount={5} memberLimit={3} />)
    expect(count().text).toBe("5 of 3 members")
    await act(() =>
      render(
        <GroupEditorScreen {...defaults} memberCount={1200} memberLimit={2000} />,
        root!,
      )
    )
    expect(count().text).toBe("1,200 of 2,000 members")
  })

  it("says member, not members, for a cap of 1", async () => {
    await mount(<GroupEditorScreen {...defaults} memberCount={1} memberLimit={1} />)
    expect(count().text).toBe("1 of 1 member")
    expect(count().label).toBe("1 of 1 member: open the Billing tab")
  })

  it("chooses the plural form by the cap, not by the count", async () => {
    await mount(
      <I18nContext.Provider
        value={createTranslator({
          language: "ru",
          catalogs: [{ source: appEn, translation: appRu }],
        })}
      >
        <GroupEditorScreen {...defaults} memberCount={2} memberLimit={21} />
      </I18nContext.Provider>,
    )
    expect(count().text).toBe("2 из 21 участника")
  })

  it("is plain text with the cap on the Billing tab and where nothing is sold", async () => {
    await mount(
      <GroupEditorScreen {...defaults} tab={GroupTab.BILLING} memberLimit={50} />,
    )
    expect(count()).toEqual({ text: "49 of 50 members", label: null, href: null })
    await act(() =>
      render(
        <SellingContext.Provider value={false}>
          <GroupEditorScreen {...defaults} memberLimit={50} />
        </SellingContext.Provider>,
        root!,
      )
    )
    expect(count()).toEqual({ text: "49 of 50 members", label: null, href: null })
  })
})
