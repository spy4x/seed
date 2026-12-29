import { expect } from "@std/expect"
import { it } from "@std/testing/bdd"
import { createToastStore } from "@spy4x/preact-signals/toast"
import type { BlogPost, BlogProblem, BlogRevision } from "@domain/blog"
import type { FigurePreview } from "./figure-preview.tsx"
import type { AdminApiResult, AdminFetch } from "../../state.ts"
import { blogListHref } from "./module.tsx"
import { createBlogState } from "./state.ts"

const ok = <T>(data: T, status = 200) => ({ ok: true, status, data }) as AdminApiResult<T>
const fail = <T>(status: number, message: string, reason?: string) =>
  ({ ok: false, status, error: { status, message, ...(reason && { reason }) } }) as AdminApiResult<
    T
  >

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

type Answer = (path: string, init?: RequestInit) => Promise<AdminApiResult<unknown>> | undefined

/** A `request` that answers from `answer` (or the post) and records each call and body. */
function fakeRequest(answer: Answer = () => undefined) {
  const calls: string[] = []
  const request = ((path: string, init?: RequestInit) => {
    const body = init?.body === undefined ? `` : ` ${init.body}`
    calls.push(`${init?.method ?? `GET`} ${path}${body}`)
    return answer(path, init) ?? Promise.resolve(ok({ post }))
  }) as AdminFetch
  return { request, calls }
}

/** The website's figures, faked: a body's figure problems are those its fake answer carries. */
const fakeFigures: FigurePreview = {
  check: (body) => ({
    preview: {
      parts: body.segments.filter((segment) => segment.kind === `html`),
      words: body.words,
      readingMinutes: body.readingMinutes,
    },
    problems: body.problems,
  }),
}

/** The API's preview answer for `html`, with `problems`. */
const rendered = (html: string, problems: BlogProblem[] = []) =>
  ok({ segments: [{ kind: `html`, html }], headings: [], problems, words: 1, readingMinutes: 1 })

function build(answer?: Answer, newId = () => ID) {
  const { request, calls } = fakeRequest(answer)
  const toasts = createToastStore()
  const opened: string[] = []
  const state = createBlogState(request, toasts, () => ({ dateTime: () => `4 Mar 2031, 10:00` }), {
    newId,
    now: () => new Date(`2026-10-23T10:00:00.000Z`),
    open: (url) => void opened.push(url),
    figureExample: `<CostCalculator />`,
    figures: () => Promise.resolve(fakeFigures),
  })
  return { state, calls, toasts, opened }
}

it(`moves the slug with the title on a new post, and keeps a slug the operator typed`, () => {
  const { state } = build()
  state.openNew()
  state.edit({ ...state.editor.value.value, title: `My first post` })
  expect(state.editor.value.value.slug).toBe(`my-first-post`)
  state.edit({ ...state.editor.value.value, slug: `custom` })
  state.edit({ ...state.editor.value.value, title: `Another` })
  expect(state.editor.value.value.slug).toBe(`custom`)
  expect(state.unsaved()).toBe(true)
})

it(`creates the post with its client id on the first save, then saves with the version read`, async () => {
  const { state, calls } = build()
  state.openNew()
  state.edit({ ...state.editor.value.value, title: `Hello`, description: `A post.` })
  expect(await state.save()).toEqual(post)
  expect(calls[0]).toBe(
    `POST /api/admin/blog/posts {"id":"${ID}","title":"Hello","slug":"hello","description":"A post.","seoTitle":"","tldr":[],"intro":"","topic":"","coverUrl":"","coverAlt":"","authorUrl":"","relatedFeature":"","bodyMd":"","language":"en","translationOf":null}`,
  )
  expect(state.editor.value.saveStatus).toBe(`saved`)
  state.edit({ ...state.editor.value.value, title: `Hello again` })
  await state.save()
  expect(calls[1]).toContain(`POST /api/admin/blog/posts/${ID} `)
  expect(calls[1]).toContain(`"version":1`)
  expect(calls[1]).not.toContain(`significantUpdate`)
})

