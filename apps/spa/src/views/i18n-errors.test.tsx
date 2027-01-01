/**
 * Regression tests for spy4x/seed#1630:
 * - A store error and an AuthView error shown in English read in German after a switch to German.
 * - Server text equal to a catalog key renders as the server text, never as the key's sentence.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { act } from "preact/test-utils"
import { Router } from "wouter-preact"
import { memoryLocation } from "wouter-preact/memory-location"
import { RealtimeRequestError } from "@spy4x/realtime"
import { ReadRefused } from "@spy4x/realtime/read-cache"
import { I18nContext } from "@spy4x/preact-ui/i18n"
import { GroupActivityPanel } from "@ui/groups/group-activity-panel.tsx"
import { NotesScreen } from "@ui/notes/notes-screen.tsx"
import { languages } from "../i18n.ts"
import { createActivityStore } from "../state/activity.ts"
import { createGroupsStore } from "../state/groups.ts"
import { createNotesStore } from "../state/notes.ts"
import { AuthView } from "./AuthView.tsx"
import { GroupsScreen } from "@ui/groups/groups-screen.tsx"

const window = new Window({ url: `http://app.localhost/` })
const own = {
  document: globalThis.document,
  window: globalThis.window,
  FormData: globalThis.FormData,
  getComputedStyle: globalThis.getComputedStyle,
  CSS: globalThis.CSS,
  HTMLElement: globalThis.HTMLElement,
  location: globalThis.location,
  fetch: globalThis.fetch,
}

beforeAll(() => {
  Object.assign(globalThis, {
    document: window.document,
    window,
    FormData: window.FormData,
    getComputedStyle: window.getComputedStyle.bind(window),
    CSS: window.CSS,
    HTMLElement: window.HTMLElement,
    location: window.location,
  })
})

afterAll(async () => {
  Object.assign(globalThis, own)
  await window.happyDOM.close()
})

let root: HTMLElement | null = null

afterEach(async () => {
  if (root) await act(() => render(null, root!))
  document.body.innerHTML = ``
  root = null
  globalThis.fetch = own.fetch
  await languages.use(`en`)
})

/** Renders `tree` under the live SPA translator so a language switch re-renders it in place. */
async function mount(tree: () => VNode, path = `/`): Promise<HTMLElement> {
  root = document.createElement(`div`)
  document.body.append(root)
  const { hook } = memoryLocation({ path })
  function Live() {
    return (
      <I18nContext.Provider value={languages.translator.value}>
        <Router hook={hook}>{tree()}</Router>
      </I18nContext.Provider>
    )
  }
  await act(() => render(<Live />, root!))
  return root
}

