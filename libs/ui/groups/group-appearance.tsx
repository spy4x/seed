import type { JSX } from "preact"
import { badgeClasses } from "@spy4x/preact-ui/badge"
import type { GroupColor } from "@domain/groups"
import { colorStyle } from "../notes/tag-parts.tsx"

/** The group's colour and emoji, as the lists and the headers carry them. */
export interface GroupAppearance {
  color?: GroupColor | null
  emoji?: string | null
}

/**
 * A group's mark: its emoji on its colour, a plain swatch when it has a colour and no emoji, and
 * the emoji on grey when it has no colour. A group with neither has no mark, so it takes no room
 * in a page header; lists use {@link GroupRowMark}. The mark is decoration: the group's name always
 * sits beside it.
 */
export function GroupMark(
  { color, emoji, size = "md", class: className }: GroupAppearance & {
    size?: "sm" | "md"
    class?: string
  },
): JSX.Element | null {
  if (!color && !emoji) return null
  const box = size === "sm" ? "size-5 text-xs" : "size-7 text-base"
  return (
    <span
      class={badgeClasses(
        "neutral",
        "filled",
        `${box} shrink-0 justify-center rounded-md p-0 leading-none normal-case ${className ?? ""}`,
      )}
      style={color ? colorStyle(color) : undefined}
      aria-hidden="true"
      data-e2e="group-mark"
      data-color={color ?? undefined}
    >
      {emoji}
    </span>
  )
}

/** The first letter of a group's name, upper-cased; a whole code point, so an emoji stays whole. */
export function groupInitial(name: string): string {
  return (Array.from(name.trim())[0] ?? ``).toUpperCase()
}

/**
 * The group's mark in a list or menu: its own colour and emoji, or its initial on a quiet tile when
 * it has neither, so every group has a mark and the names line up.
 */
export function GroupRowMark(
  { name, color, emoji, size = "md" }: GroupAppearance & { name: string; size?: "sm" | "md" },
): JSX.Element {
  if (color || emoji) return <GroupMark color={color} emoji={emoji} size={size} />
  const box = size === "sm" ? "size-5 text-xs" : "size-7 text-sm"
  return (
    <span
      class={`${box} flex shrink-0 items-center justify-center rounded-md border border-subtle bg-canvas font-semibold text-muted`}
      aria-hidden="true"
      data-e2e="group-initial"
    >
      {groupInitial(name)}
    </span>
  )
}

/** The group's name with its emoji in front, for a field that can show text only. */
export function groupLabel({ name, emoji }: { name: string; emoji?: string | null }): string {
  return emoji ? `${emoji} ${name}` : name
}