it(`sends "Significant update" only with a published post`, async () => {
  const published = { ...post, status: `published` as const, publishedAt: post.createdAt }
  const { state, calls } = build((_path, init) =>
    init?.method === undefined ? Promise.resolve(ok({ post: published })) : undefined
  )
  await state.openPost(ID)
  state.setSignificantUpdate(true)
  state.edit({ ...state.editor.value.value, bodyMd: `Changed.` })
  await state.save()
  expect(calls.at(-1)).toContain(`"significantUpdate":true`)
})

it(`checks the fields before it sends anything`, async () => {
  const { state, calls } = build()
  state.openNew()
  expect(await state.save()).toBe(null)
  expect(calls).toEqual([])
  expect(state.editor.value.errors.title).toBe(`AdminBlogEditor.addTitle`)
})

it(`sends the author link as typed, and an emptied one to clear it (#730)`, async () => {
  const { state, calls } = build()
  await state.openPost(ID)
  state.edit({ ...state.editor.value.value, authorUrl: ` https://example.com/about ` })
  await state.save()
  expect(calls.at(-1)).toContain(`"authorUrl":" https://example.com/about "`)
  state.edit({ ...state.editor.value.value, authorUrl: `` })
  await state.save()
  expect(calls.at(-1)).toContain(`"authorUrl":""`)
})

it(`sends the intro and the related feature as typed (#733)`, async () => {
  const { state, calls } = build()
  await state.openPost(ID)
  state.edit({ ...state.editor.value.value, intro: `Two sentences. `, relatedFeature: `realtime` })
  await state.save()
  expect(calls.at(-1)).toContain(`"intro":"Two sentences. "`)
  expect(calls.at(-1)).toContain(`"relatedFeature":"realtime"`)
})

it(`refuses an author link that is not https before it sends anything (#730)`, async () => {
  const { state, calls } = build()
  await state.openPost(ID)
  const sent = calls.length
  state.edit({ ...state.editor.value.value, authorUrl: `http://example.com/about` })
  expect(await state.save()).toBe(null)
  expect(calls.length).toBe(sent)
  expect(state.editor.value.errors).toEqual({ authorUrl: `AdminBlogEditor.httpsCover` })
})

it(`marks a conflict on 409 and saves nothing more until reloaded`, async () => {
  const { state, calls } = build((_path, init) =>
    init?.method === `POST`
      ? Promise.resolve(fail(409, `Someone else changed this post.`, `VERSION_CONFLICT`))
      : undefined
  )
  await state.openPost(ID)
  state.edit({ ...state.editor.value.value, title: `Mine` })
  await state.save()
  expect(state.editor.value.conflict).toBe(true)
  const sent = calls.length
  expect(await state.save()).toBe(null)
  expect(calls.length).toBe(sent)
  await state.reload()
  expect(state.editor.value.conflict).toBe(false)
  expect(state.editor.value.value.title).toBe(`Hello`)
})

it(`says a save that never reached the server was not saved`, async () => {
  const { state } = build((_path, init) =>
    init?.method === `POST` ? Promise.resolve(fail(0, `Something went wrong.`)) : undefined
  )
  await state.openPost(ID)
  state.edit({ ...state.editor.value.value, title: `Mine` })
  await state.save()
  expect(state.editor.value.saveStatus).toBe(`failed`)
  expect(state.unsaved()).toBe(true)
})

const lost = fail(0, `No reply.`)
const exists = fail(409, `Already exists.`, `ID_ALREADY_EXISTS`)
const edited = { ...post, bodyMd: `Edited.` }

/** The operator changes the body after the first create got no reply. */
async function lostCreate(...answers: AdminApiResult<unknown>[]) {
  const replies = [lost, ...answers]
  const { state, calls } = build(() => Promise.resolve(replies.shift() ?? lost))
  state.openNew()
  state.edit({
    ...state.editor.value.value,
    title: post.title,
    description: post.description,
    bodyMd: post.bodyMd,
  })
  expect(await state.save()).toBe(null)
  expect(state.editor.value.saveStatus).toBe(`failed`)
  state.edit({ ...state.editor.value.value, bodyMd: edited.bodyMd })
  return { state, calls }
}

