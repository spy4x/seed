import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { signal } from "@preact/signals"
import { userChangeGroupId } from "@domain/identity"
import { createChangeCheck, createPull } from "./pull.ts"

const USER = 7

/**
 * A pull over fakes. `groupsAfterRead` is the list the server answers when the groups are read;
 * `calls` records every read in order, so a read of a group that is gone shows up.
 */
function harness(
  options: {
    open: string | null
    groupsAfterRead: string[]
    settings?: string | null
    importing?: string | null
    tags?: string | null
    /** The selected group the server answers; left out, "home". */
    selected?: string
    /** The copy pull of a group that is not open; omitted, the pull has no `copies`. */
    copy?: (groupId: string) => Promise<void>
  },
) {
  const calls: string[] = []
  const inbox: string[] = []
  const onboarding: string[] = []
  const weeklyDigest: string[] = []
  const groups = signal<readonly { id: string; changeSequence?: string }[]>([{ id: "home" }, {
    id: "team",
  }])
  const advanced: [string, number][] = []
  const open = signal(options.open)
  const selected = signal<string | null>("home")
  const pull = createPull({
    advance: (id, sequence) => advanced.push([id, sequence]),
    userId: USER,
    flushOutbox: () => Promise.resolve(void calls.push("flush")),
    profile: { refresh: () => Promise.resolve(void calls.push("profile")) },
    selection: {
      groupId: selected,
      refresh: () => {
        calls.push("selection")
        selected.value = options.selected ?? "home"
        return Promise.resolve()
      },
    },
    groups: {
      groups,
      refresh: () => {
        calls.push("groups")
        groups.value = options.groupsAfterRead.map((id) => ({ id, changeSequence: "7" }))
        return Promise.resolve()
      },
    },
    notes: {
      groupId: open,
      refresh: () => Promise.resolve(void calls.push("notes")),
    },
    members: {
      groupId: signal(options.settings ?? null),
      refresh: () => Promise.resolve(void calls.push("members")),
    },
    imports: {
      groupId: signal(options.importing ?? null),
      refresh: () => Promise.resolve(void calls.push("imports")),
    },
    notifications: { refresh: () => Promise.resolve(void inbox.push("notifications")) },
    onboarding: { hint: () => Promise.resolve(void onboarding.push("onboarding")) },
    weeklyDigest: { hint: () => Promise.resolve(void weeklyDigest.push("weeklyDigest")) },
    ...(options.tags === undefined ? {} : {
      tags: {
        groupId: signal(options.tags),
        refresh: () => Promise.resolve(void calls.push("tags")),
      },
    }),
    ...(options.copy ? { copies: { pull: options.copy } } : {}),
  })
  return { pull, calls, inbox, onboarding, weeklyDigest, advanced, open }
}

/** Lets every queued microtask and the copy queue's chain run, with no fixed sleep. */
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

/** A copy pull that records its groups and the most that ran at once; `fail` groups reject. */
function copyRecorder(fail: string[] = []) {
  const pulled: string[] = []
  let running = 0
  let most = 0
  const gates: (() => void)[] = []
  const copy = async (groupId: string) => {
    pulled.push(groupId)
    running++
    most = Math.max(most, running)
    await new Promise<void>((resolve) => gates.push(resolve))
    running--
    if (fail.includes(groupId)) throw new Error(`down`)
  }
  /** Finishes the pull that runs now and lets the next one start. */
  const finish = async () => {
    await settle()
    gates.shift()?.()
    await settle()
  }
  return { copy, pulled, finish, most: () => most }
}

