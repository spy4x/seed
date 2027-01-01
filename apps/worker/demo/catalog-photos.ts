import type postgres from "postgres"
import { decodeBase64 } from "@std/encoding/base64"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { CatalogError, catalogPhotoObjectKey } from "@domain/catalog"
import { PostgresCatalog } from "@server/catalog/postgres-catalog.ts"
import { SAMPLE_CATALOG_ITEMS, SEED } from "@server/catalog/sample-catalog.ts"
import { deleteOrQueue, type ServerFiles } from "@server/files/files.ts"
import { queueFileDeletion } from "@server/files/upload-ledger.ts"
import { CATALOG_PHOTOS } from "./catalog-photo-data.ts"

/**
 * Gives each sample catalog item that has no photo its picture, in its first colour, and queues
 * the picture's processing. An item that is gone, or has a photo already, is left alone. Without a
 * file store nothing is written. A picture the database refuses is forgotten before the error is
 * thrown; an ambiguous database error leaves the stored picture alone.
 */
export async function seedCatalogPhotos(
  sql: postgres.Sql,
  files: Pick<ServerFiles, `put` | `delete`> | null,
): Promise<void> {
  if (!files) return
  const catalog = new PostgresCatalog(sql)
  for (const { id, fields } of SAMPLE_CATALOG_ITEMS) {
    const item = await catalog.getItem(id)
    if (!item || item.photos.length > 0) continue
    const { alt, webp } = CATALOG_PHOTOS[fields.slug]
    // Both ids are new every time: the wipe has queued the last photos' keys for deletion, so a
    // fixed key would let the nightly clean-up delete the new file.
    const photoId = uuidV7()
    const key = catalogPhotoObjectKey(photoId, uuidV7())
    const forget = () => deleteOrQueue(files, key, (objectKey) => queueFileDeletion(sql, objectKey))
    await files.put(key, decodeBase64(webp))
    try {
      // The item went away while its picture was being stored, or another upload won the id.
      const kept = await catalog.addPhoto(id, photoId, key, SEED)
      if (!kept?.added) {
        await forget()
        continue
      }
    } catch (error) {
      if (error instanceof CatalogError) await forget()
      throw error
    }
    const colourId = item.colours[0]?.id ?? null
    await catalog.updatePhoto(id, photoId, { alt: { en: alt }, colourId }, SEED)
  }
}