it(`saves edits after lost create replies only after verifying the first draft (#2890)`, async () => {
  const saved = { ...edited, version: 2 }
  const { state, calls } = await lostCreate(lost, exists, ok({ post }), ok({ post: saved }))
  expect(await state.save()).toBe(null)
  const shown: BlogPost[] = []
  const saving = state.save((value) => shown.push(value))
  expect(await state.save()).toBe(null)
  expect(await saving).toEqual(saved)
  expect(calls).toHaveLength(5)
  expect(calls[3]).toBe(calls[0])
  expect(calls[4]).toContain(`POST /api/admin/blog/posts/${ID} `)
  expect(calls[4]).toContain(`"version":1`)
  expect(calls[4]).toContain(`"bodyMd":"Edited."`)
  expect(shown).toEqual([saved])
  expect(state.editor.value.post).toEqual(saved)
  expect(state.unsaved()).toBe(false)
})

it(`creates the edited draft directly when the first save never arrived`, async () => {
  const { state, calls } = await lostCreate(ok({ post: edited }))
  expect(await state.save()).toEqual(edited)
  expect(calls).toHaveLength(2)
  expect(calls[1]).toContain(`POST /api/admin/blog/posts {"id":"${ID}"`)
  expect(calls[1]).toContain(`"bodyMd":"Edited."`)
})

function unexpectedSuccess(): never {
  throw new Error(`Unexpected success`)
}

it(`keeps edits and stops when the original create no longer matches`, async () => {
  const { state, calls } = await lostCreate(exists, exists)
  expect(await state.save(unexpectedSuccess)).toBe(null)
  expect(calls).toHaveLength(3)
  expect(calls[2]).toBe(calls[0])
  expect(state.editor.value.errors).toEqual({ form: `Already exists.` })
  expect(state.editor.value.value.bodyMd).toBe(edited.bodyMd)
  expect(state.unsaved()).toBe(true)
})

it(`keeps edits in conflict if the post changes after verification`, async () => {
  const race = fail(409, `Changed.`, `VERSION_CONFLICT`)
  const { state, calls } = await lostCreate(exists, ok({ post }), race)
  expect(await state.save(unexpectedSuccess)).toBe(null)
  expect(state.editor.value.conflict).toBe(true)
  expect(state.editor.value.value.bodyMd).toBe(edited.bodyMd)
  expect(state.unsaved()).toBe(true)
  expect(await state.save()).toBe(null)
  expect(calls).toHaveLength(4)
})

it(`does not replay a lost create from another editor`, async () => {
  const { state, calls } = await lostCreate(exists)
  state.openNew()
  state.edit({ ...state.editor.value.value, title: `Other`, description: post.description })
  expect(await state.save()).toBe(null)
  expect(calls).toHaveLength(2)
  expect(state.editor.value.errors).toEqual({ form: `Already exists.` })
})

it(`does not retry an unchanged draft again when the id is taken`, async () => {
  const { state, calls } = await lostCreate(exists)
  state.edit({ ...state.editor.value.value, bodyMd: post.bodyMd })
  expect(await state.save()).toBe(null)
  expect(calls).toEqual([calls[0], calls[0]])
  expect(state.editor.value.errors).toEqual({ form: `Already exists.` })
})

it(`accepts an unchanged retry without writing a second version`, async () => {
  const { state, calls } = await lostCreate(ok({ post }))
  state.edit({ ...state.editor.value.value, bodyMd: post.bodyMd })
  expect(await state.save()).toEqual(post)
  expect(calls).toEqual([calls[0], calls[0]])
})

it(`shows a refused update on its field and keeps the edited draft`, async () => {
  const taken = fail(409, `Taken.`, `SLUG_TAKEN`)
  const { state, calls } = await lostCreate(exists, ok({ post }), taken)
  expect(await state.save(unexpectedSuccess)).toBe(null)
  expect(calls).toHaveLength(4)
  expect(state.editor.value.errors).toEqual({ slug: `AdminBlogEditor.slugTaken` })
  expect(state.editor.value.value.bodyMd).toBe(edited.bodyMd)
  expect(state.unsaved()).toBe(true)
})

it(`does not replay a create after leaving the editor during the retry`, async () => {
  const other = ok({ post: { ...post, id: `other` } })
  const { state, calls } = await lostCreate(exists, other, ok({ post }))
  const saving = state.save(unexpectedSuccess)
  await state.openPost(`other`)
  expect(await saving).toBe(null)
  expect(calls).toHaveLength(3)
  expect(state.editor.value.id).toBe(`other`)
})

