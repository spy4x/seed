import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { App, asset, setStaticFiles } from "@spy4x/preact-server"
import {
  indexNowKeyMiddleware,
  staticFilesMiddleware,
  UNVERSIONED_FILE_CACHE,
} from "./middleware.ts"
import type { State } from "./utils.ts"

const origin = "https://app.example.com"
const info = {
  remoteAddr: { transport: "tcp", hostname: "192.0.2.7", port: 4000 },
  completed: Promise.resolve(),
} as Deno.ServeHandlerInfo<Deno.NetAddr>

describe("staticFilesMiddleware", () => {
  /** An app in production mode whose build holds one static file, `/shots/home.webp`. */
  function staticApp() {
    setStaticFiles({
      root: ".",
      files: {
        "/shots/home.webp": { filePath: "home.webp", hash: "home", contentType: "image/webp" },
      },
      fs: {
        open: (path) =>
          Promise.resolve(
            path === "./home.webp"
              ? { size: 4, body: new Blob([new Uint8Array(4)]).stream(), close: () => {} }
              : null,
          ),
      },
    })
    const app = new App<State>().use(staticFilesMiddleware())
    return app.handler()
  }

  it("sends a file whose address carries the build id as immutable for a year", async () => {
    const response = await staticApp()(
      new Request(`${origin}${asset("/shots/home.webp")}`),
      info,
    )

    expect(response.status).toBe(200)
    expect(response.headers.get("cache-control")).toBe("public, max-age=31536000, immutable")
  })

  it("sends a file whose address has no build id for an hour, never as immutable", async () => {
    const response = await staticApp()(
      new Request(`${origin}/shots/home.webp`),
      info,
    )

    expect(response.status).toBe(200)
    expect(response.headers.get("cache-control")).toBe(UNVERSIONED_FILE_CACHE)
    expect(UNVERSIONED_FILE_CACHE).toBe("public, max-age=3600")
  })
})

describe("indexNowKeyMiddleware", () => {
  const SAMPLE_ID = "0123abcd-ef45"
  function keyApp(indexNowKey?: string) {
    return new App<State>()
      .use(indexNowKeyMiddleware({ indexNowKey }))
      .get("/*", () => new Response("not found", { status: 404 }))
      .handler()
  }

  it("serves the key as plain text at /<key>.txt, as IndexNow asks", async () => {
    const response = await keyApp(SAMPLE_ID)(new Request(`${origin}/${SAMPLE_ID}.txt`), info)

    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toBe("text/plain; charset=utf-8")
    expect(await response.text()).toBe(SAMPLE_ID)
  })

  it("serves no key file without a key, and nothing at any other address", async () => {
    for (
      const [app, path] of [[keyApp(), `/${SAMPLE_ID}.txt`], [keyApp(), "/undefined.txt"], [
        keyApp(SAMPLE_ID),
        "/other.txt",
      ]] as const
    ) {
      const response = await app(new Request(`${origin}${path}`), info)
      expect(response.status, path).toBe(404)
      await response.body?.cancel()
    }
  })
})
