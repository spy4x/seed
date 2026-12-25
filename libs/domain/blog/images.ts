// Images in a post (docs/blog.md, "Images in a post"): the operator uploads one from the editor, the
// worker makes its widths, and the body names it by an address on the website.

/** The images the editor uploads: what a phone or a screenshot tool makes, iPhone HEIC included. */
export const BLOG_IMAGE_TYPES = [`image/jpeg`, `image/png`, `image/webp`, `image/heic`] as const

/** The largest image taken: 20 MiB, the catalog's cap. Only its widths are kept. */
export const BLOG_IMAGE_MAX_BYTES = 20 * 1024 * 1024

/**
 * The file name a body uses: the widest WebP made so far. The address works from the moment the
 * first width exists and shows the widest once the worker has made them all.
 */
export const BLOG_IMAGE_WIDEST_FILE = `widest.webp`

/** A file of an image: one width by name (`960.avif`), or {@link BLOG_IMAGE_WIDEST_FILE}. */
export const BLOG_IMAGE_FILE_PATTERN = /^(?:[1-9][0-9]{0,4}\.(?:avif|webp)|widest\.webp)$/

/** The `audit_events.entity_type` of an uploaded image. */
export const BLOG_IMAGE_ENTITY = `blog_image`

/** The `audit_events.event_kind` of each operator action on an image. */
export const BLOG_IMAGE_AUDIT_KINDS = {
  uploaded: `blog.image_uploaded`,
} as const

/** Why an image upload or read was refused. */
export type BlogImageErrorCode =
  | `INVALID_REQUEST`
  | `ID_ALREADY_EXISTS`
  | `PHOTO_TYPE`
  | `PHOTO_TOO_LARGE`
  | `PHOTO_CONTENT`
  | `PHOTO_NOT_FOUND`

/** A refused image upload or read. */
export class BlogImageError extends Error {
  constructor(public readonly code: BlogImageErrorCode, message: string) {
    super(message)
    this.name = `BlogImageError`
  }
}

/** Where an image's original is kept until the worker has made its widths and deleted it. */
export function blogImageObjectKey(id: string): string {
  return `blog/${id}`
}

/** The address a body names an image by, on the website: `/blog/images/<id>/widest.webp`. */
export function blogImageAddress(id: string): string {
  return `/blog/images/${id}/${BLOG_IMAGE_WIDEST_FILE}`
}

/**
 * The type an image is uploaded as. A desktop browser that does not know HEIC gives a `.heic` or
 * `.heif` file no type; those go as HEIC, and the API still checks the bytes.
 */
export function blogImageContentType(file: { name: string; type: string }): string {
  if ((BLOG_IMAGE_TYPES as readonly string[]).includes(file.type)) return file.type
  return /\.hei[cf]$/i.test(file.name) ? `image/heic` : file.type
}

/**
 * `html` with every image address of the website (`src="/blog/images/<id>/<file>"`) pointed at
 * the admin's own copy (`/api/admin/blog/images/<id>`), so the Preview tab shows an image on the
 * admin's host, which the website's paths do not reach. The renderer's link around a picture, to
 * the picture's own file, goes for the same reason. Relies on the API's safe HTML: every attribute
 * is double-quoted, with `>` escaped.
 */
export function adminBlogImageAddresses(html: string): string {
  return html.replace(
    /<a href="\/blog\/images\/[0-9a-fA-F-]{36}\/[^"/]+"[^>]*>(<img [^>]*>)<\/a>/g,
    `$1`,
  ).replace(
    / src="\/blog\/images\/([0-9a-fA-F-]{36})\/[^"/]+"/g,
    (_, id: string) => ` src="/api/admin/blog/images/${id.toLowerCase()}"`,
  )
}
