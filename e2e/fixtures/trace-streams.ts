import { setDefaultHighWaterMark } from "node:stream"

// Playwright 1.57 opens all trace entries before piping them into the final archive.
// At the default 64 KiB, a paused ZIP stream can stall the merge until test teardown
// times out. Leave room for the multi-megabyte network log of a development page load.
export function configureTraceStreams() {
  if (Deno.env.get("TEST_WORKER_INDEX") !== undefined) {
    setDefaultHighWaterMark(false, 8 * 1024 * 1024)
  }
}