describe("the device copies of the groups that are not open", () => {
  it("on recovery reads only listed views and copies, advancing each after its read", async () => {
    const { copy, pulled, finish } = copyRecorder()
    const { pull, calls, advanced } = harness({
      open: "home",
      tags: "home",
      settings: "team",
      importing: "home",
      groupsAfterRead: ["home", "work"],
      copy,
    })

    await pull({ groupId: "groups:recovery" })
    expect(calls).toEqual(["flush", "selection", "groups", "notes", "tags", "imports"])
    expect(advanced).toEqual([["home", 7]])
    await finish()
    expect(pulled).toEqual(["work"])
    expect(advanced).toEqual([["home", 7], ["work", 7]])
  })

  it("pulls the copy of a hinted group that is not open, once, and leaves the open notes alone", async () => {
    const { copy, pulled, finish } = copyRecorder()
    const { pull, calls } = harness({ open: "home", groupsAfterRead: ["home", "team"], copy })

    await pull({ groupId: "team" })
    await finish()

    expect(pulled).toEqual(["team"])
    expect(calls).not.toContain("notes")
  })

  it("refreshes the notes of the open group's hint and pulls no copy for it", async () => {
    const { copy, pulled } = copyRecorder()
    const { pull, calls } = harness({ open: "team", groupsAfterRead: ["home", "team"], copy })

    await pull({ groupId: "team" })
    await settle()

    expect(calls).toContain("notes")
    expect(pulled).toEqual([])
  })

  it("never pulls the copy of the group the tags hold", async () => {
    const { copy, pulled, finish } = copyRecorder()
    const { pull } = harness({ open: null, tags: "team", groupsAfterRead: ["home", "team"], copy })

    await pull()
    await finish()

    expect(pulled).toEqual(["home"])
  })

  it("pulls the copies of every other group one at a time, without waiting for them", async () => {
    const { copy, pulled, finish, most } = copyRecorder()
    const { pull } = harness({ open: "home", groupsAfterRead: ["home", "team", "work"], copy })

    await pull()
    await settle()
    expect(pulled).toEqual(["team"])
    await finish()
    expect(pulled).toEqual(["team", "work"])
    await finish()

    expect(most()).toBe(1)
  })

  it("pulls no copy for a hint of a group gone from the list", async () => {
    const { copy, pulled } = copyRecorder()
    const { pull } = harness({ open: "home", groupsAfterRead: ["home"], copy })

    await pull({ groupId: "team" })
    await settle()

    expect(pulled).toEqual([])
  })

  it("pulls no copy for this person's own hint", async () => {
    const { copy, pulled } = copyRecorder()
    const { pull } = harness({ open: "home", groupsAfterRead: ["home", "team"], copy })

    await pull({ groupId: userChangeGroupId(USER) })
    await settle()

    expect(pulled).toEqual([])
  })

  it("resolves and goes on to the next group when a copy pull fails", async () => {
    const warn = console.warn
    const warned: unknown[][] = []
    console.warn = (...args: unknown[]) => void warned.push(args)
    try {
      const { copy, pulled, finish } = copyRecorder(["team"])
      const { pull, advanced } = harness({
        open: "home",
        groupsAfterRead: ["home", "team", "work"],
        copy,
      })

      await pull()
      expect(advanced).toEqual([["home", 7]])
      await finish()
      await finish()

      expect(advanced.filter(([, sequence]) => sequence > 0)).toEqual([["home", 7], ["work", 7]])
      expect(pulled).toEqual(["team", "work"])
      expect(String(warned[0]?.[0])).toContain("team")
    } finally {
      console.warn = warn
    }
  })

  it("does not mark newly opened notes as read when a background copy finishes", async () => {
    const { copy, finish } = copyRecorder()
    const { pull, open, advanced } = harness({ open: null, groupsAfterRead: ["team"], copy })
    await pull({ groupId: "team" })
    open.value = "team"
    await finish()
    expect(advanced).toEqual([])
  })

  it("queues a group once while it waits, and never runs two pulls at once", async () => {
    const { copy, pulled, finish, most } = copyRecorder()
    const { pull } = harness({ open: "home", groupsAfterRead: ["home", "team", "work"], copy })

    await pull()
    await settle()
    await pull()
    await finish()
    await finish()
    await finish()

    expect(pulled).toEqual(["team", "work", "team"])
    expect(most()).toBe(1)
  })

  it("works as before with no copies dependency", async () => {
    const { pull, calls } = harness({ open: "team", groupsAfterRead: ["home", "team"] })

    await pull()

    expect(calls).toEqual(["flush", "selection", "groups", "notes"])
  })
})

