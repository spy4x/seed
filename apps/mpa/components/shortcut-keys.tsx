import type { ComponentChildren } from "preact"

/** A Mac shortcut in a text: the Command sign and the key after it, such as `⌘K`. */
const MAC_SHORTCUT = /(⌘\w+)/

/**
 * `text` with each Mac shortcut in a left-to-right `<kbd>`. The Command sign has no direction of
 * its own, so a right-to-left sentence puts it after its key ("K⌘"); the `<kbd>` keeps "⌘K" in
 * order and in the text's own font.
 */
export function shortcutKeys(text: string): ComponentChildren {
  const parts = text.split(MAC_SHORTCUT)
  if (parts.length === 1) return text
  return parts.map((part, index) =>
    index % 2 === 1 ? <kbd key={index} dir="ltr" class="font-[inherit]">{part}</kbd> : part
  )
}
