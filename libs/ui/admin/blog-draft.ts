import { asciiSlug, countWords } from "@spy4x/platform/universal/text"
import { textDirection, type Translator } from "@spy4x/platform/universal/i18n"
import {
  BLOG_DESCRIPTION_MAX_LENGTH,
  BLOG_SLUG_MAX_LENGTH,
  BLOG_SLUG_PATTERN,
  type BlogField,
  type BlogPost,
  isHttpsUrl,
} from "@domain/blog"
import { DEFAULT_LANGUAGE, type Language } from "@domain/identity"

/** What the editor's fields hold: every text as typed, untrimmed; the key points in order. */
export interface BlogDraft {
  title: string
  slug: string
  description: string
  seoTitle: string
  tldr: string[]
  /** The sentences that open the post's newsletter issue and cross-posts. */
  intro: string
  topic: string
  coverUrl: string
  coverAlt: string
  bodyMd: string
  language: Language
  /** The id of the post this one translates, or `` for a post of its own. */
  translationOf: string
  /** The page the author's name links to on the post, or `` for none. */
  authorUrl: string
  /** The slug of the website's feature page the post links, or `` for none. */
  relatedFeature: string
}

/** The editor's messages: one per field, `at` for the publish time, `form` for the rest. */
export type BlogFormErrors = Partial<Record<BlogField | `at` | `form`, string>>

/**
 * The fields in the order the page shows them, the settings in their four groups, so focus
 * goes to the first one in error.
 */
export const BLOG_FIELD_ORDER: readonly BlogField[] = [
  `title`,
  `bodyMd`,
  `slug`,
  `language`,
  `translationOf`,
  `topic`,
  `description`,
  `seoTitle`,
  `tldr`,
  `intro`,
  `coverUrl`,
  `coverAlt`,
  `relatedFeature`,
  `authorUrl`,
]

/** The fields that sit in the settings column, which a phone folds away. */
export const BLOG_SETTINGS_FIELDS: ReadonlySet<BlogField> = new Set([
  `slug`,
  `description`,
  `seoTitle`,
  `tldr`,
  `intro`,
  `topic`,
  `language`,
  `translationOf`,
  `relatedFeature`,
  `authorUrl`,
  `coverUrl`,
  `coverAlt`,
])

/** How many description characters search results show; the counter counts towards it. */
export const BLOG_DESCRIPTION_SHOWN = 155
/** How many title characters search results show; the SEO title's counter counts towards it. */
export const BLOG_SEO_TITLE_SHOWN = 60

/** An empty post, as the create page starts. */
export function emptyBlogDraft(): BlogDraft {
  return {
    title: ``,
    slug: ``,
    description: ``,
    seoTitle: ``,
    tldr: [],
    intro: ``,
    topic: ``,
    coverUrl: ``,
    coverAlt: ``,
    bodyMd: ``,
    language: DEFAULT_LANGUAGE,
    translationOf: ``,
    authorUrl: ``,
    relatedFeature: ``,
  }
}

/** The fields a post and its earlier versions share: what the editor edits. */
export type BlogDraftSource = Pick<
  BlogPost,
  | `title`
  | `slug`
  | `description`
  | `seoTitle`
  | `tldr`
  | `topic`
  | `coverUrl`
  | `coverAlt`
  | `intro`
  | `relatedFeature`
  | `bodyMd`
  | `language`
  | `translationOf`
  | `authorUrl`
>

/** A saved post's fields, or an earlier version's, as the editor shows them. */
export function blogDraftOf(post: BlogDraftSource): BlogDraft {
  return {
    title: post.title,
    slug: post.slug,
    description: post.description,
    seoTitle: post.seoTitle ?? ``,
    tldr: [...post.tldr],
    intro: post.intro ?? ``,
    topic: post.topic ?? ``,
    coverUrl: post.coverUrl ?? ``,
    coverAlt: post.coverAlt ?? ``,
    bodyMd: post.bodyMd,
    language: post.language,
    translationOf: post.translationOf ?? ``,
    authorUrl: post.authorUrl ?? ``,
    relatedFeature: post.relatedFeature ?? ``,
  }
}

/** Whether two drafts hold the same text in every field. */
export function sameBlogDraft(a: BlogDraft, b: BlogDraft): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

/**
 * The slug a title suggests, in the letters a post's address allows (`a-z`, digits and single
 * hyphens): Cyrillic is spelled in Latin (`"Привет, мир"` gives `"privet-mir"`). A title in a
 * script with no Latin spelling, such as Arabic or Chinese, suggests `""`, and the operator types
 * one.
 */
export function blogSlugFromTitle(title: string): string {
  return asciiSlug(title, BLOG_SLUG_MAX_LENGTH)
}

/**
 * The draft after an edit, with the slug following the title: while the post has never been
 * published and its slug is still the one its old title suggested, a new title moves the slug
 * too. A slug the operator typed themselves stays.
 */
