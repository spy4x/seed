import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { stub } from "@std/testing/mock"
import { videoFiles, type VideoFolder } from "./video-files.ts"

const PRESENT: VideoFolder = {
  name: `testdata/video/`,
  paths: [`./testdata/elsewhere/`, `./testdata/video/`],
}
const MISSING: VideoFolder = { name: `testdata/deleted/`, paths: [`./testdata/deleted/`] }
const FILES = { "clip.webm": PRESENT, "demo.webm": MISSING, "demo.mp4": MISSING }

const request = (name: string) => new Request(`https://example.com/video/${name}`)

describe(`videoFiles`, () => {
  it(`serves a file from the first of its folder's paths that exists`, async () => {
    const serve = videoFiles(FILES, import.meta.url)
    const response = await serve(request(`clip.webm`), `clip.webm`)
    expect(response?.status).toBe(200)
    expect(await response?.text()).toBe(`not a real video\n`)
  })

  it(`caches a served video for a week, then revalidates it`, async () => {
    const serve = videoFiles(FILES, import.meta.url)
    const response = await serve(request(`clip.webm`), `clip.webm`)
    expect(response?.headers.get(`cache-control`)).toBe(`public, max-age=604800, must-revalidate`)
    await response?.body?.cancel()
  })

  it(`answers 404, not an error, for a listed file missing from a present folder`, async () => {
    const serve = videoFiles({ ...FILES, "gone.webm": PRESENT }, import.meta.url)
    expect(await serve(request(`gone.webm`), `gone.webm`)).toBeUndefined()
  })

  it(`skips a path that is a file, since only a directory holds videos`, async () => {
    const folder: VideoFolder = {
      name: `testdata/video/`,
      paths: [`./video-files.ts`, `./testdata/video/`],
    }
    const serve = videoFiles({ "clip.webm": folder }, import.meta.url)
    const response = await serve(request(`clip.webm`), `clip.webm`)
    expect(response?.status).toBe(200)
    expect(await response?.text()).toBe(`not a real video\n`)
  })

  it(`answers 404 for the files of a missing folder, with one warning`, async () => {
    using warn = stub(console, `warn`)
    const serve = videoFiles(FILES, import.meta.url)
    expect(await serve(request(`demo.webm`), `demo.webm`)).toBeUndefined()
    expect(await serve(request(`demo.mp4`), `demo.mp4`)).toBeUndefined()
    expect(warn.calls.map((call) => call.args[0])).toEqual([
      `testdata/deleted/ is missing: its videos answer 404`,
    ])
    expect((await serve(request(`clip.webm`), `clip.webm`))?.status).toBe(200)
  })

  it(`answers 404 for a name it does not list, such as a path out of the folder`, async () => {
    const serve = videoFiles(FILES, import.meta.url)
    expect(await serve(request(`x`), `../video-files.ts`)).toBeUndefined()
    expect(await serve(request(`x`), `toString`)).toBeUndefined()
  })
})
