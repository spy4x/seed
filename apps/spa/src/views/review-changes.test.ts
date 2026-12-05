/**
 * "Review changes", from the sign-out dialog or from a line of the sync strip: the group's conflict
 * chooser is asked to take focus, the group is selected, and the page that shows its conflicts
 * opens. Only the composition root may import the offline folder, so the test passes its own ports.
 */
import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { reviewChanges, type ReviewPorts } from "./review-changes.ts"

/** Ports that record what "Review changes" did, with the notes on or off. */
function recording(notes: boolean) {
  const done = { reviewed: [] as string[], selected: [] as string[], visited: [] as string[] }
  const ports: ReviewPorts = {
    review: (groupId) => done.reviewed.push(groupId),
    select: (groupId) => {
      done.selected.push(groupId)
      return Promise.resolve()
    },
    notesOn: () => notes,
  }
  return { done, ports, navigate: (href: string) => done.visited.push(href) }
}

describe("reviewChanges", () => {
  it("selects the group, asks its chooser to take focus and opens the notes list", () => {
    const { done, ports, navigate } = recording(true)

    reviewChanges("g-2", navigate, ports)

    expect(done).toEqual({ reviewed: ["g-2"], selected: ["g-2"], visited: ["/notes"] })
  })

  it("opens the tags list when the notes are off", () => {
    const { done, ports, navigate } = recording(false)

    reviewChanges("g-2", navigate, ports)

    expect(done).toEqual({ reviewed: ["g-2"], selected: ["g-2"], visited: ["/tags"] })
  })

  it("only opens the page when the dialog names no group", () => {
    const { done, ports, navigate } = recording(true)

    reviewChanges(null, navigate, ports)

    expect(done).toEqual({ reviewed: [], selected: [], visited: ["/notes"] })
  })
})
