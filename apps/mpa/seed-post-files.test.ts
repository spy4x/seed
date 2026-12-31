import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { stub } from "@std/testing/mock"
import { seedPostFiles } from "./seed-post-files.ts"

const MISSING = new URL(`./testdata/deleted/`, import.meta.url)
const PRESENT = new URL(`./testdata/video/`, import.meta.url)

const request = (name: string) => new Request(`https://example.com/blog/covers/${name}`)

describe(`seedPostFiles`, () => {
  it(`serves no name from a missing folder, answering 404 with one warning`, async () => {
    using warn = stub(console, `warn`)
    const loading = seedPostFiles(MISSING, `svg`)
    await expect(loading.then((files) => files.names, String)).resolves.toEqual(new Set())
    const files = await loading
    await expect(files.serve(request(`x.svg`), `x.svg`)).rejects.toMatchObject({ status: 404 })
    await expect(files.serve(request(`y.svg`), `y.svg`)).rejects.toMatchObject({ status: 404 })
    expect(warn.calls.map((call) => call.args[0])).toEqual([
      expect.stringMatching(/testdata\/deleted\/ is missing: its pictures answer 404$/),
    ])
  })

  it(`serves a file of a present folder without a warning`, async () => {
    using warn = stub(console, `warn`)
    const files = await seedPostFiles(PRESENT, `webm`)
    const response = await files.serve(request(`clip.webm`), `clip.webm`)
    expect(response.status).toBe(200)
    expect(await response.text()).toBe(`not a real video\n`)
    expect(warn.calls).toEqual([])
  })
})
