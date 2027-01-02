/**
 * The blog editor page inside the admin app's navigation, driven in a browser DOM (happy-dom): a
 * `g` shortcut, which navigates from code, asks before it drops unsaved edits to a post.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, it } from "@std/testing/bdd"
import { FakeTime } from "@std/testing/time"
import { Window } from "happy-dom"
import { render } from "preact"
import { signal } from "@preact/signals"
import { act } from "preact/test-utils"
import { Route, Router, Switch, useLocation } from "wouter-preact"
import { memoryLocation } from "wouter-preact/memory-location"
import { IconUsers } from "@spy4x/preact-icons"
import { createToastStore } from "@spy4x/preact-signals/toast"
import { useRouteAnnouncer } from "@spy4x/preact-system/route-announcer"
import { createLeaveGuard } from "@spy4x/preact-ui/unsaved-guard"
import {
  type AdminBlogChannelRow,
  type AdminBlogChannelsResponse,
  type BlogPost,
  type PostVideoDetail,
  PostVideoKind,
  PostVideoStatus,
} from "@domain/blog"
import type { User } from "@domain/identity"
import type { Formatters } from "@spy4x/time/format"
import type { AdminApiResult, AdminFetch } from "../../state.ts"
import { guardNavigate } from "@platform/leave.ts"
import { passTime } from "@ui/shell/clock-testing.ts"
import { adminShortcutRows } from "../../shortcuts.ts"
import { adminText } from "../../i18n.ts"
import type { AdminContext, AdminModule } from "../types.ts"
import { blogModule } from "./module.tsx"

const window = new Window({ url: "http://admin.localhost/blog" })
const own = {
  document: globalThis.document,
  location: globalThis.location,
  Element: globalThis.Element,
  HTMLAnchorElement: globalThis.HTMLAnchorElement,
  FormData: globalThis.FormData,
  getComputedStyle: globalThis.getComputedStyle,
}

beforeAll(() => {
  Object.assign(globalThis, {
    document: window.document,
    location: window.location,
    Element: window.Element,
    HTMLAnchorElement: window.HTMLAnchorElement,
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
  videos = []
})

const ID = `0195f0b4-3c1e-7a00-8000-0000000000aa`

const post: BlogPost = {
  id: ID,
  slug: `hello`,
  title: `Hello`,
  seoTitle: null,
  description: `A post.`,
  tldr: [],
  topic: null,
  coverUrl: null,
  coverAlt: null,
  coverFile: null,
  intro: null,
  relatedFeature: null,
  bodyMd: `Text.`,
  language: `en`,
  translationOf: null,
  status: `draft`,
  publishAt: null,
  publishedAt: null,
  contentUpdatedAt: null,
  authorId: 7,
  authorName: `Ann`,
  authorUrl: null,
  newsletterList: null,
  newsletterSentAt: null,
  newsletterRecipients: null,
  crosspostedAt: null,
  devtoUrl: null,
  createdAt: `2026-10-20T10:00:00.000Z`,
  updatedAt: `2026-10-20T10:00:00.000Z`,
  version: 1,
}

const video: PostVideoDetail = {
  id: `0195f0b4-3c1e-7a00-8000-0000000000bb`,
  postId: ID,
  kind: PostVideoKind.VIDEO,
  contentType: `video/mp4`,
  size: 12,
  status: PostVideoStatus.DRAFT,
  cutVersion: 1,
  approvedAt: null,
  review: null,
  changesRequested: null,
  approvedByName: null,
  createdAt: `2026-12-01T10:00:00.000Z`,
  updatedAt: `2026-12-01T10:00:00.000Z`,
  title: `Old title`,
  description: `Words`,
  chapters: [],
  publishAt: null,
  captions: false,
  thumbnail: false,
  thumbnailCandidates: [],
  sends: [],
}
/** The post's cuts, as the server answers. */
let videos: PostVideoDetail[] = []

