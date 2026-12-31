/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import {
  checkGuards,
  readProdDbName,
  ResetRefusedError,
  type ResetSteps,
  restartServices,
  runReset,
} from "./db-reset.ts"
import { parseEnvValues } from "./env-file.ts"

const DEV = {
  ENV: "dev",
  DB_HOST: "127.0.0.1",
  DB_PORT: "5432",
  DB_NAME: "dev_db",
  DB_USER: "dev_user",
  DB_PASS: "dev_pass",
  AUTH_PEPPER: "p".repeat(32),
  SEED_PASSWORD: "12345678",
}
const PROD_FILE = `# fixture\nDB_NAME=fixture_prod_db # note\nDB_HOST=db\n`

function steps(answer: boolean): ResetSteps & { calls: string[] } {
  const calls: string[] = []
  return {
    calls,
    announce: () => {},
    confirm: (target) => {
      calls.push(`confirm ${target}`)
      return answer
    },
    recreate: () => Promise.resolve(void calls.push("recreate")),
    migrate: () => Promise.resolve(void calls.push("migrate")),
    seed: () => Promise.resolve(void calls.push("seed")),
    restart: () => Promise.resolve(void calls.push("restart")),
  }
}

Deno.test("refuses to reset when ENV is prod, before any step runs", async () => {
  const s = steps(true)
  await expect(runReset({ ...DEV, ENV: "prod" }, PROD_FILE, { yes: true }, s)).rejects.toThrow(
    new ResetRefusedError("ENV must be dev"),
  )
  expect(s.calls).toEqual([])
})

Deno.test("refuses before any step runs when the seed would refuse its variables", async () => {
  for (const [name, value] of [["AUTH_PEPPER", undefined], ["SEED_PASSWORD", "short"]] as const) {
    const s = steps(true)
    await expect(runReset({ ...DEV, [name]: value }, PROD_FILE, { yes: true }, s)).rejects.toThrow(
      new RegExp(name),
    )
    expect(s.calls).toEqual([])
  }
})

Deno.test("refuses to reset when ENV is unset", () => {
  expect(() => checkGuards({ ...DEV, ENV: undefined }, undefined)).toThrow(/ENV must be dev/)
})

Deno.test("refuses to reset a remote database host without naming it", () => {
  for (const host of ["db.example.com", "192.0.2.10", "", undefined]) {
    const run = () => checkGuards({ ...DEV, DB_HOST: host }, undefined)
    expect(run).toThrow(ResetRefusedError)
    expect(run).toThrow(/not local/)
    try {
      run()
    } catch (error) {
      expect((error as Error).message).not.toContain("example.com")
    }
  }
})

Deno.test("accepts localhost, 127.0.0.1 and the db service name", () => {
  for (const host of ["localhost", "127.0.0.1", "db"]) {
    expect(() => checkGuards({ ...DEV, DB_HOST: host }, undefined)).not.toThrow()
  }
})

Deno.test("refuses a database name that appears in .env.prod, without printing it", async () => {
  const s = steps(true)
  const env = { ...DEV, DB_NAME: "fixture_prod_db" }
  let message = ""
  try {
    await runReset(env, PROD_FILE, { yes: true }, s)
  } catch (error) {
    message = (error as Error).message
  }
  expect(message).toBe("the database name matches production")
  expect(message).not.toContain("fixture_prod_db")
  expect(s.calls).toEqual([])
})

Deno.test("resets the database .env.example names while production's is app", async () => {
  const example = parseEnvValues(
    await Deno.readTextFile(new URL("../envs/.env.example", import.meta.url)),
    ".env.example",
  )
  const env = {
    ...example,
    DB_HOST: "127.0.0.1",
    AUTH_PEPPER: DEV.AUTH_PEPPER,
    SEED_PASSWORD: DEV.SEED_PASSWORD,
  }
  const s = steps(true)
  expect(await runReset(env, "DB_NAME=app\n", { yes: true }, s)).toBe(true)
  expect(s.calls).toEqual(["recreate", "migrate", "seed", "restart"])
})

Deno.test("refuses when DB_NAME is not set", () => {
  expect(() => checkGuards({ ...DEV, DB_NAME: undefined }, undefined)).toThrow(/DB_NAME/)
})

Deno.test("refuses before any step runs when DB_PORT is not a port number", async () => {
  for (const port of [undefined, "", "abc", "0", "65536", "5432x"]) {
    const s = steps(true)
    await expect(runReset({ ...DEV, DB_PORT: port }, PROD_FILE, { yes: true }, s)).rejects.toThrow(
      new ResetRefusedError("DB_PORT must be set to a port number"),
    )
    expect(s.calls).toEqual([])
  }
})