it(`stops before updating if another post opens during verification`, async () => {
  const other = ok({ post: { ...post, id: `other` } })
  const { state, calls } = await lostCreate(exists, ok({ post }), other)
  const saving = state.save()
  await Promise.resolve()
  await state.openPost(`other`)
  expect(await saving).toBe(null)
  expect(calls).toHaveLength(4)
  expect(calls[2]).toBe(calls[0])
  expect(state.editor.value.id).toBe(`other`)
})

it(`shows a taken slug on the slug field`, async () => {
  const { state } = build((_path, init) =>
    init?.method === `POST`
      ? Promise.resolve(fail(409, `This address is taken.`, `SLUG_TAKEN`))
      : undefined
  )
  await state.openPost(ID)
  state.edit({ ...state.editor.value.value, title: `Mine` })
  await state.save()
  expect(state.editor.value.errors).toEqual({ slug: `AdminBlogEditor.slugTaken` })
})

/** Saves with the server refusing, and returns the editor's errors. */
async function refusedWith(error: Record<string, unknown>) {
  const { state } = build((_path, init) =>
    init?.method === `POST`
      ? Promise.resolve(
        { ok: false, status: 400, error: { status: 400, ...error } } as AdminApiResult<never>,
      )
      : undefined
  )
  await state.openPost(ID)
  state.edit({ ...state.editor.value.value, title: `Mine` })
  await state.save()
  return state.editor.value.errors
}

const TOO_LONG = { code: `maxLength`, values: { rule: 2000 } }

it(`shows a server refusal of the author link under that field only (#739)`, async () => {
  expect(await refusedWith({ message: `Keep the author link.`, fields: { authorUrl: TOO_LONG } }))
    .toEqual({ authorUrl: `Use at most 2,000 characters.` })
})

it(`shows a server refusal of the cover link under that field only (#739)`, async () => {
  expect(await refusedWith({ message: `Keep the cover link.`, fields: { coverUrl: TOO_LONG } }))
    .toEqual({ coverUrl: `Use at most 2,000 characters.` })
})

it(`keeps a refusal that names the form or no field under the form (#739)`, async () => {
  expect(await refusedWith({ message: `Nope.`, fields: { _form: TOO_LONG } })).toEqual({
    form: `Nope.`,
  })
  expect(await refusedWith({ message: `Nope.` })).toEqual({ form: `Nope.` })
})

it(`keeps a locked slug and an invalid translation on their fields (#739)`, async () => {
  expect(await refusedWith({ message: `Locked.`, reason: `SLUG_LOCKED` })).toEqual({
    slug: `Locked.`,
  })
  expect(await refusedWith({ message: `Bad.`, reason: `TRANSLATION_INVALID` })).toEqual({
    translationOf: `Bad.`,
  })
})

it(`saves unsaved changes before publishing, and always names the list, null for none`, async () => {
  const { state, calls, toasts } = build()
  await state.openPost(ID)
  state.edit({ ...state.editor.value.value, bodyMd: `New text.` })
  state.openDialog(`publish`)
  await state.publish({ at: null, list: null })
  expect(calls.slice(1)).toEqual([
    expect.stringContaining(`POST /api/admin/blog/posts/${ID} `),
    `POST /api/admin/blog/posts/${ID}/publish {"version":1,"newsletterList":null}`,
  ])
  expect(toasts.list.value.at(-1)?.body).toBe(`Published.`)
  expect(state.dialog.value.dialog).toBe(null)
})

it(`publishes now to the chosen list and says the newsletter email is on its way`, async () => {
  const { state, calls, toasts } = build()
  await state.openPost(ID)
  state.openDialog(`publish`)
  await state.publish({ at: null, list: `news` })
  expect(calls.at(-1)).toBe(
    `POST /api/admin/blog/posts/${ID}/publish {"version":1,"newsletterList":"news"}`,
  )
  expect(toasts.list.value.at(-1)?.body).toBe(`Published. The newsletter email is on its way.`)
})