describe("the pull after a hint", () => {
  it("never reads the notes of the open group once that group is deleted", async () => {
    const { pull, calls } = harness({ open: "team", groupsAfterRead: ["home"] })

    await pull({ groupId: "team" })

    expect(calls).toContain("groups")
    expect(calls).not.toContain("notes")
  })

  it("reads the notes of the open group after the groups, while the group is still there", async () => {
    const { pull, calls } = harness({ open: "team", groupsAfterRead: ["home", "team"] })

    await pull({ groupId: "team" })

    expect(calls).toEqual(["flush", "selection", "groups", "notes"])
  })

  it("leaves the notes alone for another group's hint, and reads them with no hint at all", async () => {
    const other = harness({ open: "team", groupsAfterRead: ["home", "team"] })
    await other.pull({ groupId: "home" })
    expect(other.calls).not.toContain("notes")

    const all = harness({ open: "team", groupsAfterRead: ["home", "team"] })
    await all.pull()
    expect(all.calls).toContain("notes")
  })

  it("reads no notes when none is open", async () => {
    const { pull, calls } = harness({ open: null, groupsAfterRead: ["home"] })

    await pull()

    expect(calls).toEqual(["flush", "selection", "groups"])
  })

  it("answers this person's own hint with the profile and the selection only", async () => {
    const { pull, calls } = harness({ open: "team", groupsAfterRead: ["home", "team"] })

    await pull({ groupId: userChangeGroupId(USER) })

    expect([...calls].sort()).toEqual(["profile", "selection"])
  })

  it("reads the groups for this person's own hint when the selected group is not in the list", async () => {
    const { pull, calls } = harness({
      open: null,
      selected: "sample",
      groupsAfterRead: ["home", "team", "sample"],
    })

    await pull({ groupId: userChangeGroupId(USER) })

    expect(calls.filter((call) => call === "groups")).toHaveLength(1)
    expect(calls.indexOf("groups")).toBeGreaterThan(calls.indexOf("selection"))
  })

  it("reads the first-steps checklist again for the person's own hint, and not for a group's", async () => {
    const own = harness({ open: null, groupsAfterRead: ["home"] })
    await own.pull({ groupId: userChangeGroupId(USER) })
    expect(own.onboarding).toEqual(["onboarding"])

    const group = harness({ open: "home", groupsAfterRead: ["home"] })
    await group.pull({ groupId: "home" })
    expect(group.onboarding).toEqual([])
  })

  it("reads the weekly digest again for the person's own hint and on a full pull, not for a group's", async () => {
    const own = harness({ open: null, groupsAfterRead: ["home"] })
    await own.pull({ groupId: userChangeGroupId(USER) })
    expect(own.weeklyDigest).toEqual(["weeklyDigest"])

    const full = harness({ open: "home", groupsAfterRead: ["home"] })
    await full.pull()
    expect(full.weeklyDigest).toEqual(["weeklyDigest"])

    const group = harness({ open: "home", groupsAfterRead: ["home"] })
    await group.pull({ groupId: "home" })
    expect(group.weeklyDigest).toEqual([])
  })

  it("reads the members of the open settings page for its group's hint, and never once the person was removed", async () => {
    const kept = harness({ open: null, settings: "team", groupsAfterRead: ["home", "team"] })
    await kept.pull({ groupId: "team" })
    expect(kept.calls).toEqual(["flush", "selection", "groups", "members"])

    const other = harness({ open: null, settings: "team", groupsAfterRead: ["home", "team"] })
    await other.pull({ groupId: "home" })
    expect(other.calls).not.toContain("members")

    const removed = harness({ open: null, settings: "team", groupsAfterRead: ["home"] })
    await removed.pull({ groupId: "team" })
    expect(removed.calls).not.toContain("members")
  })

  it("reads the open import again for its group's hint only", async () => {
    const own = harness({ open: null, importing: "team", groupsAfterRead: ["home", "team"] })
    await own.pull({ groupId: "team" })
    expect(own.calls).toEqual(["flush", "selection", "groups", "imports"])

    const other = harness({ open: null, importing: "team", groupsAfterRead: ["home", "team"] })
    await other.pull({ groupId: "home" })
    expect(other.calls).not.toContain("imports")
  })
  it("reads the unread count again for this person's own hint, for a start-up and a reconnect", async () => {
    const own = harness({ open: null, groupsAfterRead: ["home"] })
    await own.pull({ groupId: userChangeGroupId(USER) })
    expect(own.inbox).toEqual(["notifications"])

    const start = harness({ open: null, groupsAfterRead: ["home"] })
    await start.pull()
    expect(start.inbox).toEqual(["notifications"])
  })

  it("leaves the inbox alone for a group's hint", async () => {
    const { pull, inbox } = harness({ open: null, groupsAfterRead: ["home", "team"] })

    await pull({ groupId: "team" })

    expect(inbox).toEqual([])
  })
})

