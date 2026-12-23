/**
 * Wires every row of link chips on the page: scrolls the current chip into view and keeps a
 * focused chip clear of the row's fade. Rendered once per page that draws `LinkChips`, because the
 * page is never hydrated. Without JavaScript the chips are plain links.
 */
export { LinkChipsScroll as default } from "@spy4x/preact-ui/link-chips-scroll"
