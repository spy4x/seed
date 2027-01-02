import type { JSX } from "preact"
import { useEffect, useState } from "preact/hooks"
import { type Catalog, createTranslator } from "@spy4x/platform/universal/i18n"
import { createThemeStore, ThemeValue } from "@spy4x/preact-signals/theme"
import { I18nContext } from "@spy4x/preact-ui/i18n"
import {
  SiteSearch,
  type SiteSearchCommand,
  type SiteSearchEvent,
} from "@spy4x/preact-ui/site-search"

/** The prefixes of the components' catalog keys the search reads, sent to the browser. */
export const SITE_SEARCH_KEY_PREFIXES = [`CommandPalette.`, `SiteSearch.`, `Kbd.`] as const

/** A command that opens an address, such as "Sign in". */
export interface SiteSearchLink {
  id: string
  label: string
  href: string
}

/** Props of {@link SiteSearchIsland}: plain data, since the server renders it and sends them. */
export interface SiteSearchIslandProps {
  language: string
  /** The components' words the palette shows, in the page's language. */
  messages: Catalog
  /** The index of the page's language, such as `/de/search.json`. */
  src: string
  /** The search page in the same language, up to and including `?q=`. */
  searchPage: string
  /** The result groups, first to last. */
  groupOrder: readonly string[]
  /** The commands that open an address, in the order the palette lists them. */
  links: readonly SiteSearchLink[]
  /** The theme command's name and the words of its state badge. */
  theme: { label: string; light: string; dark: string }
}

/** The part of Umami's tracker, `window.umami`, the search uses. */
export interface UmamiTracker {
  track(name: string, data: Record<string, string | number>): void
}

/**
 * Counts a finished search in Umami (`docs/analytics.md`): `search` when it found something,
 * `search-no-results` when it did not, each with the trimmed query and the result count. Sends
 * nothing without the tracker, which `_app.tsx` loads only while analytics is on
 * (`MPA_UMAMI_ORIGIN`), or for a palette closed with nothing typed. A tracker that throws never
 * breaks the search.
 *
 * @param event What the palette reported, once per session.
 * @param umami The tracker, `window.umami`: absent while analytics is off or when it was blocked.
 */
export function reportSearch(
  event: Pick<SiteSearchEvent, `query` | `results`>,
  umami: UmamiTracker | undefined,
): void {
  const query = event.query.trim()
  if (!umami || query === ``) return
  try {
    umami.track(event.results > 0 ? `search` : `search-no-results`, {
      query,
      count: event.results,
    })
  } catch {
    // Analytics never breaks the search.
  }
}

/**
 * The reader's theme: the same storage key and values as the script in `<head>` (`/theme.js`), so
 * a choice made here paints the next page before its first frame.
 */
const theme = createThemeStore()

/** From `lg` to `xl`, where the full nav leaves no room for the search field. */
const ICON_MEDIA = `(width >= 64rem) and (width < 80rem)`

/**
 * The header's search: a magnifier on a phone and from `lg` to `xl`, a field with its Ctrl/⌘+K
 * hint at other widths, and the palette it opens on a click, Ctrl/⌘+K or `/`, over the site's
 * index and its commands. Without JavaScript the trigger links to the localized search page.
 */
export default function SiteSearchIsland(props: SiteSearchIslandProps): JSX.Element {
  useEffect(() => theme.attach(), [])
  const [icon, setIcon] = useState(false)
  useEffect(() => {
    const media = matchMedia(ICON_MEDIA)
    const follow = () => setIcon(media.matches)
    follow()
    media.addEventListener(`change`, follow)
    return () => media.removeEventListener(`change`, follow)
  }, [])
  const dark = theme.actual.value === ThemeValue.DARK
  const links: SiteSearchCommand[] = props.links.map(({ id, label, href }) => ({
    id,
    label,
    run: () => location.assign(href),
  }))
  // When nothing matches, the palette offers the docs, then the demo, as `/search` does.
  const fallback = [`docs`, `try`].flatMap((id) => links.filter((link) => link.id === id))
  const commands: SiteSearchCommand[] = [
    ...links,
    {
      id: `theme`,
      label: props.theme.label,
      state: dark ? props.theme.dark : props.theme.light,
      keepOpen: true,
      run: () => theme.toggle(),
    },
  ]
  return (
    <I18nContext.Provider
      value={createTranslator({ language: props.language, catalogs: [{ source: props.messages }] })}
    >
      <SiteSearch
        src={props.src}
        searchPage={props.searchPage}
        fetch={(src) => fetch(src)}
        commands={commands}
        fallback={fallback}
        groupOrder={props.groupOrder}
        onSearched={(event) => reportSearch(event, (globalThis as { umami?: UmamiTracker }).umami)}
        dataE2E="site-search"
        // The library's magnifier has a tooltip. Until hydration the classes below draw the same
        // magnifier, without the tooltip.
        trigger={icon ? `icon` : `field`}
        // A magnifier on a phone and from `lg` to `xl`, where the full nav leaves no room for a
        // field; else the field with its hint. In the magnifier the hint goes and the field's word
        // is only read, as it is the button's name.
        class="max-sm:w-11 max-sm:justify-center max-sm:border-transparent max-sm:bg-transparent max-sm:px-0 max-sm:[&>span]:sr-only max-sm:[&>span+span]:hidden sm:w-56 lg:max-xl:w-9 lg:max-xl:justify-center lg:max-xl:border-transparent lg:max-xl:bg-transparent lg:max-xl:px-0 lg:max-xl:[&>svg]:size-5 lg:max-xl:[&>span]:sr-only lg:max-xl:[&>span+span]:hidden"
      />
    </I18nContext.Provider>
  )
}
