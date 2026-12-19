import { expect } from "@std/expect"
import { it } from "@std/testing/bdd"
import { fromFileUrl } from "@std/path"

const read = (file: string) => Deno.readTextFile(fromFileUrl(new URL(file, import.meta.url)))

it(`never makes a Lighthouse server listen on a fixed port, so two runs on one host never collide`, async () => {
  const fixed = /(--port|blog-api\.ts|listen|proxy_pass|API_URL=)[^\n]*\b484\d\d\b/
  expect(await read(`./run.sh`)).not.toMatch(fixed)
  expect(await read(`./nginx.conf`)).not.toMatch(fixed)
})