it(`publishes with the chosen list and time, and says when it goes live`, async () => {
  const scheduled = {
    ...post,
    status: `scheduled` as const,
    publishAt: `2031-03-04T10:00:00.000Z`,
    newsletterList: `news`,
  }
  const { state, calls, toasts } = build((path) =>
    path.endsWith(`/publish`) ? Promise.resolve(ok({ post: scheduled })) : undefined
  )
  await state.openPost(ID)
  state.openDialog(`publish`)
  await state.publish({ at: scheduled.publishAt, list: `news` })
  expect(calls.at(-1)).toBe(
    `POST /api/admin/blog/posts/${ID}/publish {"version":1,"at":"2031-03-04T10:00:00.000Z","newsletterList":"news"}`,
  )
  expect(toasts.list.value.at(-1)?.body).toBe(`Scheduled for 4 Mar 2031, 10:00.`)
  expect(state.editor.value.post?.status).toBe(`scheduled`)
})

it(`opens no publish dialog for an empty post, and says why on the body`, async () => {
  const { state } = build((_path, init) =>
    init?.method === undefined ? Promise.resolve(ok({ post: { ...post, bodyMd: `` } })) : undefined
  )
  await state.openPost(ID)
  state.openDialog(`publish`)
  expect(state.dialog.value.dialog).toBe(null)
  expect(state.editor.value.errors).toEqual({ bodyMd: `AdminBlogEditor.emptyPost` })
})

it(`keeps a refused action's dialog open with the reason`, async () => {
  const { state } = build((path) =>
    path.endsWith(`/unpublish`)
      ? Promise.resolve(fail(409, `This post is not published.`, `NOT_PUBLISHED`))
      : undefined
  )
  await state.openPost(ID)
  state.openDialog(`unpublish`)
  await state.unpublish()
  expect(state.dialog.value).toEqual({
    dialog: `unpublish`,
    pending: false,
    error: `This post is not published.`,
  })
})

it(`deletes with the version read, says so, and lets the page leave without asking`, async () => {
  const { state, calls, toasts } = build((path) =>
    path.endsWith(`/delete`) ? Promise.resolve(ok({ deleted: true })) : undefined
  )
  await state.openPost(ID)
  state.openDialog(`delete`)
  expect(await state.remove()).toBe(true)
  expect(calls.at(-1)).toBe(`POST /api/admin/blog/posts/${ID}/delete {"version":1}`)
  expect(toasts.list.value.at(-1)?.body).toBe(`Post deleted.`)
  expect(state.unsaved()).toBe(false)
})

it(`answers a missing post as not found`, async () => {
  const { state } = build(() => Promise.resolve(fail(404, `This post does not exist.`)))
  await state.openPost(ID)
  expect(state.editor.value.notFound).toBe(true)
  expect(state.unsaved()).toBe(false)
})

it(`renders the preview once per text and knows the figure example before loading (#1593)`, async () => {
  const { state, calls } = build((path) =>
    path.endsWith(`/preview`) ? Promise.resolve(rendered(`<p>Text.</p>`)) : undefined
  )
  expect(state.figureExample).toBe(`<CostCalculator />`)
  await state.openPost(ID)
  await state.renderPreview()
  await state.renderPreview()
  expect(calls.filter((call) => call.includes(`/preview`))).toEqual([
    `POST /api/admin/blog/preview {"bodyMd":"Text."}`,
  ])
  expect(state.preview.value.preview?.parts).toEqual([{ kind: `html`, html: `<p>Text.</p>` }])
  expect(state.figureExample).toBe(`<CostCalculator />`)
})

it(`points the preview's post images at the admin's copy, which the admin host can reach`, async () => {
  const image = `019a2f6c-0c00-7000-8000-00000000b001`
  const { state } = build((path) =>
    path.endsWith(`/preview`)
      ? Promise.resolve(rendered(`<p><img src="/blog/images/${image}/widest.webp" alt="A"></p>`))
      : undefined
  )
  await state.openPost(ID)
  await state.renderPreview()
  expect(state.preview.value.preview?.parts).toEqual([
    { kind: `html`, html: `<p><img src="/api/admin/blog/images/${image}" alt="A"></p>` },
  ])
})

