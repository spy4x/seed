// Seed's own site: see docs/start-a-product.md
import { expect } from "@std/expect"
import { ensureGeist, waitForShot, withPeople } from "./capture-run.ts"

const pins = {
  archive:
    "sRU36Ok1DOcSWqYvA3z8E7szGJ0jPd3ewR+Oo3NRdlDSb053ZXua6gAZX/g3UdaiFCZ0yyF+PzssiRO+IXhDRA==",
  files: {
    sans:
      "C7G8SUrIB6HkpoYQjPciP7SL+glWmAQL1SPcOkRFlSd+ZzUl7Rb2uDBobeI/qQlOe3amAz3Bo3/5VVM9ThQM9w==",
    mono:
      "5q23M4NHpKloWt799urc0lB61FPyPblECioOGlxONMeeeNSa+aKCQThSQzzHxCEdgJgnDjKPGtM1rr1vlcTtNQ==",
  },
}
const bytes = (s: string) => new TextEncoder().encode(s)

function cache(
  files: Record<string, string>,
  response = new Response("archive"),
  fresh = { sans: "sans", mono: "mono" },
) {
  const calls: string[] = []
  const run = () =>
    ensureGeist(
      pins,
      (name) => Promise.resolve(name in files ? bytes(files[name]) : undefined),
      () => {
        calls.push("download")
        return Promise.resolve(response)
      },
      (archive) => {
        calls.push(new TextDecoder().decode(archive))
        Object.assign(files, fresh)
        return Promise.resolve()
      },
    )
  return { run, calls }
}

Deno.test("two verified fonts work offline", async () => {
  const { run, calls } = cache({ sans: "sans", mono: "mono" })
  await run()
  expect(calls).toEqual([])
})

for (const name of ["sans", "mono"]) {
  for (const state of ["missing", "corrupt"]) {
    Deno.test(`repairs a ${state} ${name} from the verified archive`, async () => {
      const files: Record<string, string> = { sans: "sans", mono: "mono" }
      if (state === "missing") delete files[name]
      else files[name] = "wrong"
      const { run, calls } = cache(files)
      await run()
      expect(calls).toEqual(["download", "archive"])
      expect(files[name]).toBe(name)
    })
  }
  Deno.test(`rejects a bad fresh ${name}`, async () => {
    const { run } = cache({}, undefined, { sans: "sans", mono: "mono", [name]: "wrong" })
    await expect(run()).rejects.toThrow(name)
  })
}
for (
  const [response, message] of [[new Response("archive", { status: 503 }), "503"], [
    new Response("wrong"),
    "integrity",
  ]] as const
) {
  Deno.test(`does not unpack after ${message} failure`, async () => {
    const { run, calls } = cache({}, response)
    await expect(run()).rejects.toThrow(message)
    expect(calls).toEqual(["download"])
  })
}

for (const state of ["data-ready", "data-error", "pending"]) {
  Deno.test(`preview ${state} reports its own outcome`, async () => {
    const result = waitForShot((selector) => ({
      getAttribute(attribute, options) {
        if (!selector.includes(`[${state}]`)) {
          if (!options?.timeout || !Number.isFinite(options.timeout)) throw new Error("unbounded")
          throw new Error("timeout")
        }
        return Promise.resolve(attribute === state ? "/missing.webp" : null)
      },
    }))
    if (state === "data-ready") await result
    else await expect(result).rejects.toThrow(state === "data-error" ? "/missing.webp" : "timeout")
  })
}

for (const work of ["success", "seed", "capture", "recorded"]) {
  for (const fails of [true, false]) {
    Deno.test(`${work} with ${fails ? "failed" : "successful"} final cleanup keeps the first failure`, async () => {
      const calls: string[] = []
      const failures: string[] = []
      const result = withPeople(() => {
        calls.push("cleanup")
        if (fails && calls.length > 1) throw new Error("cleanup")
        return Promise.resolve()
      }, () => {
        calls.push("seed")
        if (work === "seed") throw new Error("seed")
        calls.push("capture")
        if (work === "capture") throw new Error("capture")
        if (work === "recorded") failures.push("recorded")
        return Promise.resolve()
      }, failures)
      if (work === "success") {
        if (fails) await expect(result).rejects.toThrow("cleanup")
        else await result
      } else if (work === "recorded" && !fails) {
        await result
        expect(failures).toEqual(["recorded"])
      } else {
        await expect(result).rejects.toThrow(fails ? new RegExp(work + ".*cleanup") : work)
      }
      expect(calls).toEqual(
        work === "seed"
          ? ["cleanup", "seed", "cleanup"]
          : ["cleanup", "seed", "capture", "cleanup"],
      )
    })
  }
}
Deno.test("initial cleanup failure aborts before seeding", async () => {
  const calls: string[] = []
  await expect(withPeople(() => {
    calls.push("cleanup")
    throw new Error("initial")
  }, () => {
    calls.push("seed")
    return Promise.resolve()
  }, [])).rejects.toThrow("initial")
  expect(calls).toEqual(["cleanup"])
})
