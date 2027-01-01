import { expect } from "@std/expect"
import { it } from "@std/testing/bdd"
import { createToastStore } from "@spy4x/preact-signals/toast"
import type { BlogPost } from "@domain/blog"
import type { AdminApiResult, AdminFetch } from "../../state.ts"
import { createBlogState } from "./state.ts"

const ok = <T>(data: T, status = 200) => ({ ok: true, status, data }) as AdminApiResult<T>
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

it(`maps coverFile alongside coverUrl and coverAlt into originals when loading extras (#3515)`, async () => {
  const original = {
    id: `0195f0b4-3c1e-7a00-8000-000000000001`,
    title: `Original`,
    language: `en` as const,
    coverUrl: null,
    coverAlt: `A cover`,
    coverFile: `hero.webp`,
  }
  const { state, calls } = build((path) =>
    path.endsWith(`/newsletter`)
      ? Promise.resolve(ok({ enabled: false, lists: [], siteUrl: `https://www.example.com` }))
      : path.endsWith(`/topics`)
      ? Promise.resolve(ok({ topics: [] }))
      : path.startsWith(`/api/admin/blog/originals`)
      ? Promise.resolve(ok({ originals: [original] }))
      : undefined
  )
  await state.loadExtras()
  expect(calls).toContain(`GET /api/admin/blog/originals?excludeId=${ID}&excludeLanguage=en`)
  expect(calls.some((call) => call.includes(`/posts`))).toBe(false)
  expect(state.originals.value).toEqual([{
    id: original.id,
    title: `Original`,
    language: `en`,
    coverUrl: null,
    coverAlt: `A cover`,
    coverFile: `hero.webp`,
  }])
})

it(`saves and reloads an edited cover description on a post with a file cover (#3515)`, async () => {
  let stored: BlogPost = { ...post, coverFile: `hero.webp`, coverUrl: null, coverAlt: `Old alt` }
  const { state, calls } = build((path, init) => {
    if (init?.method === `POST` && path.endsWith(`/posts/${ID}`)) {
      const body = JSON.parse(String(init.body)) as { coverAlt: string }
      stored = { ...stored, coverAlt: body.coverAlt, version: stored.version + 1 }
      return Promise.resolve(ok({ post: stored }))
    }
    if (path.endsWith(`/posts/${ID}`)) return Promise.resolve(ok({ post: stored }))
    return undefined
  })
  await state.openPost(ID)
  state.edit({ ...state.editor.value.value, coverAlt: `New alt` })
  await state.save()
  expect(calls.find((call) => call.startsWith(`POST /api/admin/blog/posts/${ID}`))).toContain(
    `"coverAlt":"New alt"`,
  )
  expect(state.editor.value.value.coverAlt).toBe(`New alt`)
  await state.reload()
  expect(state.editor.value.value.coverAlt).toBe(`New alt`)
})
