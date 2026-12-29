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
import { type AdminStore, createAdminStore } from "./state.ts"
import { createAdminToasts } from "./toasts.ts"

/** Mounts the real app with a signed-out store and an in-memory router. */
async function withApp(
  run: (
    window: Window,
    store: AdminStore,
    memory: ReturnType<typeof memoryLocation>,
  ) => Promise<void>,
) {
  const window = new Window({ url: `http://admin.localhost/` })
  const own = {
    document: globalThis.document,
    HTMLElement: globalThis.HTMLElement,
    Element: globalThis.Element,
    HTMLAnchorElement: globalThis.HTMLAnchorElement,
    location: globalThis.location,
    getComputedStyle: globalThis.getComputedStyle,
  }
  Object.assign(globalThis, {
    document: window.document,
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
    const store = createAdminStore({
      me: () => Promise.resolve({ ok: true, status: 200, data: viewer }),
      signIn: () => Promise.resolve({ ok: true, status: 200, data: operator }),
      oneTimeCode: unavailable,
      signOut: unavailable,
      fetch: unavailable,
    })
    store.signedOut()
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

    await run(window, store, memory)
  } finally {
    await act(() => render(null, root))
    Object.assign(globalThis, own)
    await window.happyDOM.close()
  }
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
