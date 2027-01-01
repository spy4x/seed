# The demo's video and Short

`demo-video.mp4` and `demo-short.mp4` are the video and Short that the demo reset gives the post
`welcome-to-the-seed-blog` (`apps/worker/demo/videos.ts`, [docs/demo.md](../../../../../docs/demo.md)).
Each is H.264 with no audio and stays under 400 KiB. Remake them from the website's loops, from the
repository root:

```sh
ffmpeg -i apps/mpa/media/video/realtime-loop-dark.mp4 -vf scale=960:-2 -an -c:v libx264 \
  -crf 28 -preset slower -pix_fmt yuv420p -movflags +faststart \
  libs/server/blog/seed-posts/videos/demo-video.mp4
ffmpeg -i apps/mpa/media/video/shortcuts-loop-dark.mp4 -an \
  -vf "scale=540:-2,pad=540:960:(ow-iw)/2:(oh-ih)/2:color=0x050508" \
  -c:v libx264 -crf 28 -preset slower -pix_fmt yuv420p -movflags +faststart \
  libs/server/blog/seed-posts/videos/demo-short.mp4
```
