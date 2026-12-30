import type { JSX } from "preact"
import { UUID_PATTERN } from "@spy4x/platform/universal/uuid"
import { type } from "arktype"
import type { Api } from "../api.ts"
import { NO_TRANSLATE } from "../built-with.ts"
import { useSite } from "../use-site.tsx"
import { Band } from "./band.tsx"
import { SectionIntro } from "./section-intro.tsx"

const ROW = type({
  message: `string`,
  quoteName: `string | null`,
  quotePictureId: type(UUID_PATTERN).or(`null`),
})

/** An approved quote, as the home page shows it. */
export type Testimonial = typeof ROW.infer

/**
 * The approved quotes to show, three at most, asked afresh each time so a withdrawn one is gone at
 * once. Any answer but a list gives none, and a malformed row is left out: the page never fails.
 */
export async function readTestimonials(api: Api): Promise<Testimonial[]> {
  const { status, body } = await api.call(`GET`, `/api/testimonials`)
  if (status !== 200 || !Array.isArray(body)) return []
  return body.flatMap((row) => {
    const checked = ROW(row)
    return checked instanceof type.errors ? [] : [checked]
  }).slice(0, 3)
}

/** The message trimmed, with each run of blank lines reduced to one. */
function collapseBlankLines(message: string): string {
  const lines = message.trim().split(/\r?\n/)
  return lines.filter((line, i) => line.trim() || lines[i - 1]?.trim()).join(`\n`)
}

function Quote({ message, quoteName, quotePictureId }: Testimonial): JSX.Element {
  const { t } = useSite()
  const name = quoteName?.trim()
  return (
    <li>
      <figure class="flex flex-col gap-4 border-s-2 border-strong ps-4 sm:ps-6">
        <blockquote class="max-w-2xl">
          {/* The writer's language is unknown, and the text sets its own direction. */}
          <p
            dir="auto"
            lang=""
            class="text-lg text-pretty whitespace-pre-line break-words [overflow-wrap:anywhere]"
          >
            {collapseBlankLines(message)}
          </p>
        </blockquote>
        {(name || quotePictureId) && (
          <figcaption class="flex items-center gap-4">
            {quotePictureId && (
              <img
                src={`/testimonials/pictures/${quotePictureId}`}
                alt={name ? `` : t.t(`Testimonials.pictureAlt`)}
                loading="lazy"
                decoding="async"
                width={48}
                height={48}
                class="size-12 shrink-0 rounded-full bg-selected-soft object-cover"
              />
            )}
            {name && (
              <bdi
                lang=""
                {...NO_TRANSLATE}
                class="min-w-0 font-medium break-words [overflow-wrap:anywhere]"
              >
                {name}
              </bdi>
            )}
          </figcaption>
        )}
      </figure>
    </li>
  )
}

/** The home page's approved quotes, one column, each shown whole. */
export function Testimonials({ testimonials }: { testimonials: Testimonial[] }): JSX.Element {
  const { t } = useSite()
  return (
    <Band id="testimonials" labelledBy="testimonials-title" width="3xl" tone="alt">
      <div class="flex flex-col gap-8">
        <SectionIntro
          id="testimonials-title"
          eyebrow={t.t(`Testimonials.eyebrow`)}
          title={t.t(`Testimonials.title`)}
          lead={t.t(`Testimonials.lead`)}
        />
        <ul class="flex flex-col gap-12" data-e2e="testimonials">
          {testimonials.map((testimonial, i) => <Quote key={i} {...testimonial} />)}
        </ul>
      </div>
    </Band>
  )
}
