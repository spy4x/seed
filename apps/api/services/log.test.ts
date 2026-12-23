import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { Hono } from "hono"
import { contextStorage } from "hono/context-storage"
import { requestId } from "hono/request-id"
import type { APIContext } from "../_types.ts"
import { consoleLog, log, logger } from "./log.ts"

/** Runs `work` and returns every line written to `console.log` and `console.error`, parsed. */
async function capture(work: () => void | Promise<void>): Promise<Record<string, unknown>[]> {
  const lines: Record<string, unknown>[] = []
  const originals = [console.log, console.error]
  console.log = console.error = (line: string) => void lines.push(JSON.parse(line))
  try {
    await work()
  } finally {
    ;[console.log, console.error] = originals
  }
  return lines
}

describe("the log() adapter", () => {
  it("writes a plain string as an info line with no extra field", async () => {
    const [line] = await capture(() => log("started"))
    expect(line).toMatchObject({ level: "info", msg: "started", service: "api" })
    expect(line).not.toHaveProperty("data")
    expect(line).not.toHaveProperty("error")
  })

  it("writes an `error: ` prefix as an error line and puts the Error in `error`", async () => {
    const [line] = await capture(() => log("error: cannot save", new Error("disk")))
    expect(line).toMatchObject({ level: "error", msg: "cannot save" })
    expect((line.error as { message: string }).message).toBe("disk")
  })

  it("writes a `warn: ` prefix as a warn line and puts a plain object in `data`", async () => {
    const [line] = await capture(() => log("warn: slow", { ms: 5 }))
    expect(line).toMatchObject({ level: "warn", msg: "slow", data: { ms: 5 } })
  })

  it("puts several values in `data` as a list", async () => {
    const [line] = await capture(() => log("pair", 1, `two`))
    expect(line).toMatchObject({ level: "info", msg: "pair", data: [1, `two`] })
  })

  it("writes a bare Error with an empty message and the Error in `error`", async () => {
    const [line] = await capture(() => log(new Error("boom")))
    expect(line).toMatchObject({ level: "info", msg: `` })
    expect((line.error as { message: string }).message).toBe("boom")
  })

  it("writes a line outside any request without a request id and without throwing", async () => {
    const [line] = await capture(() => log("startup"))
    expect(line).not.toHaveProperty("requestId")
    expect(line).not.toHaveProperty("route")
  })
})

describe("consoleLog", () => {
  it("writes `error` with a text detail as one error line with the detail in `data`", async () => {
    const [line] = await capture(() => consoleLog.error("cannot save:", "connection refused"))
    expect(line).toMatchObject({ level: "error", msg: "cannot save:", data: "connection refused" })
    expect(line).not.toHaveProperty("0")
  })

  it("writes `warn` and `info` at their own level, even for a message starting with `error: `", async () => {
    const lines = await capture(() => {
      consoleLog.warn("budget spent")
      consoleLog.info("error: not a prefix here")
    })
    expect(lines).toMatchObject([
      { level: "warn", msg: "budget spent" },
      { level: "info", msg: "error: not a prefix here" },
    ])
  })
})

describe("the logger inside a request", () => {
  it("adds the request id, user, group, method and matched route to every line", async () => {
    const app = new Hono<APIContext>()
      .use(contextStorage(), requestId({ generator: () => "req-1" }))
      .use((c, next) => {
        c.set("auth", { user: { id: "user-1" } } as unknown as APIContext["Variables"]["auth"])
        return next()
      })
      .get("/groups/:groupId", (c) => {
        log("inside")
        return c.text("ok")
      })

    const [line] = await capture(async () => {
      await app.request("/groups/group-1")
    })

    expect(line).toMatchObject({
      msg: "inside",
      requestId: "req-1",
      userId: "user-1",
      groupId: "group-1",
      method: "GET",
      route: "/groups/:groupId",
    })
  })

  it("leaves the user and group out for a request without a session or a group", async () => {
    const app = new Hono<APIContext>()
      .use(contextStorage(), requestId({ generator: () => "req-2" }))
      .use((c, next) => {
        c.set("auth", null)
        return next()
      })
      .get("/ping", (c) => {
        logger.info("pong")
        return c.text("ok")
      })

    const [line] = await capture(async () => {
      await app.request("/ping")
    })

    expect(line.requestId).toBe("req-2")
    expect(line).not.toHaveProperty("userId")
    expect(line).not.toHaveProperty("groupId")
  })
})