it(`keeps the last figure problems when a later check fails (#620)`, async () => {
  const problem: BlogProblem = { line: 3, code: `unknown`, tag: `Chart`, detail: `` }
  let failing = false
  const { state } = build((path) =>
    path.endsWith(`/preview`)
      ? Promise.resolve(
        failing ? fail(503, `Down for a moment.`) : rendered(`<p>Text.</p>`, [problem]),
      )
      : undefined
  )
  await state.openPost(ID)
  await state.renderPreview()
  expect(state.preview.value.problems).toEqual([problem])
  failing = true
  state.edit({ ...state.editor.value.value, bodyMd: `Text, changed.` })
  await state.renderPreview()
  expect(state.preview.value.error).toBe(`Down for a moment.`)
  expect(state.preview.value.problems).toEqual([problem])
})

it(`reads the list with its status and search, and drops an answer the page has left`, async () => {
  let release: (value: AdminApiResult<unknown>) => void = () => {}
  const late = new Promise<AdminApiResult<unknown>>((resolve) => release = resolve)
  const empty = { posts: [], counts: { all: 0, draft: 0, scheduled: 0, published: 0 } }
  const { state, calls } = build((path) =>
    path.includes(`q=old`) ? late : Promise.resolve(ok(empty))
  )
  const first = state.loadList({ status: `draft`, query: `old` })
  await state.loadList({ status: null, query: `` })
  release(ok({ ...empty, counts: { ...empty.counts, all: 9 } }))
  await first
  expect(calls).toEqual([
    `GET /api/admin/blog/posts?status=draft&q=old`,
    `GET /api/admin/blog/posts`,
  ])
  expect(state.list.value.list?.counts.all).toBe(0)
})

it(`keeps the status in the list's address and the search out of it`, () => {
  expect(blogListHref({ status: `scheduled`, query: `secret` })).toBe(`/blog?status=scheduled`)
  expect(blogListHref({ status: null, query: `secret` })).toBe(`/blog`)
})

it(`offers "View post" after publishing when the website's address is known`, async () => {
  const live = { ...post, status: `published` as const, publishedAt: post.createdAt }
  const { state, toasts, opened } = build((path) =>
    path.endsWith(`/newsletter`)
      ? Promise.resolve(ok({ enabled: false, lists: [], siteUrl: `https://www.example.com` }))
      : path.endsWith(`/topics`)
      ? Promise.resolve(ok({ topics: [] }))
      : path.endsWith(`/posts`)
      ? Promise.resolve(ok({ posts: [], counts: { all: 0, draft: 0, scheduled: 0, published: 0 } }))
      : path.endsWith(`/publish`)
      ? Promise.resolve(ok({ post: live }))
      : undefined
  )
  await state.loadExtras()
  await state.openPost(ID)
  state.openDialog(`publish`)
  await state.publish({ at: null, list: null })
  toasts.list.value.at(-1)?.action?.onAction()
  expect(opened).toEqual([`https://www.example.com/blog/hello`])
})

// #region History

const NEWER = `0195f0b4-3c1e-7a00-8000-0000000000b2`
const OLDER = `0195f0b4-3c1e-7a00-8000-0000000000b1`

/** An earlier version of `post`: its fields as saved at `savedAt`, with `changes`. */
const revisionOf = (id: string, changes: Partial<BlogRevision> = {}): BlogRevision => ({
  id,
  savedAt: `2026-10-22T10:00:00.000Z`,
  savedBy: `Ann`,
  slug: post.slug,
  title: post.title,
  seoTitle: post.seoTitle,
  description: post.description,
  tldr: post.tldr,
  topic: post.topic,
  coverUrl: post.coverUrl,
  coverAlt: post.coverAlt,
  intro: null,
  relatedFeature: null,
  authorUrl: post.authorUrl,
  bodyMd: post.bodyMd,
  language: post.language,
  translationOf: post.translationOf,
  ...changes,
})

const HISTORY = [
  revisionOf(NEWER, { title: `Hello, rewritten`, bodyMd: `Worse.` }),
  revisionOf(OLDER, { slug: `hello-first`, title: `Hello, first`, bodyMd: `The good text.` }),
]

