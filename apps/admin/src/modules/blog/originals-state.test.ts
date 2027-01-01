import { expect } from "@std/expect"
import { it } from "@std/testing/bdd"
import { createToastStore } from "@spy4x/preact-signals/toast"
import type { BlogPost, BlogRevision } from "@domain/blog"
import type { AdminApiResult, AdminFetch } from "../../state.ts"
import { createBlogState } from "./state.ts"

const ok = <T>(data: T, status = 200) => ({ ok: true, status, data }) as AdminApiResult<T>
const ID = `0195f0b4-3c1e-7a00-8000-0000000000aa`
const NEWER = `0195f0b4-3c1e-7a00-8000-0000000000b2`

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

const ORIGINAL_A = {
  id: `0195f0b4-3c1e-7a00-8000-000000000101`,
  title: `Older English original`,
  language: `en` as const,
  coverUrl: `https://images.example.com/a.webp`,
  coverAlt: `Cover A`,
  coverFile: null,
}

const ORIGINAL_B = {
  id: `0195f0b4-3c1e-7a00-8000-000000000102`,
  title: `Newer German original`,
  language: `de` as const,
  coverUrl: null,
  coverAlt: null,
  coverFile: `b.webp`,
}

type Answer = (path: string, init?: RequestInit) => Promise<AdminApiResult<unknown>> | undefined

function build(answer: Answer) {
  const calls: string[] = []
  const request = ((path: string, init?: RequestInit) => {
    const body = init?.body === undefined ? `` : ` ${init.body}`
    calls.push(`${init?.method ?? `GET`} ${path}${body}`)
    return answer(path, init) ?? Promise.resolve(ok({ post }))
  }) as AdminFetch
  const state = createBlogState(
    request,
    createToastStore(),
    () => ({ dateTime: () => `4 Mar 2031, 10:00` }),
    {
      newId: () => ID,
      now: () => new Date(`2026-10-23T10:00:00.000Z`),
      open: () => {},
      figureExample: null,
      figures: () => Promise.reject(new Error(`unused`)),
    },
  )
  return { state, calls }
}

it(`searches originals, drops stale out-of-order responses, and retries after errors`, async () => {
  let resolveFirst!: (value: AdminApiResult<unknown>) => void
  let failNext = false
  const { state, calls } = build((path) => {
    if (!path.includes(`/originals`)) return undefined
    if (failNext) {
      return Promise.resolve({
        ok: false,
        status: 500,
        error: { message: `Server unavailable.` },
      } as AdminApiResult<unknown>)
    }
    if (path.includes(`q=first`)) {
      return new Promise((resolve) => {
        resolveFirst = resolve
      })
    }
    if (path.includes(`q=second`)) {
      return Promise.resolve(ok({ originals: [ORIGINAL_B] }))
    }
    return Promise.resolve(ok({ originals: [ORIGINAL_A] }))
  })

  await state.openPost(ID)
  state.edit({ ...state.editor.value.value, language: `fr` })
  const p1 = state.searchOriginals(`first`)
  const p2 = state.searchOriginals(`second`)
  await p2
  expect(state.originals.value).toEqual([ORIGINAL_B])
  expect(state.originalsPending.value).toBe(false)
  expect(state.originalsError.value).toBeNull()

  resolveFirst(ok({ originals: [ORIGINAL_A] }))
  await p1
  // Stale response must be dropped.
  expect(state.originals.value).toEqual([ORIGINAL_B])
  expect(
    calls.some((call) => call.includes(`/originals?q=second&excludeId=${ID}&excludeLanguage=fr`)),
  ).toBe(true)

  failNext = true
  await state.searchOriginals(`broken`)
  expect(state.originalsPending.value).toBe(false)
  expect(state.originalsError.value).toBe(`Server unavailable.`)
  expect(state.originals.value).toEqual([])

  failNext = false
  await state.retryOriginals()
  expect(state.originalsError.value).toBeNull()
  expect(state.originals.value).toEqual([ORIGINAL_A])
})

