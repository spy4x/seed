/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { stub } from "@std/testing/mock"
import { encryptEnvFiles, generateAgeKey } from "@spy4x/server/env-age64"
import { ALLOW_DIRTY_FLAG, prepareDeploy } from "./deploy.ts"
import { refuseOutdatedEnv } from "./env-age.ts"

const ENV_FILE = `infra/envs/.env.prod`
const OLDER = new Date(`2026-01-01T00:00:00Z`)
const NEWER = new Date(`2026-01-02T00:00:00Z`)

interface Fixture {
  dir: string
  /** Writes the plain env file. */
  write(content: string, envFile?: string): Promise<void>
  /** Sets the modification times of the plain file and its `.age` file. */
  date(plain: Date, age: Date, envFile?: string): Promise<void>
}

/**
 * Runs `body` in a throwaway checkout under `tests/`, holding a real key and, encrypted with it,
 * the env file `content`, the `.age` file newer than the plain one.
 */
async function withEncryptedEnv(
  content: string,
  body: (fixture: Fixture) => Promise<void>,
  envFile = ENV_FILE,
): Promise<void> {
  const dir = await Deno.makeTempDir({ dir: `tests`, prefix: `.scratch-env-age-` })
  const fixture: Fixture = {
    dir,
    write: (next, file = envFile) => Deno.writeTextFile(`${dir}/${file}`, next),
    async date(plain, age, file = envFile) {
      await Deno.utime(`${dir}/${file}`, plain, plain)
      await Deno.utime(`${dir}/${file}.age`, age, age)
    },
  }
  try {
    await Deno.mkdir(`${dir}/infra/envs`, { recursive: true })
    await generateAgeKey(dir)
    await fixture.write(content)
    await encryptEnvFiles(dir)
    await fixture.date(OLDER, NEWER)
    await body(fixture)
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
}

/** The message `refuseOutdatedEnv` stops with. */
async function refusal(dir: string, envFile = ENV_FILE): Promise<string> {
  let message = `the deploy went on`
  try {
    await refuseOutdatedEnv(envFile, dir)
  } catch (err) {
    message = (err as Error).message
  }
  return message
}

Deno.test("an env file without an .age file goes on", async () => {
  await withEncryptedEnv(`A=one\n`, async ({ dir }) => {
    await Deno.remove(`${dir}/${ENV_FILE}.age`)
    await refuseOutdatedEnv(ENV_FILE, dir)
  })
})

Deno.test("a missing env file is left to the planning to report", async () => {
  await withEncryptedEnv(`A=one\n`, async ({ dir }) => {
    await Deno.remove(`${dir}/${ENV_FILE}`)
    await refuseOutdatedEnv(ENV_FILE, dir)
  })
})

Deno.test("an .age file as old as the env file or older goes on without the key", async () => {
  await withEncryptedEnv(`A=one\n`, async ({ dir, write, date }) => {
    await write(`A=two\n`)
    await Deno.remove(`${dir}/.age/key.txt`)
    using warning = stub(console, "warn")
    await date(NEWER, OLDER)
    await refuseOutdatedEnv(ENV_FILE, dir)
    await date(NEWER, NEWER)
    await refuseOutdatedEnv(ENV_FILE, dir)
    expect(warning.calls).toHaveLength(0)
  })
})

Deno.test("a newer .age file with the same values goes on, whatever the quotes and comments", async () => {
  await withEncryptedEnv(`A="one two"\nB=three # note\n`, async ({ dir, write, date }) => {
    await refuseOutdatedEnv(ENV_FILE, dir)
    await write(`# a comment\nB='three'\n\nexport A=one two\n`)
    await date(OLDER, NEWER)
    await refuseOutdatedEnv(ENV_FILE, dir)
  })
})

Deno.test("a newer .age file with other values stops, naming them sorted and no value", async () => {
  const before = `ZED=old-zed\nSAME=kept-value\nALPHA=old-alpha\n`
  await withEncryptedEnv(before, async ({ dir, write, date }) => {
    await write(`ZED=new-zed\nSAME=kept-value\nALPHA=new-alpha\n`)
    await date(OLDER, NEWER)
    const message = await refusal(dir)
    expect(message).toContain(`${ENV_FILE}.age is newer than ${ENV_FILE}`)
    expect(message).toContain(`differ in ALPHA, ZED.`)
    expect(message).toContain(`deno task env:decrypt`)
    expect(message).toContain(`never encrypted`)
    expect(message).not.toMatch(/old-|new-|kept-value|SAME/)
  })
})

Deno.test("a newer .age file with a name only one side has stops and names it", async () => {
  await withEncryptedEnv(`A=one\nREMOVED=\n`, async ({ dir, write, date }) => {
    await write(`A=one\nADDED=\n`)
    await date(OLDER, NEWER)
    expect(await refusal(dir)).toContain(`differ in ADDED, REMOVED.`)
  })
})

Deno.test("a self-hosted upgrade without a key warns and continues with local settings", async () => {
  await withEncryptedEnv(`A=private-value\n`, async ({ dir }) => {
    await Deno.remove(`${dir}/.age/key.txt`)
    using warning = stub(console, "warn")
    await refuseOutdatedEnv(ENV_FILE, dir)
    expect(warning.calls.map(({ args }) => args)).toEqual([
      [`No age key found. Using local ${ENV_FILE} without comparing it to the newer ${ENV_FILE}.age.`],
    ])
  })
})

Deno.test("a newer .age file stops the deploy when the key is wrong", async () => {
  await withEncryptedEnv(`A=one\n`, async ({ dir }) => {
    await Deno.remove(`${dir}/.age/key.txt`)
    await generateAgeKey(dir)
    expect(await refusal(dir)).toContain(`cannot compare them: no identity matched`)
  })
})

Deno.test("a malformed key stops the deploy", async () => {
  await withEncryptedEnv(`A=one\n`, async ({ dir, write }) => {
    await write(`invalid-key`, `.age/key.txt`)
    expect(await refusal(dir)).toContain(`cannot compare them: `)
  })
})

Deno.test("an unreadable key stops the deploy", async () => {
  await withEncryptedEnv(`A=one\n`, async ({ dir }) => {
    await Deno.remove(`${dir}/.age/key.txt`)
    await Deno.mkdir(`${dir}/.age/key.txt`)
    expect(await refusal(dir)).toContain(`cannot compare them: `)
  })
})

Deno.test("a newer .age file that is damaged stops the deploy", async () => {
  await withEncryptedEnv(`A=one\n`, async ({ dir, write, date }) => {
    await write(`A=age64:bm90IGFuIGFnZSBmaWxl\n`, `${ENV_FILE}.age`)
    await date(OLDER, NEWER)
    const message = await refusal(dir)
    expect(message).toContain(`cannot compare them: `)
    expect(message).toContain(`deno task env:decrypt`)
  })
})

Deno.test("another env file is compared with its own .age file", async () => {
  const staging = `infra/envs/.env.staging`
  await withEncryptedEnv(`A=one\n`, async ({ dir, write, date }) => {
    await write(`A=two\n`)
    await date(OLDER, NEWER)
    expect(await refusal(dir, staging)).toContain(`${staging}.age is newer than ${staging}`)
  }, staging)
})

Deno.test("the deploy's entry point refuses an outdated env file, with --allow-dirty too", async () => {
  await withEncryptedEnv(`A=one\n`, async ({ dir, write, date }) => {
    await write(`A=two\n`)
    await date(OLDER, NEWER)
    await Deno.writeTextFile(`${dir}/deno.jsonc`, `{}`)
    const read = () => Promise.resolve({})
    await expect(prepareDeploy([ALLOW_DIRTY_FLAG, ENV_FILE], read, dir)).rejects.toThrow(
      `${ENV_FILE}.age is newer than ${ENV_FILE}`,
    )
  })
})