const ok = <T,>(data: T) => Promise.resolve({ ok: true, status: 200, data } as AdminApiResult<T>)

const request = (path: string, demo: boolean) => {
  if (demo && path === `/api/auth/demo`) return ok({ admin: { email: `demo@example.com` } })
  if (demo && path === `/api/auth/email`) return ok({ email: `demo@example.com` })
  if (path.endsWith(`/topics`)) return ok({ topics: [] })
  if (path.includes(`/originals`)) return ok({ originals: [] })
  if (path.endsWith(`/newsletter`)) return ok({ enabled: false, lists: [], siteUrl: null })
  if (path.endsWith(`/videos`)) return ok({ videos })
  if (path.endsWith(`/sharing`)) return ok({ post, rows: [] })
  if (/\/posts(\?|$)/.test(path)) {
    return ok({ posts: [], counts: { all: 0, draft: 0, scheduled: 0, published: 0 } })
  }
  return ok({ post })
}

/** A second module, so `g u` has somewhere to go. */
const users: AdminModule = {
  id: `users`,
  nav: { name: `Users`, href: `/users`, Icon: IconUsers },
  routes: [],
}

/** Renders the module's routes inside `<main>` with the app's route announcer. */
function Shell({ context }: { context: AdminContext }) {
  const [path] = useLocation()
  useRouteAnnouncer({ path, title: `Blog`, keepPageFocus: true })
  return (
    <main>
      <Switch>
        {blogModule.routes.map(({ path: pattern, View }) => (
          <Route key={pattern} path={pattern}>
            {(params) => <View context={context} params={params as Record<string, string>} />}
          </Route>
        ))}
        <Route path="/users">
          <p data-e2e="users-page">Users</p>
        </Route>
      </Switch>
    </main>
  )
}

/**
 * The editor of one post on `initialPath`, wired as the app wires it (`app.tsx`): one leave guard,
 * the context's `navigate` and the shortcuts both through `guardNavigate`.
 */
async function openEditor(
  initialPath = `/blog/${ID}`,
  demo = false,
  readPost: (method?: string) => BlogPost = () => post,
) {
  const moduleIds = signal<ReadonlySet<string> | null>(null)
  const memory = memoryLocation({ path: initialPath, record: true })
  const leaveGuard = createLeaveGuard()
  const navigate = guardNavigate(leaveGuard, memory.navigate)
  const requests: string[] = []
  const context: AdminContext = {
    request: ((path: string, init?: RequestInit) => {
      requests.push(path)
      if (path === `/api/admin/blog/posts/${ID}`) return ok({ post: readPost(init?.method) })
      return request(path, demo)
    }) as AdminFetch,
    signedOut: () => {},
    toasts: createToastStore(),
    operator: { id: 7 } as User,
    navigate,
    leaveGuard,
    personTabs: [],
    moduleIds,
    format: () => ({}) as Formatters,
  }
  root = document.createElement("div")
  document.body.append(root)
  await act(() =>
    render(
      <Router hook={memory.hook}>
        <Shell context={context} />
      </Router>,
      root!,
    )
  )
  await settleEditor()
  const rows = adminShortcutRows({
    modules: [blogModule, users],
    t: adminText(),
    path: initialPath,
    navigate,
    openShortcuts: () => {},
    focusListFilter: () => {},
  })
  const goToUsers = rows.find((row) => row.keys === `g u`)!
  return { memory, requests, moduleIds, pressGoToUsers: () => act(() => goToUsers.run!()) }
}

async function settleEditor() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

function titleField(id = `admin-blog-title-field`): HTMLInputElement {
  return document.querySelector(`[data-e2e=${id}]`) as unknown as HTMLInputElement
}

async function typeTitle(value: string, field = titleField()): Promise<void> {
  field.value = value
  await act(() => {
    field.dispatchEvent(new window.Event("input", { bubbles: true }) as unknown as Event)
  })
}

