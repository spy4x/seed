import { expect } from "@std/expect"
import { it } from "@std/testing/bdd"
import { type HTMLInputElement, Window } from "happy-dom"
import { render } from "preact"
import { act } from "preact/test-utils"
import { Router } from "wouter-preact"
import { memoryLocation } from "wouter-preact/memory-location"
import { createThemeStore } from "@spy4x/preact-signals/theme"
import { memoryStorage } from "@spy4x/platform/browser/storage"
import { type User, UserRole } from "@domain/identity"
import { createSingleKeysSetting } from "@platform/shortcuts.ts"
import { App } from "./app.tsx"
import { blogModule } from "./modules/blog/module.tsx"
import { type AdminApiResult, type AdminStore, createAdminStore } from "./state.ts"
import { createAdminToasts } from "./toasts.ts"

/** Mounts the real app with a signed-out store and an in-memory router. */
async function withApp(
  run: (
    window: Window,
    store: AdminStore,
    memory: ReturnType<typeof memoryLocation>,
    writes: string[],
  ) => Promise<void>,
) {
  const window = new Window({ url: `http://admin.localhost/` })
  const own = {
    document: globalThis.document,
    FormData: globalThis.FormData,
    HTMLElement: globalThis.HTMLElement,
    Element: globalThis.Element,
    HTMLAnchorElement: globalThis.HTMLAnchorElement,
    location: globalThis.location,
    getComputedStyle: globalThis.getComputedStyle,
  }
  Object.assign(globalThis, {
    document: window.document,
    FormData: window.FormData,
    HTMLElement: window.HTMLElement,
    Element: window.Element,
    HTMLAnchorElement: window.HTMLAnchorElement,
    location: window.location,
    getComputedStyle: window.getComputedStyle.bind(window),
  })
  const root = document.body
  try {
    const operator = {
      id: 7,
      firstName: `Olga`,
      lastName: `Operator`,
      role: UserRole.OPERATOR,
    } as User
    const viewer = { ...operator, id: 8, role: UserRole.VIEWER }
    const error = { status: 404, message: `Unavailable` }
    const unavailable = () => Promise.resolve({ ok: false, status: 404, error } as const)
    const writes: string[] = []
    const store = createAdminStore({
      me: () => Promise.resolve({ ok: true, status: 200, data: viewer }),
      signIn: ({ password }) => {
        if (password === `wrong`) return unavailable()
        if (password === `otp`) {
          return Promise.resolve({ ok: true, status: 202, data: { secondFactor: `Pending` } })
        }
        if (password === `demoted`) {
          return Promise.resolve({ ok: true, status: 200, data: { ...viewer, id: operator.id } })
        }
        const data = password === `other` ? { ...operator, id: 9 } : operator
        return Promise.resolve({ ok: true, status: 200, data })
      },
      oneTimeCode: () => Promise.resolve({ ok: true, status: 200, data: operator }),
      signOut: unavailable,
      fetch: <T,>(path: string, init?: RequestInit) => {
        if (init?.method === `POST` && path.startsWith(`/api/admin/blog/posts`)) {
          writes.push(String(init.body))
          return unavailable()
        }
        if (path.endsWith(`/preview`)) {
          return Promise.resolve({ ok: false, status: 401, error } as const)
        }
        if (path === `/api/admin/blog/posts/${postId}`) {
          const post = {
            id: postId,
            title: `Saved`,
            slug: `saved`,
            bodyMd: `Text`,
            description: `Post`,
            tldr: [],
            language: `en`,
            status: `draft`,
            version: 3,
            updatedAt: `2026-10-20T10:00:00Z`,
          }
          return Promise.resolve({ ok: true, status: 200, data: { post } } as AdminApiResult<T>)
        }
        return unavailable()
      },
    })
    store.session.value = { ...store.session.value, step: `credentials` }
    const memory = memoryLocation({ record: true })
    await act(() =>
      render(
        <Router hook={memory.hook}>
          <App
            store={store}
            theme={createThemeStore()}
            toasts={createAdminToasts()}
            modules={[blogModule]}
            singleKeys={createSingleKeysSetting(memoryStorage())}
          />
        </Router>,
        root,
      )
    )

    await run(window, store, memory, writes)
  } finally {
    await act(() => render(null, root))
    Object.assign(globalThis, own)
    await window.happyDOM.close()
  }
}

const postId = `0195f0b4-3c1e-7a00-8000-0000000000aa`
const credentials = { login: `ops@example.com`, password: `right` }
const titleField = (window: Window) =>
  window.document.querySelector<HTMLInputElement>(`[data-e2e=admin-blog-title-field]`)!