/** A change check over fakes; `sequences` is what the next read of the groups list answers. */
function checkHarness(
  open: string | null,
  settings: string | null = null,
  importing: string | null = null,
  copy?: (groupId: string) => Promise<void>,
) {
  const calls: string[] = []
  /** The inbox checks, apart from the reads the tests list in order. */
  const inbox = { checks: 0 }
  const sequences: Record<string, string> = { home: "1", team: "5" }
  const groups = signal<readonly { id: string; changeSequence: string }[]>([])
  const check = createChangeCheck({
    advance: () => {},
    userId: USER,
    flushOutbox: () => Promise.resolve(void calls.push("flush")),
    profile: { refresh: () => Promise.resolve(void calls.push("profile")) },
    selection: {
      groupId: signal<string | null>(null),
      refresh: () => Promise.resolve(void calls.push("selection")),
    },
    groups: {
      groups,
      refresh: () => {
        calls.push("groups")
        groups.value = Object.entries(sequences).map(([id, changeSequence]) => ({
          id,
          changeSequence,
        }))
        return Promise.resolve()
      },
    },
    notes: { groupId: signal(open), refresh: () => Promise.resolve(void calls.push("notes")) },
    members: {
      groupId: signal(settings),
      refresh: () => Promise.resolve(void calls.push("members")),
    },
    imports: {
      groupId: signal(importing),
      refresh: () => Promise.resolve(void calls.push("imports")),
    },
    notifications: {
      refresh: () => Promise.resolve(void calls.push("notifications")),
      check: () => Promise.resolve(void inbox.checks++),
    },
    ...(copy ? { copies: { pull: copy } } : {}),
  })
  /** Runs one check and returns only what that check read. */
  const run = async (full: boolean) => {
    calls.length = 0
    await check(full)
    return [...calls]
  }
  return { run, sequences, inbox }
}

describe("the change check of a page with no socket", () => {
  it("runs the whole pull when it is a full one", async () => {
    const { run } = checkHarness("team")

    const read = await run(true)

    expect(read).toEqual(["flush", "notifications", "selection", "groups", "notes"])
  })

  it("reads only the groups list while the open group's sequence has not moved", async () => {
    const { run } = checkHarness("team", "team")
    await run(true)

    const read = await run(false)

    expect(read).toEqual(["flush", "groups"])
  })

  it("asks about the inbox on every check, though no group's sequence moved", async () => {
    const { run, inbox } = checkHarness("team")
    await run(true)

    await run(false)
    await run(false)

    expect(inbox.checks).toBe(2)
  })

  it("reads the open group's notes and members again once its sequence moved, and once only", async () => {
    const { run, sequences } = checkHarness("team", "team")
    await run(true)
    sequences.team = "6"

    const moved = await run(false)
    const settled = await run(false)

    expect(moved).toEqual(["flush", "groups", "notes", "members"])
    expect(settled).toEqual(["flush", "groups"])
  })

  it("reads the open import again once its group's sequence moved, without a socket", async () => {
    const { run, sequences } = checkHarness(null, null, "team")
    await run(true)
    expect(await run(false)).toEqual(["flush", "groups"])
    sequences.team = "6"

    expect(await run(false)).toEqual(["flush", "groups", "imports"])
  })

  it("leaves the notes alone when another group's sequence moved", async () => {
    const { run, sequences } = checkHarness("team")
    await run(true)
    sequences.home = "2"

    expect(await run(false)).toEqual(["flush", "groups"])
  })

  it("never asks for the notes of a group that is gone from the list", async () => {
    const { run, sequences } = checkHarness("team")
    await run(true)
    delete sequences.team

    expect(await run(false)).toEqual(["flush", "groups"])
  })

  it("reads the notes on the first check when no full pull came before it", async () => {
    const { run } = checkHarness("team")

    expect(await run(false)).toEqual(["flush", "groups", "notes"])
  })

  it("pulls no copy for a group whose sequence has not moved since its copy was pulled", async () => {
    const { copy, pulled, finish } = copyRecorder()
    const { run } = checkHarness("team", null, null, copy)
    await run(true)
    await finish()

    await run(false)
    await settle()

    expect(pulled).toEqual(["home"])
  })

  it("pulls the copy of a group whose sequence moved, once", async () => {
    const { copy, pulled, finish } = copyRecorder()
    const { run, sequences } = checkHarness("team", null, null, copy)
    await run(true)
    await finish()
    sequences.home = "2"

    await run(false)
    await finish()
    await run(false)
    await settle()

    expect(pulled).toEqual(["home", "home"])
  })

  it("pulls the copy again on the next check when its pull failed", async () => {
    const warn = console.warn
    console.warn = () => {}
    try {
      const { copy, pulled, finish } = copyRecorder(["home"])
      const { run } = checkHarness("team", null, null, copy)
      await run(true)
      await finish()

      await run(false)
      await finish()

      expect(pulled).toEqual(["home", "home"])
    } finally {
      console.warn = warn
    }
  })

  it("forgets the sequence of a group gone from the list, so a return pulls its copy", async () => {
    const { copy, pulled, finish } = copyRecorder()
    const { run, sequences } = checkHarness("team", null, null, copy)
    await run(true)
    await finish()
    delete sequences.home
    await run(false)
    sequences.home = "1"

    await run(false)
    await finish()

    expect(pulled).toEqual(["home", "home"])
  })
})