function dialogButton(text: string): HTMLButtonElement {
  const found = [...document.querySelectorAll("dialog button")]
    .find((candidate) => candidate.textContent?.trim() === text)
  if (!found) throw new Error(`no dialog button "${text}"`)
  return found as unknown as HTMLButtonElement
}

async function click(element: Element): Promise<void> {
  await act(() => {
    element.dispatchEvent(
      new window.MouseEvent("click", { bubbles: true, cancelable: true }) as unknown as Event,
    )
  })
}

it(`shows delivery counts when a scheduled post goes live while away (#3470)`, async () => {
  let detail: BlogPost = {
    ...post,
    status: `scheduled`,
    publishAt: post.updatedAt,
    newsletterList: `news`,
  }
  const { memory } = await openEditor(`/blog/${ID}`, false, () => detail)
  const facts = () => document.querySelector(`[data-e2e=admin-blog-publishing]`)?.textContent
  expect(facts()).toContain(`Goes live`)
  await act(() => memory.navigate(`/users`))
  detail = {
    ...detail,
    status: `published`,
    publishedAt: post.updatedAt,
    newsletterSentAt: post.updatedAt,
    newsletterRecipients: 4,
    newsletterOutcome: {
      sent: 4,
      skipped: 0,
      failed: 0,
      lastAttemptFailed: 0,
      completedAt: post.updatedAt,
    },
  }
  await act(() => memory.navigate(`/blog/${ID}`))
  await settleEditor()
  expect(facts()).toContain(`Sent 4 · Skipped 0 · Failed 0`)
})

it(`keeps delivery counts on save and replaces them on reopen after a retry (#3470)`, async () => {
  const queued = {
    ...post,
    newsletterList: `news`,
    newsletterSentAt: post.createdAt,
    newsletterRecipients: 99,
  }
  let detail: BlogPost = {
    ...queued,
    newsletterOutcome: {
      sent: 3,
      skipped: null,
      failed: 2,
      lastAttemptFailed: 3,
      completedAt: null,
    },
  }
  const { memory } = await openEditor(
    `/blog/${ID}`,
    false,
    (method) => method === `POST` ? { ...queued, title: `Saved` } : detail,
  )
  const facts = () => document.querySelector(`[data-e2e=admin-blog-publishing]`)?.textContent
  expect(facts()).toContain(`Delivery so far`)
  expect(facts()).toContain(`Sent 3 · Skipped unknown · Failed 2`)
  expect(facts()).toContain(`Failed on last attempt 3`)
  await typeTitle(`Edited`)
  await click(document.querySelector(`[data-e2e=admin-blog-save]`)!)
  await settleEditor()
  expect(titleField().value).toBe(`Saved`)
  expect(facts()).toContain(`Sent 3 · Skipped unknown · Failed 2`)
  detail = {
    ...queued,
    newsletterOutcome: {
      sent: 4,
      skipped: 1,
      failed: 1,
      lastAttemptFailed: 0,
      completedAt: post.updatedAt,
    },
  }
  await act(() => memory.navigate(`/users`))
  await act(() => memory.navigate(`/blog/${ID}`))
  await settleEditor()
  expect(facts()).toContain(`Processing finished`)
  expect(facts()).toContain(`Sent 4 · Skipped 1 · Failed 1`)
  expect(facts()).toContain(`Failed on last attempt 0`)
  detail = queued
  await act(() => memory.navigate(`/users`))
  await act(() => memory.navigate(`/blog/${ID}`))
  await settleEditor()
  expect(facts()).toContain(`No delivery report yet.`)
  expect(facts()).not.toContain(`Sent 4`)
})

