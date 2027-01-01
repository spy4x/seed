import { describe, it } from "@std/testing/bdd"
import { expect } from "@std/expect"
import { decodeBase64 } from "@std/encoding/base64"
import { matchesContentType, SNIFF_BYTES } from "@spy4x/server/storage"
import { SAMPLE_CATALOG_ITEMS } from "@server/catalog/sample-catalog.ts"
import { CATALOG_PHOTOS } from "./catalog-photo-data.ts"

describe(`the sample catalog's pictures`, () => {
  it(`has a 900 x 1200 WebP of at most 20 KB with alt text for every sample item`, () => {
    for (const { fields } of SAMPLE_CATALOG_ITEMS) {
      const { slug } = fields
      const photo = CATALOG_PHOTOS[slug]
      expect({ slug, drawn: photo !== undefined }).toEqual({ slug, drawn: true })
      const bytes = decodeBase64(photo.webp)
      expect(matchesContentType(bytes.subarray(0, SNIFF_BYTES), `image/webp`)).toBe(true)
      expect(bytes.length).toBeLessThanOrEqual(20 * 1024)
      // A lossy WebP's first chunk is `VP8 `, with 14-bit width and height at bytes 26 and 28.
      const view = new DataView(bytes.buffer, bytes.byteOffset)
      expect(new TextDecoder().decode(bytes.subarray(12, 16))).toBe(`VP8 `)
      expect([view.getUint16(26, true) & 0x3fff, view.getUint16(28, true) & 0x3fff])
        .toEqual([900, 1200])
      expect(photo.alt).not.toBe(``)
    }
  })
})
