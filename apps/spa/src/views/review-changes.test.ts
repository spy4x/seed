/**
 * "Review changes", from the sign-out dialog or from a line of the sync strip: the group's conflict
 * chooser is asked to take focus, the group is selected, and the page that shows its conflicts
 * opens.
 */
import { expect } from "@std/expect"
import { afterEach, describe, it } from "@std/testing/bdd"
import { configureModules } from "../modules.ts"
import { conflictsToReview } from "../offline/OfflineStatus.tsx"
import { selectionStore } from "../state/selection.ts"
import { reviewChanges } from "./review-changes.ts"

const select = selectionStore.select
let selected: string[] = []

/** Records the groups selected instead of asking the server. */
function recordSelections(): void {
  selected = []
  selectionStore.select = (groupId) => {
    selected.push(groupId)
    return Promise.resolve()
  }
}

afterEach(() => {
  selectionStore.select = select
  conflictsToReview.value = null
  configureModules({ notes: true })
})

describe("reviewChanges", () => {
  it("selects the group, asks its chooser to take focus and opens the notes list", () => {
    recordSelections()
    configureModules({ notes: true })
    const visited: string[] = []

    reviewChanges("g-2", (href) => visited.push(href))

    expect(conflictsToReview.value).toBe("g-2")
    expect(selected).toEqual(["g-2"])
    expect(visited).toEqual(["/notes"])
  })

  it("opens the tags list when the notes are off", () => {
    recordSelections()
    configureModules({ notes: false })
    const visited: string[] = []

    reviewChanges("g-2", (href) => visited.push(href))

    expect(conflictsToReview.value).toBe("g-2")
    expect(selected).toEqual(["g-2"])
    expect(visited).toEqual(["/tags"])
  })

  it("only opens the page when the dialog names no group", () => {
    recordSelections()
    const visited: string[] = []

    reviewChanges(null, (href) => visited.push(href))

    expect(conflictsToReview.value).toBeNull()
    expect(selected).toEqual([])
    expect(visited).toEqual(["/notes"])
  })
})