Deno.test("refuses before any step runs when DB_USER is not set", async () => {
  for (const user of [undefined, ""]) {
    const s = steps(true)
    await expect(runReset({ ...DEV, DB_USER: user }, PROD_FILE, { yes: true }, s)).rejects.toThrow(
      new ResetRefusedError("DB_USER is not set"),
    )
    expect(s.calls).toEqual([])
  }
})

Deno.test("refuses before any step runs when DB_PASS is not set", async () => {
  for (const pass of [undefined, ""]) {
    const s = steps(true)
    await expect(runReset({ ...DEV, DB_PASS: pass }, PROD_FILE, { yes: true }, s)).rejects.toThrow(
      new ResetRefusedError("DB_PASS is not set"),
    )
    expect(s.calls).toEqual([])
  }
})

Deno.test("refuses when .env.prod is missing, unless the check is skipped", async () => {
  const s = steps(true)
  await expect(runReset(DEV, undefined, { yes: true }, s)).rejects.toThrow(
    /no production file to compare against/,
  )
  expect(s.calls).toEqual([])
  expect(await runReset(DEV, undefined, { yes: true, skipProdCheck: true }, s)).toBe(true)
})

Deno.test("refuses when .env.prod has no usable DB_NAME", () => {
  expect(() => readProdDbName("OTHER=1\n")).toThrow(/missing or empty/)
  expect(() => readProdDbName("DB_NAME=\n")).toThrow(/missing or empty/)
})

Deno.test("refuses a production DB_NAME with $ expansion without printing it", () => {
  const run = () => readProdDbName("DB_NAME=${DB_X:-fixture_victim}\n")
  expect(run).toThrow(/variable expansion/)
  try {
    run()
  } catch (error) {
    expect((error as Error).message).not.toContain("fixture_victim")
  }
})

Deno.test("reads a CRLF .env.prod without a stray carriage return", () => {
  expect(readProdDbName("DB_NAME=fixture_prod_db\r\nDB_HOST=db\r\n")).toBe("fixture_prod_db")
  expect(() => checkGuards({ ...DEV, DB_NAME: "fixture_prod_db" }, "fixture_prod_db")).toThrow()
})

Deno.test("names the missing production file in the target when the check is skipped", async () => {
  const targets: string[] = []
  const s = { ...steps(true), announce: (t: string) => void targets.push(t) }
  await runReset(DEV, undefined, { yes: true, skipProdCheck: true }, s)
  expect(targets).toEqual(["dev_db on 127.0.0.1:5432 (no production file to compare against)"])
})

Deno.test("reads DB_NAME from .env.prod the way Compose does", () => {
  expect(readProdDbName(PROD_FILE)).toBe("fixture_prod_db")
})

Deno.test("recreates, migrates, seeds and restarts the API and worker in order after confirmation", async () => {
  const s = steps(true)
  expect(await runReset(DEV, PROD_FILE, { yes: false }, s)).toBe(true)
  expect(s.calls).toEqual([
    "confirm dev_db on 127.0.0.1:5432",
    "recreate",
    "migrate",
    "seed",
    "restart",
  ])
})

Deno.test("restarts PgBouncer first, then the API and the worker", async () => {
  const ran: string[] = []
  await restartServices((task) => Promise.resolve(void ran.push(task)))
  expect(ran).toEqual(["compose restart pgbouncer api worker"])
})

Deno.test("only reports a restart that fails, the database being reset by then", async () => {
  const warnings: string[] = []
  const { warn } = console
  console.warn = (message: string) => void warnings.push(message)
  try {
    await restartServices(() => Promise.reject(new Error("no engine")))
  } finally {
    console.warn = warn
  }
  expect(warnings.join()).toContain("no engine")
})

Deno.test("changes nothing when the person declines", async () => {
  const s = steps(false)
  expect(await runReset(DEV, PROD_FILE, { yes: false }, s)).toBe(false)
  expect(s.calls).toEqual(["confirm dev_db on 127.0.0.1:5432"])
})

Deno.test("skips the question with --yes", async () => {
  const s = steps(false)
  expect(await runReset(DEV, PROD_FILE, { yes: true }, s)).toBe(true)
  expect(s.calls).toEqual(["recreate", "migrate", "seed", "restart"])
})

Deno.test("names a production file other than the default in the target", async () => {
  const targets: string[] = []
  const s = { ...steps(true), announce: (t: string) => void targets.push(t) }
  await runReset(DEV, PROD_FILE, { yes: true, prodPath: "./infra/envs/.env.example" }, s)
  expect(targets).toEqual(["dev_db on 127.0.0.1:5432 (production file: ./infra/envs/.env.example)"])
  await expect(runReset(DEV, undefined, { yes: true, prodPath: "./infra/envs/other" }, s)).rejects
    .toThrow("./infra/envs/other is missing")
})
