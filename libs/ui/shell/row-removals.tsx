import type { JSX, RefObject } from "preact"
import { useEffect, useRef } from "preact/hooks"
import { Notice } from "@spy4x/preact-ui/notice"
import { useFocusFallback } from "@spy4x/preact-ui/use-focus-after-removal"
import { UnbrokenClientIds } from "./client-id.tsx"
import type { Message } from "./message.ts"

/** A removal that failed: the row's id and name, and why. */
export interface RemovalFailure {
  id: string
  name: string
  /** `null` once the server's list no longer has the row, so nothing is left to remove. */
  message: Message | null
}

/**
 * One line per failed removal, above the list. A new one scrolls into view: the person pressed a
 * button far down the list, and on a phone the line would be off the screen.
 */
export function RemovalFailures(
  { failures, failed, gone, dataE2E }: {
    failures: readonly RemovalFailure[]
    /** What a failure says while its row is still there. */
    failed: (name: string, message: Message) => string
    /** What it says once the row is gone. */
    gone: (name: string) => string
    /** The start of each line's `data-e2e`; the row's id follows. */
    dataE2E: string
  },
): JSX.Element | null {
  const box = useRef<HTMLDivElement>(null)
  const shown = useRef<readonly RemovalFailure[]>([])
  useEffect(() => {
    const index = failures.findLastIndex((failure) => !shown.current.includes(failure))
    shown.current = failures
    // The middle of the screen, because a sticky header covers the top.
    if (index >= 0) box.current?.children[index]?.scrollIntoView({ block: `center` })
  }, [failures])

  if (failures.length === 0) return null
  return (
    <div ref={box} class="flex flex-col gap-4">
      {failures.map(({ id, name, message }) => (
        <div key={id}>
          {message === null
            ? (
              <p role="status" class="text-sm" data-e2e={`${dataE2E}-${id}`}>
                <UnbrokenClientIds text={gone(name)} />
              </p>
            )
            : (
              // Not `ErrorState`, which takes plain text only.
              <Notice tone="danger" urgent data-e2e={`${dataE2E}-${id}`}>
                <UnbrokenClientIds text={failed(name, message)} />
              </Notice>
            )}
        </div>
      ))}
    </div>
  )
}

/**
 * Keeps focus in `list` when the row it was on goes: the next row's button that is not busy, else
 * the one before unless `earlier` is `false`, else `fallback`. Several removals may run at once,
 * which `useFocusAfterRemoval` cannot follow: it waits for one id.
 */
export function useNextRowFocus(
  list: RefObject<HTMLElement>,
  fallback: () => HTMLElement | null | undefined,
  { earlier = true }: { earlier?: boolean } = {},
): void {
  // Each row's button as the last render left it, so a row that goes is known by its place.
  const buttons = Array.from(list.current?.querySelectorAll(`button`) ?? [])
  const focused = buttons.findIndex((button) => button.ownerDocument.activeElement === button)
  useFocusFallback(list, () => {
    const before = earlier ? buttons.slice(0, focused).reverse() : []
    const live = [...buttons.slice(focused + 1), ...before]
      .find((button) => button.isConnected && button.getAttribute(`aria-busy`) !== `true`)
    return live ?? fallback() ?? null
  })
}