/** Answers the post, its versions' list, and each version by id. */
const historyAnswer = (opened: BlogPost = post): Answer => (path) => {
  if (path.endsWith(`/revisions`)) {
    return Promise.resolve(ok({
      revisions: HISTORY.map(({ id, savedAt, savedBy, title }) => ({
        id,
        savedAt,
        savedBy,
        title,
      })),
    }))
  }
  const revision = HISTORY.find((entry) => path.endsWith(`/revisions/${entry.id}`))
  return Promise.resolve(revision ? ok({ revision }) : ok({ post: opened }))
}

/** Lets the reads History starts on its own finish. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

it(`History reads the list and the newest version, and reads a version picked again only once`, async () => {
  const { state, calls } = build(historyAnswer())
  await state.openPost(ID)
  state.openDialog(`history`)
  await settle()
  expect(state.history.value.revisions?.map((entry) => entry.id)).toEqual([NEWER, OLDER])
  expect(state.history.value.selected?.bodyMd).toBe(`Worse.`)
  await state.selectRevision(OLDER)
  await state.selectRevision(NEWER)
  expect(state.history.value.selected?.id).toBe(NEWER)
  expect(calls.slice(1)).toEqual([
    `GET /api/admin/blog/posts/${ID}/revisions`,
    `GET /api/admin/blog/posts/${ID}/revisions/${NEWER}`,
    `GET /api/admin/blog/posts/${ID}/revisions/${OLDER}`,
  ])
})

it(`closing History ignores a late list without requesting the newest version`, async () => {
  const { state, calls } = build(historyAnswer())
  await state.openPost(ID)
  state.openDialog(`history`)
  state.closeDialog()
  await settle()
  expect(state.history.value.revisions).toBeNull()
  expect(calls.slice(1)).toEqual([`GET /api/admin/blog/posts/${ID}/revisions`])
})

it(`History drops a version's answer that comes after another version was picked`, async () => {
  let answerOlder: (value: AdminApiResult<unknown>) => void = () => {}
  const { state } = build((path, init) =>
    path.endsWith(`/revisions/${OLDER}`)
      ? new Promise((resolve) => answerOlder = resolve)
      : historyAnswer()(path, init)
  )
  await state.openPost(ID)
  state.openDialog(`history`)
  await settle()
  const late = state.selectRevision(OLDER)
  await state.selectRevision(NEWER)
  answerOlder(ok({ revision: HISTORY[1] }))
  await late
  expect(state.history.value.selectedId).toBe(NEWER)
  expect(state.history.value.selected?.bodyMd).toBe(`Worse.`)
})

it(`History says why its list failed, and Try again reads it again`, async () => {
  let failing = true
  const { state } = build((path, init) =>
    failing && path.endsWith(`/revisions`)
      ? Promise.resolve(fail(500, `Couldn't reach the server.`))
      : historyAnswer()(path, init)
  )
  await state.openPost(ID)
  state.openDialog(`history`)
  await settle()
  expect(state.history.value.listError).toBe(`Couldn't reach the server.`)
  failing = false
  await state.retryHistory()
  expect(state.history.value.listError).toBe(null)
  expect(state.history.value.selected?.id).toBe(NEWER)
})

it(`restoring a version puts its fields in the editor unsaved, closes History and says to save`, async () => {
  const { state, calls, toasts } = build(historyAnswer())
  await state.openPost(ID)
  state.edit({ ...state.editor.value.value, title: `` })
  await state.save()
  expect(state.editor.value.errors.title).toBe(`AdminBlogEditor.addTitle`)
  state.openDialog(`history`)
  await settle()
  state.restoreRevision(HISTORY[1])
  expect(state.editor.value.errors).toEqual({})
  expect(state.editor.value.value).toMatchObject({
    slug: `hello-first`,
    title: `Hello, first`,
    bodyMd: `The good text.`,
  })
  expect(state.editor.value.saveStatus).toBe(`unsaved`)
  expect(state.dialog.value.dialog).toBe(null)
  expect(toasts.list.value.at(-1)?.body).toBe(`Earlier version restored. Save to keep it.`)
  // Not saved yet, so not a success.
  expect(toasts.list.value.at(-1)?.type).toBe(`info`)
  // Nothing is written: the operator saves the restored fields, or leaves them.
  expect(calls.filter((call) => call.startsWith(`POST`))).toEqual([])
})

it(`restoring a version of a published post keeps its address, which only Change URL moves`, async () => {
  const published = { ...post, status: `published` as const, publishedAt: post.createdAt }
  const { state } = build(historyAnswer(published))
  await state.openPost(ID)
  state.restoreRevision(HISTORY[1])
  expect(state.editor.value.value.slug).toBe(`hello`)
  expect(state.editor.value.value.title).toBe(`Hello, first`)
})

// #endregion

// #region Images

const IMAGE = `019a2f6c-0c00-7000-8000-00000000b001`
const png = (size = 3) => new File([new Uint8Array(size)], `shot.png`, { type: `image/png` })

it(`uploads an image as its type under a new id, then puts it in the body over the selection`, async () => {
  const { state, calls } = build(
    (path) => path.includes(`/images`) ? Promise.resolve(ok({ id: IMAGE }, 201)) : undefined,
    () => IMAGE,
  )
  await state.openPost(ID)
  state.openImage()
  const caret = await state.insertImage(png(), `The [new] page`, { start: 0, end: 5 })

  expect(calls.at(-1)).toBe(`POST /api/admin/blog/images?id=${IMAGE} [object File]`)
  const markdown = `![The \\[new\\] page](/blog/images/${IMAGE}/widest.webp)`
  expect(state.editor.value.value.bodyMd).toBe(markdown)
  expect(caret).toBe(markdown.length)
  expect(state.image.value).toEqual({ open: false, pending: false, error: null })
  expect(state.unsaved()).toBe(true)
})

it(`refuses an image of another type, or over 20 MB, in words before any upload`, async () => {
  const { state, calls } = build()
  await state.openPost(ID)
  state.openImage()
  const gif = new File([`GIF89a`], `cat.gif`, { type: `image/gif` })
  expect(await state.insertImage(gif, `A cat`, null)).toBe(null)
  expect(state.image.value.error).toBe(`cat.gif is not a JPEG, PNG, WebP or HEIC image.`)
  expect(await state.insertImage(png(20 * 1024 * 1024 + 1), `A page`, null)).toBe(null)
  expect(state.image.value.error).toBe(`shot.png is larger than 20 MB.`)

  expect(calls.filter((call) => call.includes(`/images`))).toEqual([])
  expect(state.editor.value.value.bodyMd).toBe(`Text.`)
  expect(state.image.value.open).toBe(true)
})

it(`keeps the dialog open with the API's reason when an upload fails, and retries the same id`, async () => {
  let answers = 0
  let ids = 0
  const { state, calls } = build(
    (path) =>
      path.includes(`/images`)
        ? Promise.resolve(answers++ === 0 ? fail(409, `Files are off.`, `FILES_OFF`) : ok({}, 201))
        : undefined,
    () => `019a2f6c-0c00-7000-8000-00000000b00${ids++}`,
  )
  await state.openPost(ID)
  state.openImage()
  const file = png()
  expect(await state.insertImage(file, `A page`, null)).toBe(null)
  expect(state.image.value).toEqual({ open: true, pending: false, error: `Files are off.` })
  expect(state.editor.value.value.bodyMd).toBe(`Text.`)

  await state.insertImage(file, `A page`, null)
  const uploads = calls.filter((call) => call.includes(`/images`))
  expect(uploads.length).toBe(2)
  expect(uploads[1]).toBe(uploads[0])
  expect(state.editor.value.value.bodyMd).toContain(`\n\n![A page](/blog/images/`)
})

it(`hides "Insert image" from the public demo's admin and shows it to any other operator`, async () => {
  const demo = { email: `demo@example.com`, password: `demo` }
  for (const [email, hidden] of [[`Demo@example.com`, true], [`ann@example.com`, false]] as const) {
    const { state } = build((path) =>
      path === `/api/auth/demo`
        ? Promise.resolve(ok({ admin: demo }))
        : path === `/api/auth/email`
        ? Promise.resolve(ok({ email }))
        : undefined
    )
    await state.readDemo()
    expect(state.demo.value).toBe(hidden)
  }
  const { state } = build((path) =>
    path === `/api/auth/demo` ? Promise.resolve(ok({ admin: null })) : undefined
  )
  await state.readDemo()
  expect(state.demo.value).toBe(false)
})

// #endregion