describe(`errors re-translate on language switch and keep literal server text (#1630)`, () => {
  it(`a store error shown in English reads in German after a switch to German`, async () => {
    const activity = createActivityStore({
      list: () => Promise.reject(new Error(`boom`)),
    })
    await activity.open(`g-1`)

    const container = await mount(() => (
      <GroupActivityPanel
        events={activity.events.value}
        loading={false}
        error={activity.error.value}
      />
    ))
    expect(container.textContent).toContain(`Could not load the activity`)

    await act(async () => {
      await languages.use(`de`)
    })
    expect(container.textContent).toContain(`Die Aktivität konnte nicht geladen werden`)
    expect(container.textContent).not.toContain(`Could not load the activity`)
  })

  it(`a groups store load error shown in English reads in German after a switch to German`, async () => {
    const groups = createGroupsStore({
      fetchPage: () => Promise.reject(new Error(`offline`)),
      fetchDeleted: () => Promise.resolve({ groups: [] }),
      create: () => Promise.reject(new Error(`unused`)),
      rename: () => Promise.reject(new Error(`unused`)),
      updateDetails: () => Promise.reject(new Error(`unused`)),
      remove: () => Promise.reject(new Error(`unused`)),
      restore: () => Promise.reject(new Error(`unused`)),
      moveAll: () => Promise.reject(new Error(`unused`)),
      advance: () => {},
      newId: () => `id-1`,
    })
    await groups.refresh().catch(() => {})

    const container = await mount(() => (
      <GroupsScreen
        groups={groups.groups.value}
        deleted={groups.deleted.value}
        selectedId={null}
        loading={false}
        error={groups.error.value}
        loadError={groups.loadError.value}
        onRetry={() => {}}
      />
    ))
    expect(container.textContent).toContain(
      `We could not load your groups. Check your connection and try again.`,
    )

    await act(async () => {
      await languages.use(`de`)
    })
    expect(container.textContent).toContain(
      `Wir konnten deine Gruppen nicht laden. Prüfe deine Verbindung und versuche es noch einmal.`,
    )
    expect(container.textContent).not.toContain(
      `We could not load your groups. Check your connection and try again.`,
    )
  })

  it(`an AuthView error shown in English reads in German after a switch to German`, async () => {
    globalThis.fetch = ((input: RequestInfo | URL) => {
      const url = new URL(input instanceof Request ? input.url : input, `http://app.localhost`)
      if (url.pathname === `/api/auth/providers`) {
        return Promise.resolve(Response.json({ providers: [] }))
      }
      if (url.pathname === `/api/auth/password/check`) {
        return Promise.resolve(
          Response.json(
            {
              error: { code: `unauthorized`, reason: `PASSWORD_INVALID`, message: `Bad password` },
            },
            { status: 401 },
          ),
        )
      }
      return Promise.resolve(Response.json({}))
    }) as typeof fetch

    const container = await mount(
      () => <AuthView screen="sign-in" />,
      `/sign-in?oauth=failed`,
    )
    expect(container.textContent).toContain(`That sign-in did not work. Try again.`)

    await act(async () => {
      await languages.use(`de`)
    })
    expect(container.textContent).toContain(
      `Diese Anmeldung hat nicht geklappt. Versuche es noch einmal.`,
    )
    expect(container.textContent).not.toContain(`That sign-in did not work. Try again.`)

    // Also switch back to English, submit a failed sign-in, and switch to German again.
    await act(async () => {
      await languages.use(`en`)
    })
    const login = container.querySelector<HTMLInputElement>(`input[name="login"]`)!
    const password = container.querySelector<HTMLInputElement>(`input[name="password"]`)!
    login.value = `a@example.com`
    password.value = `wrong-password`
    const form = container.querySelector(`form`)!
    await act(async () => {
      form.dispatchEvent(
        new window.Event(`submit`, { bubbles: true, cancelable: true }) as unknown as Event,
      )
      await new Promise((r) => setTimeout(r, 50))
    })
    expect(container.textContent).toContain(`Wrong password. Try again.`)

    await act(async () => {
      await languages.use(`de`)
    })
    expect(container.textContent).toContain(`Falsches Passwort. Versuche es noch einmal.`)
    expect(container.textContent).not.toContain(`Wrong password. Try again.`)
  })

  it(`server text equal to a catalog key renders as the server text`, async () => {
    const activity = createActivityStore({
      list: () => Promise.reject(new ReadRefused(`GroupActivity.loadFailed`, 400)),
    })
    await activity.open(`g-1`)

    const activityEl = await mount(() => (
      <GroupActivityPanel
        events={activity.events.value}
        loading={false}
        error={activity.error.value}
      />
    ))
    expect(activityEl.textContent).toContain(`GroupActivity.loadFailed`)
    expect(activityEl.textContent).not.toContain(`Could not load the activity`)

    await act(() => render(null, root!))
    document.body.innerHTML = ``
    root = null

    const notes = createNotesStore({
      fetchPage: () =>
        Promise.reject(new RealtimeRequestError(`bad_request`, `NoteMessages.titleRequired`)),
      get: () => Promise.reject(new Error(`unused`)),
      create: () => Promise.reject(new Error(`unused`)),
      update: () => Promise.reject(new Error(`unused`)),
      delete: () => Promise.reject(new Error(`unused`)),
      restore: () => Promise.reject(new Error(`unused`)),
      move: () => Promise.reject(new Error(`unused`)),
      newId: () => `n-1`,
    })
    await notes.open(`g-1`, null)

    const notesEl = await mount(() => (
      <NotesScreen
        group={{ id: `g-1`, name: `Team`, canWrite: true }}
        notes={notes.notes.value}
        loading={false}
        listError={notes.listError.value}
        onDelete={() => {}}
      />
    ))
    expect(notesEl.textContent).toContain(`NoteMessages.titleRequired`)
    expect(notesEl.textContent).not.toContain(`Enter a title.`)
  })
})
