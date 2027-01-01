/**
 * The sharing channels' admin pages, driven in a browser DOM (happy-dom): the list's menus and
 * the delete confirmation, and the channel form's defaults, live count, submit and focus.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { act } from "preact/test-utils"
import type { AdminBlogChannelRow, AdminBlogChannelsResponse } from "@domain/blog"
import { type Language, SITE_LANGUAGES } from "@domain/identity"
import { languageName } from "@spy4x/preact-ui/language-picker"
import {
  AdminBlogChannelScreen,
  type AdminBlogChannelScreenProps,
  AdminBlogChannelsScreen,
  type AdminBlogChannelsScreenProps,
  blankChannelForm,
  type BlogChannelFormValue,
} from "./blog-channels.tsx"

const window = new Window({ url: "http://admin.localhost/blog/channels" })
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
  document.body.innerHTML = ""
  root = null
})

async function mount(node: VNode): Promise<HTMLElement> {
  if (!root) {
    root = document.createElement("div")
    document.body.append(root)
  }
  await act(() => render(node, root!))
  return root
}

function find<T extends Element = HTMLElement>(selector: string): T {
  const element = document.querySelector(selector)
  if (!element) throw new Error(`nothing matches ${selector}`)
  return element as unknown as T
}

async function clickOn(element: Element): Promise<void> {
  await act(() => {
    element.dispatchEvent(
      new window.MouseEvent("click", { bubbles: true, cancelable: true }) as unknown as Event,
    )
  })
}

async function type(selector: string, value: string): Promise<void> {
  const field = find<HTMLInputElement>(selector)
  field.value = value
  await act(() => {
    field.dispatchEvent(new window.Event("input", { bubbles: true }) as unknown as Event)
  })
}

async function choose(selector: string, value: string): Promise<void> {
  const field = find<HTMLSelectElement>(selector)
  field.value = value
  await act(() => {
    field.dispatchEvent(new window.Event("change", { bubbles: true }) as unknown as Event)
  })
}

async function submit(selector: string): Promise<void> {
  const form = find(selector).closest("form")!
  await act(async () => {
    form.dispatchEvent(
      new window.SubmitEvent("submit", { bubbles: true, cancelable: true }) as unknown as Event,
    )
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

const NOW = "2026-11-01T10:00:00.000Z"

function channelOf(id: string, overrides: Partial<AdminBlogChannelRow> = {}): AdminBlogChannelRow {
  return {
    id,
    name: "r/selfhosted",
    kind: "reddit",
    address: "https://www.reddit.com/r/selfhosted/",
    utmSource: "reddit-selfhosted",
    addUtm: true,
    autoPost: false,
    copyDelayDays: 0,
    languages: ["en"],
    startsAt: null,
    archivedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    version: 1,
    shares: 2,
    toDo: 1,
    lastError: null,
    ...overrides,
  }
}

const REDDIT = channelOf("0195f0b4-3c1e-7a00-8000-000000000001")
const DEVTO = channelOf("0195f0b4-3c1e-7a00-8000-000000000002", {
  name: "Dev.to",
  kind: "devto",
  address: "https://dev.to/seed",
  utmSource: "devto",
  autoPost: true,
  shares: 0,
  toDo: 0,
  lastError: "key-missing",
})

const LIST: AdminBlogChannelsResponse = {
  channels: [REDDIT, DEVTO],
  linkedinExpiresAt: null,
  autoPostMissingKeys: {},
  livePosts: [
    { language: "en", publishedAt: "2026-10-01T10:00:00.000Z" },
    { language: "en", publishedAt: "2026-10-20T10:00:00.000Z" },
    { language: "ru", publishedAt: "2026-10-21T10:00:00.000Z" },
  ],
}

function listProps(
  calls: unknown[][],
  overrides: Partial<AdminBlogChannelsScreenProps> = {},
): AdminBlogChannelsScreenProps {
  return {
    list: LIST,
    error: null,
    busy: false,
    archived: false,
    onShowArchived: (archived) => calls.push(["archived", archived]),
    onRetry: () => calls.push(["retry"]),
    onArchive: (channel, archived) => calls.push(["archive", channel.id, archived]),
    onDelete: (channel) => calls.push(["delete", channel.id]),
    ...overrides,
  }
}

function row(index: number): Element {
  return document.querySelectorAll("[data-e2e=blog-channel-row]")[index]
}

async function openMenu(index: number): Promise<string[]> {
  await clickOn(row(index).querySelector("[data-e2e=blog-channel-menu]")!)
  return [...row(index).querySelectorAll("[role=menuitem]")].map((item) =>
    item.textContent?.trim() ?? ""
  )
}

describe("the sharing channels list", () => {
  it("names each channel, says the Dev.to key is missing, and hides the filter bar with nothing archived", async () => {
    await mount(<AdminBlogChannelsScreen {...listProps([])} />)
    const names = [...document.querySelectorAll("[data-e2e=blog-channel-edit]")]
      .map((link) => link.textContent)
    expect(names).toEqual(["r/selfhosted", "Dev.to"])
    expect(row(1).querySelector("[data-e2e=blog-channel-key-missing]")?.textContent)
      .toContain("DEVTO_API_KEY")
    expect(document.querySelectorAll("[data-e2e=blog-channels-filters]").length).toBe(0)
  })

  it("shows the archived channels through a toggle with their count, and back", async () => {
    const calls: unknown[][] = []
    const list = { ...LIST, channels: [{ ...REDDIT, archivedAt: NOW }, DEVTO] }
    await mount(<AdminBlogChannelsScreen {...listProps(calls, { list })} />)
    expect(
      document.querySelectorAll("[data-e2e=blog-channels-filters] [data-e2e=filter-search]").length,
    )
      .toBe(0)
    const toggle = () => find("[data-e2e=blog-channels-filters] button[aria-pressed]")
    expect(toggle().textContent?.trim()).toBe("Archived 1")
    expect(toggle().getAttribute("aria-pressed")).toBe("false")
    await clickOn(toggle())

    await mount(<AdminBlogChannelsScreen {...listProps(calls, { list, archived: true })} />)
    expect(toggle().getAttribute("aria-pressed")).toBe("true")
    await clickOn(toggle())
    expect(calls).toEqual([["archived", true], ["archived", false]])
  })

  it("counts the active channels in the filter bar, with the Archived toggle off and on", async () => {
    const count = () => document.querySelector("[data-e2e=blog-channels-count]")?.textContent
    const one = { ...LIST, channels: [{ ...REDDIT, archivedAt: NOW }, DEVTO] }
    await mount(<AdminBlogChannelsScreen {...listProps([], { list: one })} />)
    expect(count()).toBe("1 active channel")
    await mount(<AdminBlogChannelsScreen {...listProps([], { list: one, archived: true })} />)
    expect(count()).toBe("1 active channel")

    const two = { ...LIST, channels: [...LIST.channels, { ...one.channels[0], id: "gone" }] }
    await mount(<AdminBlogChannelsScreen {...listProps([], { list: two })} />)
    expect(count()).toBe("2 active channels")

    const none = { ...LIST, channels: [one.channels[0]] }
    await mount(<AdminBlogChannelsScreen {...listProps([], { list: none })} />)
    expect(count()).toBe("0 active channels")
  })

  it("shows only the active channels while the Archived toggle is off", async () => {
    const list = { ...LIST, channels: [{ ...REDDIT, archivedAt: NOW }, DEVTO] }
    await mount(<AdminBlogChannelsScreen {...listProps([], { list })} />)
    expect([...document.querySelectorAll("[data-e2e=blog-channel-edit]")].map((l) => l.textContent))
      .toEqual(["Dev.to"])
  })

  it("adds the archived channels to the active ones while the toggle is on, each with its own action", async () => {
    const calls: unknown[][] = []
    const list = { ...LIST, channels: [{ ...REDDIT, archivedAt: NOW }, DEVTO] }
    await mount(<AdminBlogChannelsScreen {...listProps(calls, { list, archived: true })} />)
    expect([...document.querySelectorAll("[data-e2e=blog-channel-edit]")].map((l) => l.textContent))
      .toEqual(["r/selfhosted", "Dev.to"])
    expect(row(0).textContent).toContain("Archived")
    expect(row(1).textContent).not.toContain("Archived")
    expect(await openMenu(0)).toEqual(["Edit channel", "Restore channel"])
    expect(await openMenu(1)).toEqual(["Edit channel", "Archive channel", "Delete channel…"])
    await clickOn(row(0).querySelector("[data-e2e=blog-channel-restore]")!)
    expect(calls).toEqual([["archive", REDDIT.id, false]])
  })

  it("archives an active row while the toggle is on", async () => {
    const calls: unknown[][] = []
    const list = { ...LIST, channels: [{ ...REDDIT, archivedAt: NOW }, DEVTO] }
    await mount(<AdminBlogChannelsScreen {...listProps(calls, { list, archived: true })} />)
    await openMenu(1)
    await clickOn(row(1).querySelector("[data-e2e=blog-channel-archive]")!)
    expect(calls).toEqual([["archive", DEVTO.id, true]])
  })

  it("offers Delete only on a channel without shares, and archives through the menu", async () => {
    const calls: unknown[][] = []
    await mount(<AdminBlogChannelsScreen {...listProps(calls)} />)
    expect(await openMenu(0)).toEqual(["Edit channel", "Archive channel"])
    await clickOn(row(0).querySelector("[data-e2e=blog-channel-archive]")!)
    expect(calls).toEqual([["archive", REDDIT.id, true]])
    expect(await openMenu(1)).toEqual(["Edit channel", "Archive channel", "Delete channel…"])
  })

  it("shows wait days in channel facts only when copyDelayDays > 0 and channel posts automatically", async () => {
    const list = {
      ...LIST,
      channels: [
        { ...DEVTO, id: "c0", copyDelayDays: 0 },
        { ...DEVTO, id: "c1", copyDelayDays: 1 },
        { ...DEVTO, id: "c3", copyDelayDays: 3 },
        { ...DEVTO, id: "cm", copyDelayDays: 3, autoPost: false },
        { ...DEVTO, id: "ca", copyDelayDays: 3, archivedAt: NOW },
      ],
    }
    await mount(<AdminBlogChannelsScreen {...listProps([], { list, archived: true })} />)
    const facts = (index: number) =>
      row(index).querySelector("[data-e2e=blog-channel-facts]")?.textContent ?? ""
    expect(facts(0)).not.toContain("waits")
    expect(facts(1)).toContain("waits 1 day")
    expect(facts(2)).toContain("waits 3 days")
    expect(facts(3)).not.toContain("waits")
    expect(facts(4)).not.toContain("waits")
  })

  it("deletes a channel only after the dialog is confirmed", async () => {
    const calls: unknown[][] = []
    await mount(<AdminBlogChannelsScreen {...listProps(calls)} />)
    await openMenu(1)
    await clickOn(row(1).querySelector("[data-e2e=blog-channel-delete]")!)
    expect(find("[data-e2e=blog-channel-delete-dialog]").textContent).toContain("Dev.to")
    expect(calls).toEqual([])
    await clickOn(find("[data-e2e=blog-channel-delete-dialog] [data-e2e=confirm-dialog-confirm]"))
    expect(calls).toEqual([["delete", DEVTO.id]])
  })

  it("opens the delete dialog on Cancel", async () => {
    await mount(<AdminBlogChannelsScreen {...listProps([])} />)
    await openMenu(1)
    await clickOn(row(1).querySelector("[data-e2e=blog-channel-delete]")!)
    const focused = document.activeElement
    // Compared as text: a failing comparison of two elements prints the whole document.
    expect(focused?.getAttribute("data-e2e")).toBe("confirm-dialog-cancel")
    expect(find("[data-e2e=blog-channel-delete-dialog]").contains(focused)).toBe(true)
  })

  it("moves focus to the next row's menu after an archive", async () => {
    const calls: unknown[][] = []
    await mount(<AdminBlogChannelsScreen {...listProps(calls)} />)
    await openMenu(0)
    await clickOn(row(0).querySelector("[data-e2e=blog-channel-archive]")!)
    await mount(<AdminBlogChannelsScreen {...listProps(calls, { busy: true })} />)
    const left = { ...LIST, channels: [{ ...REDDIT, archivedAt: NOW }, DEVTO] }
    await mount(<AdminBlogChannelsScreen {...listProps(calls, { list: left })} />)
    const focused = document.activeElement as HTMLElement | null
    expect(focused?.dataset.e2e).toBe("blog-channel-menu")
    expect(
      focused?.closest("[data-e2e=blog-channel-row]")?.querySelector(
        "[data-e2e=blog-channel-edit]",
      )?.textContent,
    ).toBe("Dev.to")
  })
})

describe("the automatic channels on the list", () => {
  const DAY = 86_400_000
  const TODAY = Date.parse(NOW)
  const linkedin = (fields: Partial<AdminBlogChannelRow> = {}) =>
    channelOf("0195f0b4-3c1e-7a00-8000-000000000003", {
      name: "LinkedIn",
      kind: "linkedin",
      address: "https://www.linkedin.com/in/seed",
      autoPost: true,
      lastError: null,
      ...fields,
    })
  const listOf = (channel: AdminBlogChannelRow, expiresAt: string | null) => ({
    ...LIST,
    channels: [channel],
    linkedinExpiresAt: expiresAt,
  })
  const signIn = () => document.querySelector<HTMLElement>("[data-e2e=blog-linkedin-sign-in]")

  const mastodon = channelOf("0195f0b4-3c1e-7a00-8000-000000000005", {
    kind: "mastodon",
    address: "https://mastodon.social/@seed",
    autoPost: true,
    lastError: "key-missing",
  })

  it("names only the env keys the server lacks, such as the Mastodon instance URL", async () => {
    const list = {
      ...LIST,
      channels: [mastodon],
      autoPostMissingKeys: { mastodon: ["MASTODON_INSTANCE_URL", "MPA_DOMAIN"] },
    }
    await mount(<AdminBlogChannelsScreen {...listProps([], { list })} />)
    const note = find("[data-e2e=blog-channel-key-missing]").textContent
    expect(note).toContain("MASTODON_INSTANCE_URL, MPA_DOMAIN")
    expect(note).not.toContain("MASTODON_ACCESS_TOKEN")
  })

  it("names all of the kind's keys when the server lacks none of them now", async () => {
    const list = { ...LIST, channels: [mastodon], autoPostMissingKeys: { mastodon: [] } }
    await mount(<AdminBlogChannelsScreen {...listProps([], { list })} />)
    expect(find("[data-e2e=blog-channel-key-missing]").textContent).toContain(
      "MASTODON_ACCESS_TOKEN, MASTODON_INSTANCE_URL",
    )
  })

  it("warns about the LinkedIn sign-in from 14 days before it expires, with the renewal command", async () => {
    const expires = new Date(TODAY + 15 * DAY).toISOString()
    await mount(
      <AdminBlogChannelsScreen
        {...listProps([], { list: listOf(linkedin(), expires), now: TODAY })}
      />,
    )
    expect(signIn()?.dataset.state).toBe("ok")
    await mount(
      <AdminBlogChannelsScreen
        {...listProps([], { list: listOf(linkedin(), expires), now: TODAY + DAY })}
      />,
    )
    expect(signIn()?.dataset.state).toBe("soon")
    expect(signIn()?.textContent).toContain("14 days")
    expect(signIn()?.textContent).toContain("deno task linkedin:sign-in")
    expect(signIn()?.textContent).toContain("paste the lines it prints into the server's env file")
  })

  it("says the LinkedIn sign-in expired instead of a failure, and hides it when the channel is manual", async () => {
    const expired = new Date(TODAY - DAY).toISOString()
    const stopped = linkedin({ lastError: "sign-in-expired" })
    await mount(
      <AdminBlogChannelsScreen
        {...listProps([], { list: listOf(stopped, expired), now: TODAY })}
      />,
    )
    expect(signIn()?.dataset.state).toBe("expired")
    expect(signIn()?.textContent).toContain("paste the lines it prints into the server's env file")
    expect(document.querySelector("[data-e2e=blog-channel-failed]")).toBeNull()
    const manual = linkedin({ autoPost: false })
    await mount(
      <AdminBlogChannelsScreen {...listProps([], { list: listOf(manual, expired), now: TODAY })} />,
    )
    expect(signIn()).toBeNull()
  })

  it("drops the Posts automatically badge from a LinkedIn channel once its sign-in has expired", async () => {
    const facts = () => find("[data-e2e=blog-channel-row]").textContent
    await mount(
      <AdminBlogChannelsScreen
        {...listProps([], {
          list: listOf(linkedin(), new Date(TODAY + DAY).toISOString()),
          now: TODAY,
        })}
      />,
    )
    expect(facts()).toContain("Posts automatically")
    await mount(
      <AdminBlogChannelsScreen
        {...listProps([], {
          list: listOf(linkedin(), new Date(TODAY - DAY).toISOString()),
          now: TODAY,
        })}
      />,
    )
    expect(facts()).not.toContain("Posts automatically")
  })
})

function formProps(
  calls: unknown[][],
  overrides: Partial<AdminBlogChannelScreenProps> = {},
): AdminBlogChannelScreenProps {
  return {
    channel: null,
    loading: false,
    notFound: false,
    value: blankChannelForm(),
    onChange: (value) => calls.push(["change", value]),
    errors: {},
    saving: false,
    onSave: () => calls.push(["save"]),
    livePosts: LIST.livePosts,
    now: NOW,
    ...overrides,
  }
}

/** The last value the form passed up. */
function lastValue(calls: unknown[][]): BlogChannelFormValue {
  const change = calls.findLast((call) => call[0] === "change")
  if (!change) throw new Error("the form passed nothing up")
  return change[1] as BlogChannelFormValue
}