it(`asks before a g shortcut leaves unsaved edits, keeps them on Keep editing, leaves on Leave`, async () => {
  const { memory, pressGoToUsers } = await openEditor()
  await typeTitle(`Hello, edited`)

  await pressGoToUsers()
  expect(document.querySelector(`dialog`)?.textContent).toContain(`Leave without saving?`)
  expect(memory.history.at(-1)).toBe(`/blog/${ID}`)

  await click(dialogButton(`Keep editing`))
  expect(document.querySelector(`dialog`)).toBeNull()
  expect(memory.history.at(-1)).toBe(`/blog/${ID}`)
  expect(titleField().value).toBe(`Hello, edited`)

  await pressGoToUsers()
  await click(dialogButton(`Leave`))
  expect(memory.history.at(-1)).toBe(`/users`)
  expect(document.querySelector(`[data-e2e=users-page]`)).not.toBeNull()
})

it(`lets a g shortcut leave at once when nothing is unsaved`, async () => {
  const { memory, pressGoToUsers } = await openEditor()
  expect(titleField().value).toBe(`Hello`)
  await pressGoToUsers()
  expect(document.querySelector(`dialog`)).toBeNull()
  expect(memory.history.at(-1)).toBe(`/users`)
})

it(`asks before an in-app link leaves unsaved edits, and leaves once on Leave`, async () => {
  const { memory } = await openEditor()
  await typeTitle(`Hello, edited`)
  const back = document.querySelector(`a[href="/blog"]`)
  if (!back) throw new Error(`no link back to the list`)

  await click(back)
  expect(document.querySelector(`dialog`)?.textContent).toContain(`Leave without saving?`)
  expect(memory.history.at(-1)).toBe(`/blog/${ID}`)

  await click(dialogButton(`Leave`))
  expect(document.querySelector(`dialog`)).toBeNull()
  expect(memory.history.at(-1)).toBe(`/blog`)
})

it(`puts focus in Title when opening /blog/new from the list and keeps the body hint stable (#1593)`, async () => {
  const { memory } = await openEditor(`/blog`)
  await act(() => memory.navigate(`/blog/new`))
  const initialHint = document.getElementById(`blog-bodyMd-hint`)?.textContent
  expect(document.activeElement?.getAttribute(`data-e2e`)).toBe(`admin-blog-title-field`)
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20))
  })
  expect(document.activeElement?.getAttribute(`data-e2e`)).toBe(`admin-blog-title-field`)
  expect(document.getElementById(`blog-bodyMd-hint`)?.textContent).toBe(initialHint)
})

it(`fetches an existing post by id but opens /blog/new with an empty title and no post read`, async () => {
  const { memory, requests } = await openEditor()
  expect(requests).toContain(`/api/admin/blog/posts/${ID}`)
  expect(titleField().value).toBe(post.title)
  requests.length = 0
  await act(() => memory.navigate(`/blog/new`))
  expect(requests.filter((path) => path.startsWith(`/api/admin/blog/posts/`))).toEqual([])
  expect(titleField().value).toBe(``)
})

it(`puts focus in Title when opening /blog/new after editing an existing post (#1593)`, async () => {
  const { memory } = await openEditor(`/blog/${ID}`)
  await act(() => memory.navigate(`/blog`))
  await act(() => memory.navigate(`/blog/new`))
  expect(document.activeElement?.getAttribute(`data-e2e`)).toBe(`admin-blog-title-field`)
})

const hasInsertImage = () => document.querySelector(`[data-e2e=admin-blog-insert-image]`) !== null

for (const path of [`/blog/new`, `/blog/${ID}`]) {
  it(`hides Insert image on ${path} only once Files is known to be off (#3459)`, async () => {
    const { moduleIds } = await openEditor(path)
    expect(hasInsertImage()).toBe(true)
    await act(() => {
      moduleIds.value = new Set([`blog`])
    })
    expect(hasInsertImage()).toBe(false)
    expect(titleField()).not.toBeNull()
    await act(() => {
      moduleIds.value = new Set([`blog`, `files`])
    })
    expect(hasInsertImage()).toBe(true)
  })
}

it(`keeps Insert image hidden from the demo admin with Files on`, async () => {
  const { moduleIds } = await openEditor(`/blog/new`, true)
  await act(() => {
    moduleIds.value = new Set([`blog`, `files`])
  })
  expect(titleField()).not.toBeNull()
  expect(hasInsertImage()).toBe(false)
})

