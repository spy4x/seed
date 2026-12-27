import { type ComponentChildren, Fragment, type JSX } from "preact"
import { Avatar } from "@spy4x/preact-ui/avatar"
import { Band, type BandTone } from "./band.tsx"
import { SectionIntro } from "./section-intro.tsx"

export interface WhoBuildsProps {
  /** The band's background, to set it apart from its neighbours. */
  tone?: BandTone
  /** The maker's photo, a file 64 px wide, and name. */
  photo: { src: string; name: string }
  eyebrow: string
  title: string
  text: ComponentChildren
  /** Where to read more, each a text link, with its usage event when it has one. */
  links: readonly {
    label: string
    href: string
    "data-e2e"?: string
    "data-umami-event"?: string
    "data-umami-event-from"?: string
  }[]
}

/** Who builds the product: a photo, a few sentences and links. */
export function WhoBuilds(
  { tone, photo, eyebrow, title, text, links }: WhoBuildsProps,
): JSX.Element {
  return (
    <Band tone={tone} id="who" labelledBy="who-title" width="3xl">
      <div class="flex flex-col gap-6">
        <div class="flex items-center gap-4">
          {/* 48 px drawn, so the 64 px file covers it on most screens. */}
          <Avatar src={photo.src} name={photo.name} alt="" size="lg" />
          <SectionIntro id="who-title" eyebrow={eyebrow} title={title} />
        </div>
        <p class="text-lg text-muted text-pretty">{text}</p>
        <ul class="flex flex-wrap gap-x-6 font-medium">
          {links.map(({ label, href, ...attributes }) => (
            // The key sits on a fragment: on the `li` it would change the tag's bytes.
            <Fragment key={href}>
              <li>
                <a
                  href={href}
                  class="inline-flex min-h-11 items-center text-primary underline"
                  {...attributes}
                >
                  {label}
                </a>
              </li>
            </Fragment>
          ))}
        </ul>
      </div>
    </Band>
  )
}