export function followTitle(previous: BlogDraft, next: BlogDraft, locked: boolean): BlogDraft {
  if (locked || next.title === previous.title || next.slug !== previous.slug) return next
  if (previous.slug !== blogSlugFromTitle(previous.title)) return next
  return { ...next, slug: blogSlugFromTitle(next.title) }
}

/**
 * The Markdown's length, counted as `readingMinutes` counts it: each Han, Hiragana or
 * Katakana character is one, and so is each other word. The unit is `characters`
 * when those characters outnumber the words, else `words`.
 */
export function blogWordCount(markdown: string): { count: number; unit: `words` | `characters` } {
  const { words, cjkCharacters } = countWords(markdown)
  return { count: words + cjkCharacters, unit: cjkCharacters > words ? `characters` : `words` }
}

/** The catalog keys of the editor's own messages start with this; any other message is the API's. */
const OWN_MESSAGE = `AdminBlogEditor.`

/** Why {@link isHttpsUrl} refused a link: a user name or password in an https link, else not https. */
function linkError(link: string): string {
  if (!URL.canParse(link)) return `AdminBlogEditor.httpsCover`
  const { protocol, username, password } = new URL(link)
  return protocol === `https:` && (username !== `` || password !== ``)
    ? `AdminBlogEditor.linkCredentials`
    : `AdminBlogEditor.httpsCover`
}

/**
 * The messages the editor shows before it sends anything, as catalog keys: the state that holds
 * them has no translator, and the screen translates them ({@link blogErrorText}). The API checks
 * every field again. `publishing` adds what only a live post needs: a body.
 */
export function blogDraftErrors(draft: BlogDraft, publishing = false): BlogFormErrors {
  const errors: BlogFormErrors = {}
  const slug = draft.slug.trim()
  if (draft.title.trim() === ``) errors.title = `AdminBlogEditor.addTitle`
  if (slug === ``) errors.slug = `AdminBlogEditor.addSlug`
  else if (!BLOG_SLUG_PATTERN.test(slug)) errors.slug = `AdminBlogEditor.slugRule`
  if (draft.description.trim() === ``) errors.description = `AdminBlogEditor.addDescription`
  else if (Array.from(draft.description.trim()).length > BLOG_DESCRIPTION_MAX_LENGTH) {
    errors.description = `AdminBlogEditor.descriptionTooLong`
  }
  const cover = draft.coverUrl.trim()
  if (cover !== `` && !isHttpsUrl(cover)) errors.coverUrl = linkError(cover)
  if (cover !== `` && draft.coverAlt.trim() === ``) {
    errors.coverAlt = `AdminBlogEditor.describeCover`
  }
  const author = draft.authorUrl.trim()
  if (author !== `` && !isHttpsUrl(author)) errors.authorUrl = linkError(author)
  if (publishing && draft.bodyMd.trim() === ``) errors.bodyMd = `AdminBlogEditor.emptyPost`
  return errors
}

/**
 * A field's message in the operator's language: the editor's own messages are catalog keys, and
 * the API's arrive already in words, so they pass through as they are.
 */
export function blogErrorText(
  t: Translator<string>,
  message: string | undefined,
): string | undefined {
  if (message === undefined || !message.startsWith(OWN_MESSAGE)) return message
  return t.t(message, { count: BLOG_DESCRIPTION_MAX_LENGTH })
}

/** The first field in error, in the page's order, or `null`. */
export function firstBlogError(errors: BlogFormErrors): BlogField | null {
  return BLOG_FIELD_ORDER.find((field) => errors[field] !== undefined) ?? null
}

/** The `id` of each field's control, so a message and focus can find it. */
export function blogFieldId(field: BlogField): string {
  return `blog-${field}`
}

/**
 * `lang` and `dir` for an element holding the post's own text, so an English post reads left to
 * right in an Arabic admin and the other way round. Labels keep the admin's direction.
 */
export function postText(language: Language): { lang: Language; dir: `ltr` | `rtl` } {
  return { lang: language, dir: textDirection(language) }
}

/** A post another one may translate, as the "Translation of" field names it. */
export interface BlogOriginal {
  id: string
  title: string
  language: Language
  /** The original's cover, copied once when chosen as a translation's original. */
  coverUrl: string | null
  coverAlt: string | null
  coverFile: string | null
}

/**
 * What choosing `translationOf` changes: copies the original's cover URL and description once
 * when the original has a cover URL; later changes to the original do not update the copy.
 */
export function translationPatch(
  translationOf: string,
  originals: readonly BlogOriginal[],
): Partial<BlogDraft> {
  const original = originals.find((entry) => entry.id === translationOf)
  if (!original) return { translationOf }
  return {
    translationOf,
    coverUrl: original.coverUrl ?? ``,
    coverAlt: original.coverUrl !== null ? (original.coverAlt ?? ``) : ``,
  }
}