for (const id of [`new`, postId]) {
  it(`preview expiry restores the unsaved blog post ${id} after password retry and OTP`, async () => {
    await withApp(async (window, store, memory, writes) => {
      await act(() => store.signIn(credentials))
      await act(() => memory.navigate(`/blog/${id}`))
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0))
      })
      expect(titleField(window).value).toBe(id === `new` ? `` : `Saved`)
      titleField(window).value = `My edits`
      await act(() => {
        titleField(window).dispatchEvent(new window.Event(`input`, { bubbles: true }))
      })
      const save = () =>
        act(async () => {
          document.querySelector<HTMLElement>(`[data-e2e=admin-blog-save]`)!.click()
          await new Promise((resolve) => setTimeout(resolve, 0))
        })
      if (id === `new`) {
        const description = window.document.querySelector<HTMLInputElement>(
          `[data-e2e=admin-blog-description]`,
        )!
        description.value = `A description`
        await act(() => {
          description.dispatchEvent(new window.Event(`input`, { bubbles: true }))
        })
      }
      await save()
      expect(writes).toHaveLength(1)
      await act(async () => {
        document.querySelector<HTMLElement>(`#preview-tab`)!.click()
        await new Promise((resolve) => setTimeout(resolve, 0))
      })
      expect(store.session.value.step).toBe(`credentials`)
      expect(document.body.textContent).toContain(`Your session expired. Sign in again.`)
      await act(() => store.signIn({ ...credentials, password: `wrong` }))
      await act(() => store.signIn({ ...credentials, password: `otp` }))
      expect(store.session.value.step).toBe(`one-time-code`)
      expect(titleField(window)).toBeNull()
      await act(() => store.oneTimeCode(`123456`))
      expect(memory.history.at(-1)).toBe(`/blog/${id}`)
      expect(titleField(window).value).toBe(`My edits`)
      expect(writes).toHaveLength(1)
      await save()
      expect(writes).toEqual([writes[0], writes[0]])
    })
  })
}

it(`expiry with a clean editor leaves the next sign-in on the dashboard`, async () => {
  await withApp(async (_window, store, memory) => {
    await act(() => store.signIn(credentials))
    await act(() => memory.navigate(`/blog/new`))
    await act(() => store.signedOut())
    await act(() => store.signIn(credentials))
    expect(memory.history.at(-1)).toBe(`/`)
  })
})

for (const reason of [`logout`, `OTP logout`, `another operator`, `lost access`, `another route`]) {
  it(`${reason} discards an unsaved blog draft even on returning`, async () => {
    await withApp(async (window, store, memory) => {
      await act(() => store.signIn(credentials))
      await act(() => memory.navigate(`/blog/new`))
      titleField(window).value = `Private`
      await act(() => {
        titleField(window).dispatchEvent(new window.Event(`input`, { bubbles: true }))
      })
      if (reason === `logout`) {
        await act(async () => {
          const pending = store.signOut()
          store.signedOut()
          expect(store.session.value.step).toBe(`signed-in`)
          await pending
        })
      } else await act(() => store.signedOut())
      if (reason === `OTP logout`) {
        await act(() => store.signIn({ ...credentials, password: `otp` }))
        await act(() => store.signOut())
      }
      if (reason === `another operator` || reason === `lost access`) {
        const password = reason === `lost access` ? `demoted` : `other`
        await act(() => store.signIn({ ...credentials, password }))
        expect(memory.history.at(-1)).toBe(`/`)
        await act(() => memory.navigate(`/blog/new`))
        if (reason === `lost access`) expect(titleField(window)).toBeNull()
        else expect(titleField(window).value).toBe(``)
        await act(() => store.signedOut())
      }
      await act(async () => {
        await store.signIn(credentials)
        if (reason === `another route`) memory.navigate(`/blog/${postId}`)
      })
      if (reason === `another route`) {
        await act(async () => {
          await new Promise((resolve) => setTimeout(resolve, 0))
        })
        expect(titleField(window).value).toBe(`Saved`)
      } else expect(memory.history.at(-1)).toBe(`/`)
      await act(() => memory.navigate(`/blog/new`))
      expect(titleField(window).value).toBe(``)
    })
  })
}

it(`asks before the g p shortcut leaves an unsaved blog draft`, async () => {
  await withApp(async (window, store, memory) => {
    await act(() => store.signIn({ login: `ops@example.com`, password: `right` }))
    await act(() => memory.navigate(`/blog/new`))
    const title = window.document.querySelector<HTMLInputElement>(
      `[data-e2e=admin-blog-title-field]`,
    )!
    title.value = `Unsaved draft`
    await act(() => {
      title.dispatchEvent(new window.Event(`input`, { bubbles: true }))
    })
    await act(() => {
      title.blur()
      for (const key of [`g`, `p`]) {
        window.document.body.dispatchEvent(
          new window.KeyboardEvent(`keydown`, { key, bubbles: true, cancelable: true }),
        )
      }
    })
    expect(memory.history.at(-1)).toBe(`/blog/new`)
    expect(document.querySelector(`dialog`)?.textContent).toContain(`Leave without saving?`)
  })
})

it(`handles ? only while an operator is signed in`, async () => {
  await withApp(async (window, store) => {
    const pressHelp = async () => {
      const event = new window.KeyboardEvent(`keydown`, {
        key: `?`,
        bubbles: true,
        cancelable: true,
      })
      await act(() => {
        window.document.body.dispatchEvent(event)
      })
      return event.defaultPrevented
    }

    expect(await pressHelp()).toBe(false)
    await act(() => store.signIn({ login: `ops@example.com`, password: `right` }))
    expect(await pressHelp()).toBe(true)
    expect(document.querySelector(`dialog[open]`)).not.toBeNull()

    await act(() => store.signedOut())
    expect(await pressHelp()).toBe(false)
    await act(() => store.start())
    expect(store.session.value.user?.role).toBe(UserRole.VIEWER)
    expect(await pressHelp()).toBe(false)
  })
})
