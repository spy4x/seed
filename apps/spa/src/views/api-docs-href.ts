import { API_DOCS_PATH, apiDocsOn } from "@ui/shell/progressive.tsx"

/**
 * The API reference on the website at `site`, or `null` when the product has no website or the
 * reference is off with the notes (`apiDocsOn`), since the website answers 404 there.
 */
export function apiDocsHref(site: string | null, notes: boolean): string | null {
  return site === null || !apiDocsOn(notes) ? null : `${site}${API_DOCS_PATH}`
}
