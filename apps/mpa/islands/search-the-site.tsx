import type { JSX } from "preact"
import { useEffect, useState } from "preact/hooks"
import { IconSearch } from "@spy4x/preact-icons"
import { Button } from "@spy4x/preact-ui/button"
import { openSiteSearch } from "@spy4x/preact-ui/site-search"

/** Props of {@link SearchTheSite}: plain data, since the server renders it and sends them. */
export interface SearchTheSiteProps {
  /** What the palette's field holds when it opens: the words of the missing address. */
  query: string
  /** The `/search?q=` page with the same query, in the page's language. */
  href: string
  /** The button's words, in the page's language. */
  label: string
}

/**
 * The 404 page's "Search the site": opens the header's search palette with `query` in its field.
 * Without JavaScript, and with a modifier or a middle click, it is a link to the `/search` page
 * with the same query; when no palette took the opening, a plain click goes there too.
 *
 * The button carries `data-ready` once the island has hydrated, so a browser test knows a click
 * is the island's and not the link's.
 */
export default function SearchTheSite({ query, href, label }: SearchTheSiteProps): JSX.Element {
  const [ready, setReady] = useState(false)
  useEffect(() => setReady(true), [])
  return (
    <Button
      href={href}
      variant="outline"
      data-e2e="not-found-search"
      data-ready={ready || undefined}
      navigate={(to) => {
        if (!openSiteSearch(query)) location.assign(to)
      }}
    >
      <IconSearch class="size-4" />
      {label}
    </Button>
  )
}
