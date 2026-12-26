// Seed's own site: see docs/start-a-product.md
import type { JSX } from "preact"
import { WindowFrame } from "@spy4x/preact-ui/window-frame"
import { LoopClip } from "../islands/videos.tsx"
import { LOOP_SIZE, type LoopName, loopPosterSrcset, loopSources } from "../loops.ts"
import { useSite } from "../use-site.tsx"
import { shortcutKeys } from "./shortcut-keys.tsx"

/** The catalog keys of each loop: its short name, the sentence that names the video, its caption. */
const LOOP_KEYS: Record<LoopName, { name: string; title: string; caption: string }> = {
  realtime: {
    name: `Loops.realtimeName`,
    title: `Loops.realtimeTitle`,
    caption: `Loops.realtimeCaption`,
  },
  offline: {
    name: `Loops.offlineName`,
    title: `Loops.offlineTitle`,
    caption: `Loops.offlineCaption`,
  },
  shortcuts: {
    name: `Loops.shortcutsName`,
    title: `Loops.shortcutsTitle`,
    caption: `Loops.shortcutsCaption`,
  },
  speed: {
    name: `Loops.speedName`,
    title: `Loops.speedTitle`,
    caption: `Loops.speedCaption`,
  },
}

/**
 * A feature loop in a plain frame, with its caption under it: the dark clip in both page themes.
 * `data-no-zoom` keeps its poster out of the screenshot lightbox (`islands/shot-lightbox.tsx`).
 * The pause button sits under the clip, whose every corner shows the app.
 * The side-by-side `speed` clip names its two halves above the frame, in the page's language,
 * since the clip itself carries no words.
 */
export function FeatureLoop(
  { loop, sizes = `(min-width: 1280px) 600px, (min-width: 768px) 672px, 100vw`, caption = true }: {
    loop: LoopName
    sizes?: string
    /** Show the caption under the frame; a card that says the same in its text leaves it out. */
    caption?: boolean
  },
): JSX.Element {
  const { t } = useSite()
  const keys = LOOP_KEYS[loop]
  return (
    <div data-no-zoom data-e2e={`loop-${loop}`}>
      {loop === `speed` && (
        <p class="mb-2 grid grid-cols-2 text-sm font-medium text-muted" dir="ltr">
          <span>{t.t(`Loops.speedUsualLabel`)}</span>
          <span class="text-primary">{t.t(`Loops.speedSeedLabel`)}</span>
        </p>
      )}
      <WindowFrame variant="plain" caption={caption ? shortcutKeys(t.t(keys.caption)) : undefined}>
        <LoopClip
          poster={{
            src: `/video/${loop}-loop-dark-${LOOP_SIZE.width}.webp`,
            srcset: loopPosterSrcset(loop),
            sizes,
            width: LOOP_SIZE.width,
            height: LOOP_SIZE.height,
          }}
          sources={loopSources(loop)}
          name={t.t(keys.name)}
          title={t.t(keys.title)}
          pauseLabel={t.t(`LoopVideo.pauseLabel`)}
          playLabel={t.t(`LoopVideo.playLabel`)}
          buttonPlacement="below"
        />
      </WindowFrame>
    </div>
  )
}