for (const kind of [PostVideoKind.VIDEO, PostVideoKind.SHORT]) {
  const tab = kind === PostVideoKind.VIDEO ? `video` : `short`
  it(`hides both file actions on ${tab} when Files is off and keeps the title editable`, async () => {
    const present = kind === PostVideoKind.SHORT
    videos = [{ ...video, kind, captions: present, thumbnail: present }]
    const { moduleIds } = await openEditor(`/blog/${ID}/video?kind=${tab}`)
    const actions = () =>
      document.querySelectorAll(`#blog-video-captions, #blog-video-thumbnail`).length
    expect(actions()).toBe(2)
    await act(() => {
      moduleIds.value = new Set([`blog`])
    })
    expect(actions()).toBe(0)
    expect(titleField(`admin-blog-video-title-field`).disabled).toBe(false)
    await act(() => {
      moduleIds.value = new Set([`blog`, `files`])
    })
    expect(actions()).toBe(2)
  })
}

it(`opens a post's video page on the tab its address names, and keeps a tab change in the address`, async () => {
  const { memory } = await openEditor(`/blog/${ID}/video?kind=short`)
  expect(document.querySelector(`[data-e2e=admin-blog-video-title]`)).not.toBe(null)
  expect(titleField()).toBe(null)
  expect(document.querySelector(`[data-e2e=admin-blog-video-empty]`)?.textContent).toContain(
    `No Short for this post yet`,
  )
  const [video] = [...document.querySelectorAll(`[data-e2e=admin-blog-video-tab]`)]
  await click(video!)
  expect(memory.history.at(-1)).toBe(`/blog/${ID}/video`)
})

it(`changes the video page's tab without asking, and keeps what is not saved`, async () => {
  const short = { ...video, id: `0195f0b4-3c1e-7a00-8000-0000000000cc`, kind: PostVideoKind.SHORT }
  videos = [video, short]
  const { memory, pressGoToUsers } = await openEditor(`/blog/${ID}/video`)
  const tab = (index: number) =>
    document.querySelectorAll(`[data-e2e=admin-blog-video-tab]`)[index] as unknown as Element
  await typeTitle(`New title`, titleField(`admin-blog-video-title-field`))
  await click(tab(1))
  expect(memory.history.at(-1)).toBe(`/blog/${ID}/video?kind=short`)
  expect(document.querySelector(`dialog[open]`)).toBe(null)
  await click(tab(0))
  expect(titleField(`admin-blog-video-title-field`).value).toBe(`New title`)
  await pressGoToUsers()
  expect(document.querySelector(`dialog[open]`)).not.toBe(null)
})

const CHANNEL_ID = `0195f0b4-3c1e-7a00-8000-0000000000dd`
const MISSING_CHANNEL_ID = `0195f0b4-3c1e-7a00-8000-0000000000ee`

const channelRow: AdminBlogChannelRow = {
  id: CHANNEL_ID,
  name: `Mastodon`,
  kind: `mastodon`,
  address: `https://mastodon.example/@seed`,
  utmSource: `mastodon`,
  addUtm: true,
  autoPost: false,
  copyDelayDays: 0,
  languages: [`en`],
  startsAt: null,
  archivedAt: null,
  createdAt: `2026-10-20T10:00:00.000Z`,
  updatedAt: `2026-10-20T10:00:00.000Z`,
  version: 1,
  shares: 0,
  toDo: 0,
  lastError: null,
}

