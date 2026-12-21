import { createPictureStore, type PictureHandlerDependencies } from "../features/profile/picture.ts"
import { config } from "../services/config.ts"
import { db } from "../services/db.ts"
import { eventBus } from "../services/eventBus.ts"
import { files } from "../services/files.ts"

/**
 * What the profile picture handlers run on: the `users` row and the upload ledger, the file store
 * and the hourly budget attachments spend too. A change of picture and the person's audit
 * row are written in one transaction.
 */
export const pictureDependencies: PictureHandlerDependencies = {
  files,
  budget: config.attachmentUploadBudget,
  emit: (event) => eventBus.emit(event),
  pictures: createPictureStore(db),
}
