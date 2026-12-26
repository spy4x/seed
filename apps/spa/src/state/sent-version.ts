/**
 * The version a save or a delete sends. The queue may have sent the person's own write since the
 * screen read the row, so the row the device holds now is asked: when it still says what the edit
 * started from (`unchanged`), only the version moved and the row's is sent. Otherwise `held` is, at
 * least 1 (a created row starts there, and the screen holds 0 for a queued one), so the server
 * answers with the conflict or "not found".
 */
export async function sentVersion<T extends { version: number }>(
  held: number,
  read: Promise<T | undefined> | undefined,
  unchanged: (row: T) => boolean,
): Promise<number> {
  const row = await read?.catch(() => undefined)
  return row && unchanged(row) ? row.version : Math.max(held, 1)
}
