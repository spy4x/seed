import { readFile } from "node:fs/promises"
import { expect, it } from "vitest"
import { fromFileUrl } from "@std/path"

const read = (file: string) => readFile(fromFileUrl(new URL(file, import.meta.url)), `utf8`)

it(`gives every Lighthouse server a free port, so two runs on one host never collide`, async () => {
  const fixed = /(--port|blog-api\.ts|listen|proxy_pass|API_URL=)[^\n]*\b484\d\d\b/
  const script = await read(`./run.sh`)
  const nginx = await read(`./nginx.conf`)
  expect(script).not.toMatch(fixed)
  expect(nginx).not.toMatch(fixed)
  expect(nginx).toContain(`listen 127.0.0.1:@NGINX_PORT@;`)
  expect(nginx).toContain(`proxy_pass http://127.0.0.1:@MPA_PORT@;`)
  // lighthouserc.json's 48411 is only a template: every run measures its own nginx.
  expect(script).toContain(`s#http://127.0.0.1:48411#http://127.0.0.1:$NGINX_PORT#g`)
})

it(`measures the quick page set on a pull request, so it never falls back to the full run`, async () => {
  const script = await read(`./run.sh`)
  const quick = script.match(/if \[ "\$PAGES" = quick \]; then\n([\s\S]*?)\nfi\n/)?.[1] ?? ``
  expect(quick).toMatch(/"\$HERE\/quick\.ts" \\\n\s+"\$CONFIG" "\$SCRATCH\/lighthouserc\.json"/)
  expect(quick).toContain(`CONFIG="$SCRATCH/lighthouserc.json"`)
  // measure.ts gets that config, and the pinned command it appends `--config` to.
  expect(script).toContain(
    `"$HERE/measure.ts" "$CONFIG" "$SCRATCH/lhci" "$ROOT/.lighthouseci" -- \\\n` +
      `  deno run -A --no-config --no-lock --node-modules-dir=auto npm:@lhci/cli@0.15.1 autorun\n`,
  )
  const ci = await read(`../../../.woodpecker/ci-browser.yml`)
  expect(ci).toContain(`pull_request | pull_request_metadata) export LIGHTHOUSE_PAGES=quick ;;`)
})
