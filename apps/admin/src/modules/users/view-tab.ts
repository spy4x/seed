import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { adminText } from "../../i18n.ts"

/** The new tab a read-only view opens in. */
export interface ViewTab {
  /** Sends the tab to `url` and lets go of it. Answers `false` when the tab was closed. */
  go(url: string): boolean
  close(): void
}

/** Opens an empty tab that says the view is on its way, or answers `null` when blocked. */
export function openViewTab(): ViewTab | null {
  const name = `view-as-${uuidV7()}`
  const tab = globalThis.open(``, name)
  if (!tab) return null
  const { documentElement: page, body } = tab.document
  page.lang = document.documentElement.lang
  page.dir = document.documentElement.dir
  body.textContent = tab.document.title = adminText().t(`AdminUser.viewAsOpening`)
  return {
    go(url) {
      if (tab.closed) return false
      // The API takes the link only from a page of the admin app, and the page's own policy sends
      // no referrer: only a link can ask for one. It never enters the document.
      const link = document.createElement(`a`)
      Object.assign(link, { href: url, target: name, referrerPolicy: `origin` })
      link.click()
      tab.opener = null
      return true
    },
    close: () => tab.close(),
  }
}