describe("the channel form", () => {
  it("keeps the source tag following the name until the tag is typed", async () => {
    const calls: unknown[][] = []
    await mount(<AdminBlogChannelScreen {...formProps(calls)} />)
    await type("[data-e2e=blog-channel-name]", "r/Self Hosted")
    expect(lastValue(calls).utmSource).toBe("r-self-hosted")
    const edited = { ...blankChannelForm(), utmSource: "mine", utmEdited: true }
    await mount(<AdminBlogChannelScreen {...formProps(calls, { value: edited })} />)
    await type("[data-e2e=blog-channel-name]", "Other")
    expect(lastValue(calls).utmSource).toBe("mine")
  })

  it("fills Hacker News's address and turns utm off on a new channel", async () => {
    const calls: unknown[][] = []
    await mount(<AdminBlogChannelScreen {...formProps(calls)} />)
    await choose("[data-e2e=blog-channel-kind]", "hackernews")
    expect(lastValue(calls)).toMatchObject({
      kind: "hackernews",
      address: "news.ycombinator.com",
      addUtm: false,
    })
  })

  it("offers the website's languages, and a channel's own that it no longer serves (#2757)", async () => {
    const offered = () =>
      [...document.querySelectorAll("[data-e2e=blog-channel-languages] button")]
        .map((chip) => chip.textContent)
    const served = SITE_LANGUAGES.map((language) => languageName(language))
    await mount(<AdminBlogChannelScreen {...formProps([])} />)
    expect(offered()).toEqual(served)
    const value = { ...blankChannelForm(), languages: ["nds" as Language] }
    await mount(<AdminBlogChannelScreen {...formProps([], { value })} />)
    expect(offered()).toEqual([...served, languageName("nds")])
  })

  it("says how many live posts the chosen languages and start list it on", async () => {
    await mount(<AdminBlogChannelScreen {...formProps([])} />)
    expect(find("[data-e2e=blog-channel-count]").textContent).toContain("2")
    const fromToday = { ...blankChannelForm(), which: "from" as const }
    await mount(<AdminBlogChannelScreen {...formProps([], { value: fromToday })} />)
    expect(find("[data-e2e=blog-channel-count]").textContent).toContain("0")
  })

  it("shows Post automatically only for a kind Seed can post to, on for a new channel", async () => {
    const calls: unknown[][] = []
    await mount(<AdminBlogChannelScreen {...formProps(calls)} />)
    expect(document.querySelector("[data-e2e=blog-channel-auto-post]")).toBeNull()
    expect(blankChannelForm().autoPost).toBe(true)
    const telegram = { ...blankChannelForm(), kind: "telegram" as const }
    await mount(<AdminBlogChannelScreen {...formProps(calls, { value: telegram })} />)
    const toggle = find("[data-e2e=blog-channel-auto-post] [role=switch]")
    expect(toggle.getAttribute("aria-checked")).toBe("true")
    await clickOn(toggle)
    expect(lastValue(calls)).toMatchObject({ kind: "telegram", autoPost: false })
  })

  it("offers YouTube as a kind posted by hand, with a hint for its address", async () => {
    const calls: unknown[][] = []
    await mount(<AdminBlogChannelScreen {...formProps(calls)} />)
    const option = find("[data-e2e=blog-channel-kind] option[value=youtube]")
    expect(option.textContent).toBe("YouTube")
    await choose("[data-e2e=blog-channel-kind]", "youtube")
    await mount(<AdminBlogChannelScreen {...formProps(calls, { value: lastValue(calls) })} />)
    expect(document.querySelectorAll("[data-e2e=blog-channel-auto-post]")).toHaveLength(0)
    const address = find("[data-e2e=blog-channel-address]")
    const hint = document.getElementById(address.getAttribute("aria-describedby")!)
    expect(hint?.textContent).toContain("https://example.com/@yourchannel")
    expect(hint?.querySelector("code")?.dir).toBe("ltr")
  })

  it("keeps the entire source query left to right (#2515)", async () => {
    const value = { ...blankChannelForm(), utmSource: "seed-on-youtube" }
    await mount(<AdminBlogChannelScreen {...formProps([], { value })} />)
    const preview = find("code")
    expect(preview.textContent).toBe("?utm_source=seed-on-youtube")
    expect(preview.dir).toBe("ltr")
  })

  it("saves through its callback on submit", async () => {
    const calls: unknown[][] = []
    await mount(<AdminBlogChannelScreen {...formProps(calls)} />)
    await submit("[data-e2e=blog-channel-name]")
    expect(calls).toEqual([["save"]])
  })

  it("moves focus to the first refused field and ties the error to it", async () => {
    await mount(
      <AdminBlogChannelScreen
        {...formProps([], {
          errors: { address: "Start the link with https://.", utmSource: "Taken." },
        })}
      />,
    )
    const field = find<HTMLInputElement>("[data-e2e=blog-channel-address]")
    expect(document.activeElement?.id).toBe(field.id)
    const described = (field.getAttribute("aria-describedby") ?? "").split(" ")
      .map((id) => document.getElementById(id)?.textContent).join(" ")
    expect(described).toContain("Start the link with https://.")
  })

  it("shows copy delay only for devto and hashnode with autoPost on, preserving its value when hidden", async () => {
    const calls: unknown[][] = []
    const devto = { ...blankChannelForm("devto"), autoPost: true }
    expect(devto.copyDelayDays).toBe("0")
    await mount(<AdminBlogChannelScreen {...formProps(calls, { value: devto })} />)
    const input = find<HTMLInputElement>("[data-e2e=blog-channel-copy-delay]")
    expect(input.value).toBe("0")
    expect(input.getAttribute("type")).toBe("text")
    expect(input.getAttribute("inputMode")).toBe("numeric")
    expect(input.getAttribute("dir")).toBe("ltr")
    await type("[data-e2e=blog-channel-copy-delay]", "3")
    expect(lastValue(calls)).toMatchObject({ kind: "devto", copyDelayDays: "3" })

    const hashnode = { ...blankChannelForm("hashnode"), autoPost: true, copyDelayDays: "365" }
    await mount(<AdminBlogChannelScreen {...formProps(calls, { value: hashnode })} />)
    expect(find<HTMLInputElement>("[data-e2e=blog-channel-copy-delay]").value).toBe("365")

    // Turning autoPost off hides the field but keeps copyDelayDays in form state.
    await clickOn(find("[data-e2e=blog-channel-auto-post] [role=switch]"))
    const hiddenValue = lastValue(calls)
    expect(hiddenValue).toMatchObject({ kind: "hashnode", autoPost: false, copyDelayDays: "365" })
    await mount(<AdminBlogChannelScreen {...formProps(calls, { value: hiddenValue })} />)
    expect(document.querySelector("[data-e2e=blog-channel-copy-delay]")).toBeNull()

    // Non-full-copy kinds never show the delay field.
    for (
      const kind of [
        "telegram",
        "mastodon",
        "bluesky",
        "linkedin",
        "reddit",
        "hackernews",
        "newsletter",
        "other",
      ] as const
    ) {
      await mount(
        <AdminBlogChannelScreen
          {...formProps(calls, { value: { ...blankChannelForm(kind), autoPost: true } })}
        />,
      )
      expect(document.querySelector("[data-e2e=blog-channel-copy-delay]")).toBeNull()
    }
  })

  it("focuses the copy delay field and links its error via aria-describedby", async () => {
    const devto = { ...blankChannelForm("devto"), autoPost: true, copyDelayDays: "366" }
    await mount(
      <AdminBlogChannelScreen
        {...formProps([], {
          value: devto,
          errors: { copyDelayDays: "Enter a whole number from 0 to 365." },
        })}
      />,
    )
    const field = find<HTMLInputElement>("[data-e2e=blog-channel-copy-delay]")
    expect(document.activeElement?.id).toBe("blog-channel-copyDelayDays")
    const described = (field.getAttribute("aria-describedby") ?? "").split(" ")
      .map((id) => document.getElementById(id)?.textContent).join(" ")
    expect(described).toContain("Enter a whole number from 0 to 365.")
  })
})
