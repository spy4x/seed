import { useEffect, useRef, useState } from "preact/hooks"
import { signal } from "@preact/signals"
import { createOnlineStatus } from "@spy4x/preact-signals/online"
import { ConflictChooser, type ConflictItem } from "@spy4x/preact-system/conflict-chooser"
import { SyncStatus } from "@spy4x/preact-system/sync-status"
import { Button } from "@spy4x/preact-ui/button"
import type { Translator } from "@spy4x/platform/universal/i18n"
import { colorName } from "@ui/notes/tag-parts.tsx"
import { useAppText } from "@ui/shell/i18n.ts"
import { type Message, messageText } from "@ui/shell/message.ts"
import { activeLayer } from "./index.ts"
import type { NoteEntry } from "./notes-cache.ts"
import type { TagEntry } from "./tags-cache.ts"
import { TAGS_COLLECTION } from "./tags-collection.ts"
import { isolate } from "@spy4x/preact-ui/bdi"

const network = createOnlineStatus()

/**
 * The group whose conflict chooser takes focus the next time this strip shows it: "Review changes"
 * in the sign-out dialog sets it (`reviewConflicts` in `modules.ts`), and the strip clears it.
 */
export const conflictsToReview = signal<string | null>(null)

/** One conflict, in the words of the aggregate it is about. */
interface ConflictView {
  /** `note` or `tag`: the queue it came from, and the first part of its id. */
  kind: "note" | "tag"
  seq: number
  label: string
  reason: "version" | "gone" | "rejected"
  /**
   * What the queue kept about the conflict: a key of the `app` catalog, or the server's own words
   * for a refusal. An entry queued before the keys holds English, shown as it is.
   */
  message: Message | null
  mine: string
  theirs: string
  /** The server's copy is not known (an edit it refused, or one saved by an older version). */
  theirsUnknown: boolean
  canKeepMine: boolean
}

/**
 * The server's side of a conflict that carries no server copy: `gone` when the server deleted it,
 * and otherwise that its version is unknown. A refusal (`rejected`) never reads the server's copy,
 * and the queue fetches one for every version conflict, so an entry without it, such as one saved
 * by an older version, must not claim the item is gone.
 */
function theirsUnknown(
  t: Translator<string>,
  reason: ConflictView["reason"] | undefined,
  gone: `OfflineStatus.noteGone` | `OfflineStatus.tagGone`,
): string {
  return reason === "gone" ? t.t(gone) : t.t(`OfflineStatus.theirsUnknown`)
}

function noteView(t: Translator<string>, entry: NoteEntry): ConflictView {
  const server = entry.conflict?.server
  const atLimit = entry.kind === `create` && entry.conflict?.message === `NoteSync.limit`
  return {
    kind: "note",
    seq: entry.seq!,
    label: entry.kind === "delete"
      ? t.t(`OfflineStatus.deletedNote`)
      : entry.payload.title || t.t(`OfflineStatus.untitledNote`),
    reason: entry.conflict?.reason ?? "version",
    message: entry.conflict?.message
      ? entry.conflict.reason === "rejected" && !atLimit
        ? { text: entry.conflict.message }
        : entry.conflict.message
      : null,
    mine: entry.kind === "delete"
      ? t.t(`OfflineStatus.youDeletedNote`)
      : `${entry.payload.title}\n${entry.payload.body}`.trim(),
    theirs: server
      ? `${server.title}\n${server.body}`.trim()
      : theirsUnknown(t, entry.conflict?.reason, `OfflineStatus.noteGone`),
    theirsUnknown: !server && entry.conflict?.reason !== "gone",
    // A server that no longer has the note has nothing to keep mine against.
    canKeepMine: Boolean(server),
  }
}

function tagView(t: Translator<string>, entry: TagEntry): ConflictView {
  const server = entry.conflict?.server
  return {
    kind: "tag",
    seq: entry.seq!,
    label: entry.kind === "delete"
      ? t.t(`OfflineStatus.deletedTag`)
      : entry.payload.name
      ? t.t(`OfflineStatus.tag`, { name: isolate(entry.payload.name) })
      : t.t(`OfflineStatus.tagNoName`),
    reason: entry.conflict?.reason ?? "version",
    message: entry.conflict?.message
      ? entry.conflict.reason === "rejected"
        ? { text: entry.conflict.message }
        : entry.conflict.message
      : null,
    mine: entry.kind === "delete"
      ? t.t(`OfflineStatus.youDeletedTag`)
      : `${entry.payload.name} (${colorName(entry.payload.color)})`,
    theirs: server
      ? `${server.name} (${colorName(server.color)})`
      : theirsUnknown(t, entry.conflict?.reason, `OfflineStatus.tagGone`),
    theirsUnknown: !server && entry.conflict?.reason !== "gone",
    canKeepMine: Boolean(server),
  }
}

