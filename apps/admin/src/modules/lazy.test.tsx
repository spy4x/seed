import { expect } from "@std/expect"
import { it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render } from "preact"
import { act } from "preact/test-utils"
import { signal } from "@preact/signals"
import { IconHome } from "@spy4x/preact-icons"
import { createToastStore } from "@spy4x/preact-signals/toast"
import { createLeaveGuard } from "@spy4x/preact-ui/unsaved-guard"
import { createFormatters } from "@spy4x/time/format"
import type { User } from "@domain/identity"
import type { AdminContext, AdminModule } from "./types.ts"
import { lazyModule } from "./lazy.tsx"

function createContext(): AdminContext {
  return {
    request: () =>
      Promise.resolve({ ok: false, status: 404, error: { status: 404, message: `no` } }),
    signedOut: () => {},
    toasts: createToastStore(),
    operator: { id: 1, firstName: `Ada`, lastName: `Admin`, role: 2 } as User,
    navigate: () => {},
    leaveGuard: createLeaveGuard(),
    personTabs: [],
    moduleIds: signal(null),
    format: () => createFormatters(),
  }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

async function withDom(run: () => Promise<void>) {
  const window = new Window({ url: `http://admin.localhost/` })
  const own = {
    document: globalThis.document,
    HTMLElement: globalThis.HTMLElement,
    Element: globalThis.Element,
    location: globalThis.location,
    getComputedStyle: globalThis.getComputedStyle,
  }
  Object.assign(globalThis, {
    document: window.document,
    HTMLElement: window.HTMLElement,
    Element: window.Element,
    location: window.location,
    getComputedStyle: window.getComputedStyle.bind(window),
  })
  try {
    await run()
  } finally {
    render(null, document.body)
    Object.assign(globalThis, own)
    window.close()
  }
}

function makeRealModule(): AdminModule {
  return {
    id: `sample`,
    nav: { name: `AdminNav.dashboard`, href: `/sample`, Icon: IconHome },
    routes: [
      {
        path: `/sample`,
        View: ({ params }) => <div data-e2e="sample-list">list:{params.tag ?? `all`}</div>,
      },
      {
        path: `/sample/:id`,
        View: ({ params }) => <div data-e2e="sample-detail">detail:{params.id}</div>,
      },
    ],
    personTabs: [
      {
        id: `sample-tab`,
        label: `AdminPersonTab.dataExports`,
        render: ({ userId }) => <div data-e2e="sample-tab">tab:{userId}</div>,
      },
    ],
  }
}

function makeLazy(load: () => Promise<AdminModule>) {
  return lazyModule({
    id: `sample`,
    nav: { name: `AdminNav.dashboard`, href: `/sample`, Icon: IconHome },
    routes: [{ path: `/sample` }, { path: `/sample/:id` }],
    personTabs: [{ id: `sample-tab`, label: `AdminPersonTab.dataExports` }],
    load,
  })
}

it(`shows a loading spinner while a route chunk loads, then renders the view`, async () => {
  await withDom(async () => {
    const d = deferred<AdminModule>()
    const mod = makeLazy(() => d.promise)
    const View = mod.routes[0]!.View
    const context = createContext()

    await act(() => {
      render(<View context={context} params={{ tag: `news` }} />, document.body)
    })
    expect(document.body.textContent).toContain(`Loading…`)
    expect(document.querySelector(`[data-e2e="sample-list"]`)).toBeNull()

    await act(async () => {
      d.resolve(makeRealModule())
      await d.promise
    })
    expect(document.querySelector(`[data-e2e="sample-list"]`)?.textContent).toBe(`list:news`)
  })
})

it(`renders another route of a cached module synchronously without a loading spinner`, async () => {
  await withDom(async () => {
    let calls = 0
    const mod = makeLazy(() => {
      calls++
      return Promise.resolve(makeRealModule())
    })
    const ListView = mod.routes[0]!.View
    const DetailView = mod.routes[1]!.View
    const context = createContext()

    await act(() => {
      render(<ListView context={context} params={{}} />, document.body)
    })
    await act(flush)
    expect(document.querySelector(`[data-e2e="sample-list"]`)).not.toBeNull()
    expect(calls).toBe(1)

    // Render the second route into a fresh container and inspect before any microtask runs.
    const next = document.createElement(`div`)
    render(<DetailView context={context} params={{ id: `42` }} />, next)
    expect(next.querySelector(`[data-e2e="sample-detail"]`)?.textContent).toBe(`detail:42`)
    expect(next.textContent).not.toContain(`Loading…`)
    expect(calls).toBe(1)
    render(null, next)
  })
})

it(`shows an error state and retries cleanly after a failed chunk load`, async () => {
  await withDom(async () => {
    let calls = 0
    const mod = makeLazy(() => {
      calls++
      if (calls === 1) return Promise.reject(new Error(`offline`))
      return Promise.resolve(makeRealModule())
    })
    const View = mod.routes[0]!.View
    const context = createContext()

    await act(() => {
      render(<View context={context} params={{}} />, document.body)
    })
    await act(flush)
    expect(document.querySelector(`[data-e2e="admin-page-load-error"]`)).not.toBeNull()
    const retry = document.querySelector<HTMLButtonElement>(`[data-e2e="admin-page-load-retry"]`)
    expect(retry).not.toBeNull()
    expect(calls).toBe(1)

    await act(() => {
      retry!.click()
    })
    await act(flush)
    expect(calls).toBe(2)
    expect(document.querySelector(`[data-e2e="admin-page-load-error"]`)).toBeNull()
    expect(document.querySelector(`[data-e2e="sample-list"]`)?.textContent).toBe(`list:all`)
  })
})

it(`deduplicates concurrent loads across routes and person tabs`, async () => {
  await withDom(async () => {
    const d = deferred<AdminModule>()
    let calls = 0
    const mod = makeLazy(() => {
      calls++
      return d.promise
    })
    const View = mod.routes[0]!.View
    const Tab = mod.personTabs![0]!
    const context = createContext()

    await act(() => {
      render(
        <div>
          <View context={context} params={{}} />
          {Tab.render({ context, userId: 7 })}
        </div>,
        document.body,
      )
    })
    expect(calls).toBe(1)

    await act(async () => {
      d.resolve(makeRealModule())
      await d.promise
    })
    expect(calls).toBe(1)
    expect(document.querySelector(`[data-e2e="sample-list"]`)).not.toBeNull()
    expect(document.querySelector(`[data-e2e="sample-tab"]`)?.textContent).toBe(`tab:7`)
  })
})

it(`ignores unmounted component updates while still caching the resolved module`, async () => {
  await withDom(async () => {
    const d = deferred<AdminModule>()
    let calls = 0
    const mod = makeLazy(() => {
      calls++
      return d.promise
    })
    const View = mod.routes[0]!.View
    const context = createContext()

    await act(() => {
      render(<View context={context} params={{}} />, document.body)
    })
    await act(() => {
      render(null, document.body)
    })

    await act(async () => {
      d.resolve(makeRealModule())
      await d.promise
    })

    const next = document.createElement(`div`)
    render(<View context={context} params={{}} />, next)
    expect(next.querySelector(`[data-e2e="sample-list"]`)?.textContent).toBe(`list:all`)
    expect(calls).toBe(1)
    render(null, next)
  })
})

it(`lazy-loads person tabs and retries after a failure`, async () => {
  await withDom(async () => {
    let calls = 0
    const mod = makeLazy(() => {
      calls++
      if (calls === 1) return Promise.reject(new Error(`boom`))
      return Promise.resolve(makeRealModule())
    })
    const Tab = mod.personTabs![0]!
    const context = createContext()

    await act(() => {
      render(<>{Tab.render({ context, userId: 9 })}</>, document.body)
    })
    await act(flush)
    expect(document.querySelector(`[data-e2e="admin-page-load-error"]`)).not.toBeNull()
    await act(() => {
      document.querySelector<HTMLButtonElement>(`[data-e2e="admin-page-load-retry"]`)!.click()
    })
    await act(flush)
    expect(document.querySelector(`[data-e2e="sample-tab"]`)?.textContent).toBe(`tab:9`)
  })
})

it(`shows the error state instead of throwing when the loaded module lacks a route or tab`, async () => {
  await withDom(async () => {
    const empty: AdminModule = {
      id: `sample`,
      nav: { name: `AdminNav.dashboard`, href: `/sample`, Icon: IconHome },
      routes: [],
      personTabs: [],
    }
    const mod = makeLazy(() => Promise.resolve(empty))
    const View = mod.routes[0]!.View
    const Tab = mod.personTabs![0]!
    const context = createContext()

    await act(() => {
      render(
        <div>
          <View context={context} params={{}} />
          {Tab.render({ context, userId: 3 })}
        </div>,
        document.body,
      )
    })
    await act(flush)
    expect(document.querySelectorAll(`[data-e2e="admin-page-load-error"]`).length).toBe(2)
  })
})
