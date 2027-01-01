import type { JSX } from "preact"
import {
  YouTubeVideo as BaseYouTubeVideo,
  type YouTubeVideoProps,
} from "@spy4x/preact-ui/youtube-video"

/**
 * A blog post's published YouTube video: a click-to-load poster hosted by this site that swaps in
 * the `youtube-nocookie.com` iframe only after the reader presses play.
 */
export function YouTubeVideo(props: YouTubeVideoProps): JSX.Element {
  return <BaseYouTubeVideo {...props} />
}