/**
 * What happened, as the queue kept it, then both sides of one conflict, and a way to keep this
 * person's text before choosing. The chooser shows this in place of its own explanation.
 */
function Sides({ view }: { view: ConflictView }) {
  const t = useAppText()
  // The entry's seq when the copy worked, its negative when the browser refused.
  const [copied, setCopied] = useState(0)
  const said = messageText(t, view.message)
  return (
    <div class="mt-2 grid gap-3 sm:grid-cols-2" data-e2e={`${view.kind}-sync-conflict`}>
      {said && <p class="text-sm sm:col-span-2" data-e2e="conflict-message">{said}</p>}
      <div>
        <h3 class="text-sm font-semibold">{t.t(`OfflineStatus.mine`)}</h3>
        <p
          class="whitespace-pre-wrap text-sm"
          data-e2e="conflict-mine"
          dir="auto"
          translate={false}
        >
          {view.mine}
        </p>
      </div>
      <div>
        <h3 class="text-sm font-semibold">{t.t(`OfflineStatus.theirs`)}</h3>
        <p
          class={`whitespace-pre-wrap text-sm${view.theirsUnknown ? " text-muted" : ""}`}
          data-e2e="conflict-theirs"
          dir="auto"
          translate={false}
        >
          {view.theirs}
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-3 sm:col-span-2">
        <Button
          type="button"
          variant="outline"
          // The chooser's own button look and size, and 44 px tall on a phone: the touch target.
          class="max-sm:min-h-11"
          data-e2e="conflict-copy"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(view.mine)
              setCopied(view.seq)
            } catch (_denied) {
              setCopied(-view.seq)
            }
          }}
        >
          {t.t(`OfflineStatus.copy`)}
        </Button>
        {copied === view.seq && (
          <span role="status" class="text-sm">{t.t(`OfflineStatus.copied`)}</span>
        )}
        {copied === -view.seq && (
          <span role="status" class="text-sm">{t.t(`OfflineStatus.copyFailed`)}</span>
        )}
      </div>
    </div>
  )
}

/**
 * The groups other than `groupId` whose queued notes or tags wait for the person's choice, with
 * how many each holds, sorted by name. Only groups in `groups` count: a write still waiting to be
 * sent is no conflict, and a group the person no longer has cannot be opened.
 */