function makeChannelContext(
  initialPath: string,
  handler?: (path: string, init?: RequestInit) => Promise<AdminApiResult<unknown>>,
) {
  const memory = memoryLocation({ path: initialPath, record: true })
  const leaveGuard = createLeaveGuard()
  const navigate = guardNavigate(leaveGuard, memory.navigate)
  const sent: { path: string; method: string; body?: unknown }[] = []
  let list: AdminBlogChannelsResponse = {
    channels: [channelRow],
    livePosts: [],
    linkedinExpiresAt: null,
    autoPostMissingKeys: {},
  }
  const context: AdminContext = {
    request: ((path: string, init?: RequestInit) => {
      const method = init?.method ?? `GET`
      const body = init?.body ? JSON.parse(String(init.body)) : undefined
      sent.push({ path, method, body })
      if (handler) return handler(path, init)
      if (path === `/api/admin/blog/channels` && method === `GET`) return ok(list)
      if (path === `/api/admin/blog/channels` && method === `POST`) {
        list = {
          ...list,
          channels: [
            ...list.channels,
            {
              ...channelRow,
              ...(body as Partial<AdminBlogChannelRow>),
              shares: 0,
              toDo: 0,
              lastError: null,
            },
          ],
        }
        return ok({ saved: true })
      }
      return request(path, false)
    }) as AdminFetch,
    signedOut: () => {},
    toasts: createToastStore(),
    operator: { id: 7 } as User,
    navigate,
    leaveGuard,
    personTabs: [],
    moduleIds: signal<ReadonlySet<string> | null>(null),
    format: () => ({}) as Formatters,
  }
  return { memory, context, sent }
}

function mountShellSync(memory: ReturnType<typeof memoryLocation>, context: AdminContext) {
  root = document.createElement("div")
  document.body.append(root)
  render(
    <Router hook={memory.hook}>
      <Shell context={context} />
    </Router>,
    root,
  )
}

function channelNameField(): HTMLInputElement | null {
  return document.querySelector(`[data-e2e=blog-channel-name]`) as unknown as
    | HTMLInputElement
    | null
}

function channelAddressField(): HTMLInputElement | null {
  return document.querySelector(
    `[data-e2e=blog-channel-address]`,
  ) as unknown as HTMLInputElement | null
}

/**
 * Flushes `useEffect` scheduled by a `render(...)` called outside `act()`. `time` must be faked
 * before that render, so its timer is on the fake clock.
 */
async function flushEffects(time: FakeTime) {
  // Without requestAnimationFrame, Preact schedules effects with setTimeout(..., 100).
  await act(() => passTime(time, 120))
}

it(`holds loading skeleton on cold mount of /blog/channels/new before effects flush (#4139)`, async () => {
  const { memory, context } = makeChannelContext(`/blog/channels/new`)
  {
    using time = new FakeTime()
    mountShellSync(memory, context)
    expect(channelNameField() === null).toBe(true)
    expect(document.querySelector(`[role="status"]`) !== null).toBe(true)

    await flushEffects(time)
  }
  const name = channelNameField()
  expect(name !== null).toBe(true)
  await typeTitle(`Fast Channel`, name!)
  await settleEditor()
  expect(channelNameField()?.value).toBe(`Fast Channel`)
})

it(`resets form on unmount so remounting /blog/channels/new holds skeleton and opens blank (#4139)`, async () => {
  const { memory, context } = makeChannelContext(`/blog/channels/new`)
  await act(() => mountShellSync(memory, context))
  await settleEditor()
  await typeTitle(`Unsaved Draft`, channelNameField()!)
  expect(channelNameField()?.value).toBe(`Unsaved Draft`)

  await act(() => render(null, root!))
  {
    using time = new FakeTime()
    render(
      <Router hook={memory.hook}>
        <Shell context={context} />
      </Router>,
      root!,
    )
    expect(channelNameField() === null).toBe(true)
    expect(document.querySelector(`[role="status"]`) !== null).toBe(true)

    await flushEffects(time)
  }
  expect(channelNameField()?.value).toBe(``)
})

