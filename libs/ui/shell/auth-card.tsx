import type { ComponentChildren, JSX } from "preact"
import { useEffect, useRef } from "preact/hooks"
import { Card } from "@spy4x/preact-ui/card"

/**
 * The one card of a signed-out page: the page's `h1` and a sentence under it, then the form. A
 * submit button inside fills the card's width, and `after` sits centred under the card, such as
 * the link to the other auth page. The card fills its column (`PublicFrame`'s 28 rem); `class`
 * is only for a page that places the card in a wider column of its own.
 *
 * In a file of its own, so the public website's newsletter pages reach no sign-in screen.
 */
export function AuthCard(
  { title, description, below, after, children, e2e, class: className, focusTitle = false }: {
    title: string
    description?: ComponentChildren
    /** A block of its own under the card, before `after`, such as the guest entry on sign-in. */
    below?: ComponentChildren
    after?: ComponentChildren
    children: ComponentChildren
    e2e?: string
    class?: string
    /**
     * The heading takes focus when the card appears, so a screen reader reads a state that has no
     * field to focus, such as "Check your inbox".
     */
    focusTitle?: boolean
  },
): JSX.Element {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    // After the app's route announcer, which focuses the heading of a new page in the same flush.
    if (focusTitle) queueMicrotask(() => heading.current?.focus())
  }, [focusTitle])
  return (
    <div class={`flex w-full flex-col gap-6 ${className ?? ""}`}>
      <Card class="w-full" data-e2e={e2e}>
        <div class="flex flex-col gap-6 p-6 sm:p-8 [&_button[type=submit]]:w-full">
          <header class="flex flex-col gap-1">
            <h1
              ref={heading}
              tabIndex={focusTitle ? -1 : undefined}
              // Focus lands here from code (`focusTitle` or the route announcer), never from Tab,
              // so the heading draws no ring: the browser's outline would look like a control.
              class="text-xl font-semibold wrap-anywhere focus:outline-hidden"
            >
              {title}
            </h1>
            {description && <p class="text-sm text-muted">{description}</p>}
          </header>
          {children}
        </div>
      </Card>
      {below}
      {after && <p class="text-center text-sm text-muted">{after}</p>}
    </div>
  )
}
