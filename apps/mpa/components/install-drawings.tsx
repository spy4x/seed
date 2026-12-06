import type { ComponentChildren, JSX } from "preact"
import { IconDownload, IconEllipsisVertical, IconShare } from "@spy4x/preact-icons"

/**
 * The install page's drawings: a schematic phone or browser in the text colour, no screenshot and
 * no maker's logo, so they hold for every version of the system. The one control to tap is the
 * library's icon in an accent ring. Each drawing is one image named by `alt`; its parts are
 * decoration.
 */
interface DrawingProps {
  /** What the drawing shows, as a screen reader reads it. */
  alt: string
}

/** The control the steps say to tap, in the accent ring. */
function Target({ children }: { children: ComponentChildren }): JSX.Element {
  return (
    <span class="inline-flex rounded-full p-1.5 text-primary ring-2 ring-primary">{children}</span>
  )
}

/** A control the steps do not name: a small rounded square. */
function Control(): JSX.Element {
  return <span class="size-5 rounded-md border-2 border-current opacity-40" />
}

/** A page's text, as grey lines of the given widths. */
function Lines({ widths }: { widths: readonly string[] }): JSX.Element {
  return (
    <span class="flex flex-col gap-2">
      {widths.map((width) => <span key={width} class={`h-2 rounded-full bg-track ${width}`} />)}
    </span>
  )
}

/** A phone's body around `children`, with its speaker at the top. */
function Phone({ alt, children }: DrawingProps & { children: ComponentChildren }): JSX.Element {
  return (
    <div
      role="img"
      aria-label={alt}
      class="mx-auto w-full max-w-56 rounded-[2rem] border-2 border-frame bg-surface p-3 text-muted"
    >
      <div aria-hidden="true" class="flex flex-col gap-4">
        <span class="mx-auto h-1.5 w-12 rounded-full bg-track" />
        {children}
      </div>
    </div>
  )
}

/** Safari on an iPhone: the page, the address bar and the bottom toolbar with Share ringed. */
export function IphoneDrawing({ alt }: DrawingProps): JSX.Element {
  return (
    <Phone alt={alt}>
      <Lines widths={[`w-3/4`, `w-full`, `w-5/6`, `w-2/3`]} />
      <span class="h-16 rounded-lg bg-track" />
      <span class="h-7 rounded-full border-2 border-current opacity-40" />
      <span class="flex items-center justify-between px-1">
        <Control />
        <Control />
        <Target>
          <IconShare class="size-5" />
        </Target>
        <Control />
        <Control />
      </span>
    </Phone>
  )
}

/** Chrome on an Android phone: the address bar at the top with the ⋮ menu ringed at its end. */
export function AndroidDrawing({ alt }: DrawingProps): JSX.Element {
  return (
    <Phone alt={alt}>
      <span class="flex items-center gap-2">
        <span class="h-7 flex-1 rounded-full border-2 border-current opacity-40" />
        <Target>
          <IconEllipsisVertical class="size-5" />
        </Target>
      </span>
      <Lines widths={[`w-3/4`, `w-full`, `w-5/6`]} />
      <span class="h-16 rounded-lg bg-track" />
      <Lines widths={[`w-full`, `w-2/3`]} />
    </Phone>
  )
}

/** Chrome on a computer: a browser window with the install icon ringed at the address bar's end. */
export function ComputerDrawing({ alt }: DrawingProps): JSX.Element {
  return (
    <div
      role="img"
      aria-label={alt}
      class="mx-auto w-full max-w-md overflow-hidden rounded-xl border-2 border-frame bg-surface text-muted"
    >
      <div aria-hidden="true">
        <span class="flex items-center gap-3 border-b border-subtle bg-canvas px-3 py-2">
          <span class="flex shrink-0 gap-1.5">
            <span class="size-2.5 rounded-full bg-track" />
            <span class="size-2.5 rounded-full bg-track" />
            <span class="size-2.5 rounded-full bg-track" />
          </span>
          <span class="flex min-w-0 flex-1 items-center justify-end rounded-full border-2 border-subtle p-1">
            <Target>
              <IconDownload class="size-4" />
            </Target>
          </span>
        </span>
        <span class="flex flex-col gap-4 p-4">
          <Lines widths={[`w-1/2`, `w-full`, `w-5/6`]} />
          <span class="h-16 rounded-lg bg-track" />
        </span>
      </div>
    </div>
  )
}