function otherGroups(
  groupId: string,
  groups: readonly { id: string; name: string }[],
  entries: readonly { status: string; payload: { groupId: string } }[],
): { id: string; name: string; count: number }[] {
  const counts = new Map<string, number>()
  for (const entry of entries) {
    const id = entry.payload.groupId
    if (entry.status === "conflict" && id !== groupId) counts.set(id, (counts.get(id) ?? 0) + 1)
  }
  return groups
    .filter((group) => counts.has(group.id))
    .map(({ id, name }) => ({ id, name, count: counts.get(id)! }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

/**
 * Whether this group's notes and tags writes have reached the server, and the ones the server did
 * not take, each with both sides and a choice. Notes held back by a tag in conflict, and tags the
 * layer took off queued notes, are named too. Nothing here changes a note until the person picks: a conflict
 * never overwrites the other side on its own. `onResolved` runs after a choice so the list can
 * reread. The words and the keyboard behaviour come from `SyncStatus` and `ConflictChooser`.
 *
 * Conflicts in the person's other groups get one line per group, by name, with "Review changes",
 * which calls `onReview` with that group: a change made there that never reached the server is
 * never silent here. A group missing from `groups` (the person's groups) gets no line. The app
 * passes both in, since this module may not import the stores: they import `modules.ts`, which
 * imports this one.
 */
export function OfflineStatus(
  { groupId, groups, onResolved, onReview }: {
    groupId: string
    groups: readonly { id: string; name: string }[]
    onResolved: () => void
    onReview: (groupId: string) => void
  },
) {
  const t = useAppText()
  const layer = activeLayer.value
  const [runner, setRunner] = useState(() => layer?.runner.getState())
  useEffect(() => {
    setRunner(layer?.runner.getState())
    const stop = network.watch()
    const unsubscribe = layer?.runner.subscribe(setRunner)
    return () => {
      stop()
      unsubscribe?.()
    }
  }, [layer])
  const strip = useRef<HTMLElement>(null)
  const reviewing = layer !== null && conflictsToReview.value === groupId
  useEffect(() => {
    if (!reviewing) return
    // Asked once: a chooser that shows later, after the person moved on, takes no focus.
    conflictsToReview.value = null
    // A task later: the route change to this page moves focus to its `<h1>` in an effect of the
    // app's frame, which runs after this one.
    setTimeout(() => {
      const chooser = strip.current?.querySelector("[aria-labelledby]")
      const id = chooser?.getAttribute("aria-labelledby")
      if (id) chooser?.ownerDocument.getElementById(id)?.focus()
    })
  }, [reviewing])
  if (!layer) return null
  const entries = layer.entries.value.filter((entry) => entry.payload.groupId === groupId)
  const tagEntries = layer.tagEntries.value.filter((entry) => entry.payload.groupId === groupId)
  const pending = [...entries, ...tagEntries].filter((entry) => entry.status === "pending").length
  const conflicts = [
    ...tagEntries.filter((entry) => entry.status === "conflict").map((entry) => tagView(t, entry)),
    ...entries.filter((entry) => entry.status === "conflict").map((entry) => noteView(t, entry)),
  ]
  // Notes of this group that wait for the person's choice about a tag they name. A held write is
  // still `pending` in its own queue, which is how its group is found.
  const held = layer.collections.waiting().filter((waiting) =>
    waiting.onPerson &&
    (waiting.collection === TAGS_COLLECTION ? tagEntries : entries).some((entry) =>
      entry.entityId === waiting.entityId && entry.status === "pending"
    )
  ).length
  const notices = layer.notices.value
  const others = otherGroups(groupId, groups, [...layer.entries.value, ...layer.tagEntries.value])
  if (
    pending === 0 && conflicts.length === 0 && held === 0 && notices.length === 0 &&
    others.length === 0 && network.online.value
  ) return null

  const items: ConflictItem[] = conflicts.map((view) => ({
    id: `${view.kind}:${view.seq}`,
    label: view.label,
    // A version conflict with no server copy has nothing to "use": the chooser's `rejected` reason
    // labels that button "Discard mine", which is what it does. `Sides` replaces the explanation.
    reason: view.reason === "version" && view.theirsUnknown ? "rejected" : view.reason,
    message: <Sides view={view} />,
    canKeepMine: view.canKeepMine,
  }))
  const choose = (id: string, choice: "keepMine" | "useTheirs") => {
    const [kind, seq] = id.split(":")
    const entry = kind === "tag"
      ? tagEntries.find((candidate) => String(candidate.seq) === seq)
      : entries.find((candidate) => String(candidate.seq) === seq)
    if (!entry) return
    const outbox = kind === "tag" ? layer.tags.outbox : layer.notes.outbox
    return outbox[choice](entry as never).then(onResolved)
  }

  return (
    // Under the page header, in the screen's `intro` slot. `-my-4` leaves a section's 16 px of the
    // page's 32 px gap on each side; here, since the slot's other content keeps the whole gap.
    <section
      ref={strip}
      class="-my-4 w-full"
      aria-label={t.t(`OfflineStatus.sync`)}
      data-e2e="offline-status"
    >
      <SyncStatus
        online={network.online.value}
        pending={pending}
        syncing={runner?.running}
        failed={(runner?.failures ?? 0) > 0 && runner?.lastError != null}
        onRetry={() => void layer.runner.kick()}
        labels={{ synced: "" }}
        class="data-[sync-state=waiting]:text-muted"
      />
      {/* One region for all lines, kept while the strip shows: a new line is announced once. */}
      <div role="status" data-e2e="sync-other-groups">
        {others.map(({ id, name, count }) => (
          <div
            key={id}
            class="mt-2 flex flex-wrap items-center justify-between gap-2"
            data-e2e="sync-other-group"
          >
            <p class="min-w-0 break-words text-sm">
              {t.t(`OfflineStatus.otherGroup`, { count, group: isolate(name) })}
            </p>
            <Button
              type="button"
              variant="outline"
              aria-label={t.t(`OfflineStatus.reviewIn`, { group: isolate(name) })}
              onClick={() => onReview(id)}
            >
              {t.t(`OfflineStatus.review`)}
            </Button>
          </div>
        ))}
      </div>
      {held > 0 && (
        <p class="mt-2 text-sm" role="status" data-e2e="sync-waiting">
          {t.t(`OfflineStatus.held`, { count: held })}
        </p>
      )}
      {notices.map((notice) => (
        <p key={notice.id} class="mt-2 text-sm" role="status" data-e2e="sync-notice">
          {messageText(t, notice.message)}{" "}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            data-e2e="sync-notice-dismiss"
            onClick={() =>
              layer.notices.value = layer.notices.value.filter((candidate) =>
                candidate.id !== notice.id
              )}
          >
            {t.t(`OfflineStatus.dismiss`)}
          </Button>
        </p>
      ))}
      {conflicts.length > 0 && (
        <ConflictChooser
          conflicts={items}
          onKeepMine={(id) => choose(id, "keepMine")}
          onUseTheirs={(id) => choose(id, "useTheirs")}
          labels={{ useTheirs: { version: t.t(`OfflineStatus.useServers`) } }}
        />
      )}
    </section>
  )
}
