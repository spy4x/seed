import type { SubscriberStore } from "@spy4x/server/subscribers"

/** `store`, telling `added` each address its `add` puts on the list. */
export function recordingAdds(
  store: SubscriberStore,
  added: (email: string) => void,
): SubscriberStore {
  return {
    ...store,
    add: async (input) => {
      const result = await store.add(input)
      if (result === `added`) added(input.email)
      return result
    },
  }
}