const STORES = ["notes", "tags", "members", "imports"] as const
type StoreName = typeof STORES[number]

/**
 * A pull and a change check whose four stores hold the groups in `open`, and whose stores named in
 * `failing` reject their read. The groups are "team", "home" and "other".
 */
function failingReads(
  open: Partial<Record<StoreName, string>>,
  copy?: (groupId: string) => Promise<void>,
) {
  const failing = new Set<StoreName>()
  const reads: StoreName[] = []
  const advanced: [string, number][] = []
  const sequences: Record<string, string> = { team: "5", home: "1", other: "9" }
  const groups = signal<readonly { id: string; changeSequence: string }[]>([])
  const store = (name: StoreName) => ({
    groupId: signal<string | null>(open[name] ?? null),
    refresh: () => {
      reads.push(name)
      return failing.has(name) ? Promise.reject(new Error(`${name} down`)) : Promise.resolve()
    },
  })
  const stores = {
    notes: store("notes"),
    tags: store("tags"),
    members: store("members"),
    imports: store("imports"),
  }
  const dependencies = {
    ...stores,
    userId: USER,
    advance: (id: string, sequence: number) => void advanced.push([id, sequence]),
    flushOutbox: () => Promise.resolve(),
    profile: { refresh: () => Promise.resolve() },
    selection: { groupId: signal<string | null>(null), refresh: () => Promise.resolve() },
    groups: {
      groups,
      refresh: () => {
        groups.value = Object.entries(sequences).map(([id, changeSequence]) => ({
          id,
          changeSequence,
        }))
        return Promise.resolve()
      },
    },
    notifications: { refresh: () => Promise.resolve(), check: () => Promise.resolve() },
    ...(copy ? { copies: { pull: copy } } : {}),
  }
  return {
    pull: createPull(dependencies),
    check: createChangeCheck(dependencies),
    stores,
    failing,
    reads,
    advanced,
    sequences,
  }
}

describe("an open list whose read fails", () => {
  for (const name of STORES) {
    it(`${name}: rejects the pull and keeps its group's position, while others go on`, async () => {
      const copies: string[] = []
      const other = name === "members" ? "imports" : "members"
      const { pull, failing, advanced } = failingReads(
        { [name]: "team", [other]: "home" },
        (groupId) => Promise.resolve(void copies.push(groupId)),
      )
      failing.add(name)

      await expect(pull()).rejects.toThrow(`${name} down`)
      await settle()

      expect(advanced.filter(([id]) => id !== "other")).toEqual([["home", 1]])
      // A group the notes or tags hold pulls its copy in their own refresh.
      expect(copies.includes("team")).toBe(name === "members" || name === "imports")
      expect(copies).toContain("other")

      failing.clear()
      await pull()
      expect(advanced).toContainEqual(["team", 5])
    })

    it(`${name}: the next check reads it again, though the sequence did not move again`, async () => {
      const { check, failing, reads, sequences } = failingReads({ [name]: "team" })
      await check(true)
      sequences.team = "6"
      failing.add(name)
      await expect(check(false)).rejects.toThrow(`${name} down`)
      failing.clear()
      reads.length = 0

      await check(false)
      await check(false)

      expect(reads).toEqual([name])
    })

    it(`${name}: a check after a failed full check reads it again`, async () => {
      const { check, failing, reads } = failingReads({ [name]: "team" })
      await check(true)
      failing.add(name)
      await expect(check(true)).rejects.toThrow(`${name} down`)
      failing.clear()
      reads.length = 0

      await check(false)

      expect(reads).toEqual([name])
    })

    it(`${name}: a background copy does not advance a group it opened meanwhile`, async () => {
      const { copy, finish } = copyRecorder()
      const { pull, stores, advanced, sequences } = failingReads({}, copy)
      delete sequences.home
      delete sequences.other
      await pull()
      await settle()
      stores[name].groupId.value = "team"

      await finish()

      expect(advanced).toEqual([])
    })
  }

  it("keeps a group's position when one of its two views was not read", async () => {
    const { pull, failing, advanced } = failingReads({ notes: "team", members: "team" })
    failing.add("members")

    await expect(pull({ groupId: "team" })).rejects.toThrow("members down")

    expect(advanced).toEqual([])
  })
})