it(`holds loading skeleton on cold mount of /blog/channels/:id until channels load (#4139)`, async () => {
  let resolveList: ((value: AdminApiResult<AdminBlogChannelsResponse>) => void) | null = null
  const { memory, context } = makeChannelContext(`/blog/channels/${CHANNEL_ID}`, (path) => {
    if (path === `/api/admin/blog/channels`) {
      return new Promise((resolve) => {
        resolveList = resolve
      })
    }
    return request(path, false)
  })
  await act(() => mountShellSync(memory, context))
  expect(channelNameField() === null).toBe(true)
  expect(document.querySelector(`[role="status"]`) !== null).toBe(true)

  await act(async () => {
    resolveList!({
      ok: true,
      status: 200,
      data: {
        channels: [channelRow],
        livePosts: [],
        linkedinExpiresAt: null,
        autoPostMissingKeys: {},
      },
    })
  })
  await settleEditor()
  expect(channelNameField()?.value).toBe(`Mastodon`)
})

it(`holds loading skeleton on warm navigation from /blog/channels to /blog/channels/:id (#4139)`, async () => {
  const { memory, context } = makeChannelContext(`/blog/channels`)
  await act(() => mountShellSync(memory, context))
  await settleEditor()
  expect(document.querySelector(`[data-e2e=blog-channel-row]`) !== null).toBe(true)

  // Navigate without act so render 1 commits before useEffect calls openChannel(id).
  {
    using time = new FakeTime()
    memory.navigate(`/blog/channels/${CHANNEL_ID}`)
    render(
      <Router hook={memory.hook}>
        <Shell context={context} />
      </Router>,
      root!,
    )
    expect(channelNameField() === null).toBe(true)
    expect(document.querySelector(`[role="status"]`) !== null).toBe(true)

    await flushEffects(time)
  }
  expect(channelNameField()?.value).toBe(`Mastodon`)
})

it(`holds loading skeleton when navigating from /blog/channels/:id to /blog/channels/new (#4139)`, async () => {
  const { memory, context } = makeChannelContext(`/blog/channels/${CHANNEL_ID}`)
  await act(() => mountShellSync(memory, context))
  await settleEditor()
  expect(channelNameField()?.value).toBe(`Mastodon`)

  {
    using time = new FakeTime()
    memory.navigate(`/blog/channels/new`)
    render(
      <Router hook={memory.hook}>
        <Shell context={context} />
      </Router>,
      root!,
    )
    expect(channelNameField() === null).toBe(true)
    expect(document.querySelector(`[role="status"]`) !== null).toBe(true)

    await flushEffects(time)
  }
  expect(channelNameField()?.value).toBe(``)
})

it(`shows not found on /blog/channels/:missingId after channels load (#4139)`, async () => {
  const { memory, context } = makeChannelContext(`/blog/channels/${MISSING_CHANNEL_ID}`)
  await act(() => mountShellSync(memory, context))
  await settleEditor()
  expect(document.querySelector(`[data-e2e=blog-channel-not-found]`) !== null).toBe(true)
  expect(channelNameField() === null).toBe(true)
})

it(`saves a new channel, reloads list, navigates to /blog/channels, and closes cleanly (#4139)`, async () => {
  const { memory, context, sent } = makeChannelContext(`/blog/channels/new`)
  await act(() => mountShellSync(memory, context))
  await settleEditor()
  await typeTitle(`Seed News`, channelNameField()!)
  await typeTitle(`https://mastodon.example/@news`, channelAddressField()!)

  const saveButton = document.querySelector(`[data-e2e=blog-channel-save]`)!
  await click(saveButton)
  await settleEditor()

  const posts = sent.filter((call) =>
    call.path === `/api/admin/blog/channels` && call.method === `POST`
  )
  expect(posts).toHaveLength(1)
  expect(posts[0].body).toMatchObject({
    name: `Seed News`,
    address: `https://mastodon.example/@news`,
  })
  expect(memory.history.at(-1)).toBe(`/blog/channels`)
  expect(
    sent.filter((call) => call.path === `/api/admin/blog/channels` && call.method === `GET`).length,
  ).toBeGreaterThanOrEqual(2)
})
