import { expect } from "@std/expect"
import { it } from "@std/testing/bdd"
import { fromFileUrl } from "@std/path"

const read = (file: string) => Deno.readTextFile(fromFileUrl(new URL(file, import.meta.url)))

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
