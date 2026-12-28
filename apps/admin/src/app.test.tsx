import { expect } from "@std/expect"
import { it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render } from "preact"
import { act } from "preact/test-utils"
import { Router } from "wouter-preact"
import { memoryLocation } from "wouter-preact/memory-location"
import { createThemeStore } from "@spy4x/preact-signals/theme"
import { memoryStorage } from "@spy4x/platform/browser/storage"
import { type User, UserRole } from "@domain/identity"
import { createSingleKeysSetting } from "@platform/shortcuts.ts"
import { App } from "./app.tsx"
import { createAdminStore } from "./state.ts"
import { createAdminToasts } from "./toasts.ts"

it(`handles ? only while an operator is signed in`, async () => {
  const window = new Window({ url: `http://admin.localhost/` })
  const own = {
    document: globalThis.document,
    HTMLElement: globalThis.HTMLElement,
    getComputedStyle: globalThis.getComputedStyle,
  }
  Object.assign(globalThis, {
    document: window.document,
    HTMLElement: window.HTMLElement,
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
    const memory = memoryLocation()
    await act(() =>
      render(
        <Router hook={memory.hook}>
          <App
            store={store}
            theme={createThemeStore()}
            toasts={createAdminToasts()}
            modules={[]}
            singleKeys={createSingleKeysSetting(memoryStorage())}
          />
        </Router>,
        root,
      )
    )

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
  } finally {
    await act(() => render(null, root))
    Object.assign(globalThis, own)
    await window.happyDOM.close()
  }
})
