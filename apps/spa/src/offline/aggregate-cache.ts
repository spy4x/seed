/**
 * What one offline-writable kind keeps on this device for one signed-in user: a view over the
 * changes copy (`device-copy.ts`), which the pull keeps in step. A kind with more to read, such as
 * a set of hidden tags, extends this interface and builds its own cache on top.
 */
export interface AggregateCache<Item extends { id: string; groupId: string }> {
  /** A group's rows on the device, in the order the kind's own read gives. */
  read(groupId: string): Promise<Item[]>
  /**
   * One row of a group, shaped exactly as `read` shapes it. A kind whose row depends on the whole
   * group leaves it out, and the row is found through `read`.
   */
  readOne?(groupId: string, id: string): Promise<Item | undefined>
  /** Keeps a row a write or a read answered with, in its own group and in no other. */
  put(item: Item): Promise<void>
  /** Removes only the queued group's copy. The row may have moved since the edit. */
  remove(id: string, groupId: string): Promise<void>
  /**
   * Drops every row. The queue is another database and stays. The copy is finished after this: a
   * write that arrives later saves nothing, so an answer still on its way at sign-out cannot put
   * the rows back. The next start opens a new one.
   */
  clear(): Promise<void>
}

/**
 * An `AggregateCache` in memory, with the behaviour the IndexedDB one has that the logic relies
 * on. The unit tests of the offline layer run on it, because Deno has no IndexedDB. `normalise`
 * shapes a row as it is read, as the IndexedDB read does for a row saved by an older version.
 */
export function createMemoryCache<Item extends { id: string; groupId: string }>(
  normalise: (item: Item) => Item = (item) => item,
): AggregateCache<Item> {
  let items: Item[] = []
  return {
    read: (groupId) =>
      Promise.resolve(
        items.filter((item) => item.groupId === groupId).map((item) => normalise({ ...item })),
      ),
    readOne(groupId, id) {
      const found = items.find((item) => item.groupId === groupId && item.id === id)
      return Promise.resolve(found && normalise({ ...found }))
    },
    put(item) {
      const at = items.findIndex((existing) => existing.id === item.id)
      if (at === -1) items = [{ ...item }, ...items]
      else items[at] = { ...item }
      return Promise.resolve()
    },
    remove(id, groupId) {
      items = items.filter((item) => item.id !== id || item.groupId !== groupId)
      return Promise.resolve()
    },
    clear() {
      items = []
      return Promise.resolve()
    },
  }
}