it(`fetches selectedOriginal by id on openPost, reload and restoreRevision, and keeps it on language change`, async () => {
  const translated: BlogPost = {
    ...post,
    language: `de`,
    translationOf: ORIGINAL_A.id,
  }
  const { state, calls } = build((path) => {
    if (path.endsWith(`/posts/${ID}`)) return Promise.resolve(ok({ post: translated }))
    if (path.includes(`/originals?id=${ORIGINAL_A.id}`)) {
      return Promise.resolve(ok({ originals: [ORIGINAL_A] }))
    }
    return undefined
  })

  await state.openPost(ID)
  await Promise.resolve()
  await Promise.resolve()
  expect(state.selectedOriginal.value).toEqual(ORIGINAL_A)
  expect(calls).toContain(`GET /api/admin/blog/originals?id=${ORIGINAL_A.id}`)

  // Switching post language to match original keeps selectedOriginal and translationOf.
  state.edit({ ...state.editor.value.value, language: `en` })
  expect(state.editor.value.value.translationOf).toBe(ORIGINAL_A.id)
  expect(state.selectedOriginal.value).toEqual(ORIGINAL_A)

  // Selecting an original resets the query and copies cover; clearing leaves copied cover.
  state.originalsQuery.value = `older`
  state.selectOriginal(ORIGINAL_A)
  expect(state.originalsQuery.value).toBe(``)
  expect(state.editor.value.value.coverUrl).toBe(ORIGINAL_A.coverUrl)
  state.selectOriginal(null)
  expect(state.editor.value.value.translationOf).toBe(``)
  expect(state.selectedOriginal.value).toBeNull()
  expect(state.editor.value.value.coverUrl).toBe(ORIGINAL_A.coverUrl)

  // Restoring a revision with translationOf resolves selectedOriginal.
  state.restoreRevision(revisionOf(NEWER, { language: `de`, translationOf: ORIGINAL_A.id }))
  await Promise.resolve()
  await Promise.resolve()
  expect(state.selectedOriginal.value).toEqual(ORIGINAL_A)

  // openNew clears selectedOriginal.
  state.openNew()
  expect(state.selectedOriginal.value).toBeNull()
})

it(`resets query, error, selection, and drops in-flight searches when switching posts`, async () => {
  const ID_B = `0195f0b4-3c1e-7a00-8000-0000000000bb`
  let resolveSearch!: (value: AdminApiResult<unknown>) => void
  const { state } = build((path) => {
    if (path.includes(`/originals?q=stale`)) {
      return new Promise((resolve) => {
        resolveSearch = resolve
      })
    }
    if (path.endsWith(`/posts/${ID_B}`)) {
      return Promise.resolve(ok({ post: { ...post, id: ID_B } }))
    }
    return undefined
  })

  await state.openPost(ID)
  state.selectOriginal(ORIGINAL_A)
  state.originalsError.value = `Previous error.`
  const pendingSearch = state.searchOriginals(`stale`)
  expect(state.originalsPending.value).toBe(true)

  await state.openPost(ID_B)
  expect(state.originalsQuery.value).toBe(``)
  expect(state.originalsError.value).toBeNull()
  expect(state.selectedOriginal.value).toBeNull()
  expect(state.originalsPending.value).toBe(false)

  // Stale response from post A must not overwrite post B state.
  resolveSearch({
    ok: false,
    status: 500,
    error: { message: `Late failure.` },
  } as AdminApiResult<unknown>)
  await pendingSearch
  expect(state.originalsError.value).toBeNull()
  expect(state.originalsPending.value).toBe(false)
})

it(`passes excludeId and excludeLanguage on loadExtras and clears stale error`, async () => {
  const { state, calls } = build((path) =>
    path.endsWith(`/newsletter`)
      ? Promise.resolve(ok({ enabled: false, lists: [], siteUrl: `https://www.example.com` }))
      : path.endsWith(`/topics`)
      ? Promise.resolve(ok({ topics: [] }))
      : path.startsWith(`/api/admin/blog/originals`)
      ? Promise.resolve(ok({ originals: [ORIGINAL_B] }))
      : undefined
  )
  state.openNew()
  state.originalsError.value = `Stale error.`
  await state.loadExtras()
  expect(calls).toContain(`GET /api/admin/blog/originals?excludeId=${ID}&excludeLanguage=en`)
  expect(state.originalsError.value).toBeNull()
  expect(state.originals.value).toEqual([ORIGINAL_B])
})

it(`clears selectedOriginal when reload receives 404`, async () => {
  let missing = false
  const translated: BlogPost = {
    ...post,
    language: `de`,
    translationOf: ORIGINAL_A.id,
  }
  const { state } = build((path) => {
    if (path.endsWith(`/posts/${ID}`)) {
      return Promise.resolve(
        missing
          ? ({ ok: false, status: 404, error: { message: `Not found.` } } as AdminApiResult<
            unknown
          >)
          : ok({ post: translated }),
      )
    }
    if (path.includes(`/originals?id=${ORIGINAL_A.id}`)) {
      return Promise.resolve(ok({ originals: [ORIGINAL_A] }))
    }
    return undefined
  })

  await state.openPost(ID)
  await Promise.resolve()
  await Promise.resolve()
  expect(state.selectedOriginal.value).toEqual(ORIGINAL_A)

  missing = true
  await state.reload()
  expect(state.editor.value.notFound).toBe(true)
  expect(state.selectedOriginal.value).toBeNull()
})
