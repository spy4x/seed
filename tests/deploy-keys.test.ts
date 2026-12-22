/// <reference lib="deno.ns" />
import { expect } from "@std/expect"

Deno.test("only deploy merges SSH keys, once, and setup stops on a wrong uid or read error", async () => {
  const guide = await Deno.readTextFile("docs/deploy.md")
  const setup = guide.match(/\{ id deploy[^]*?(?=usermod -aG docker deploy)/)?.[0]
  if (!setup) throw new Error("Could not find the deploy user setup in docs/deploy.md")
  const dir = await Deno.makeTempDir({ dir: "tests" })
  try {
    // Only the simulated deploy shell sees the destination as its home.
    const run = (uid = 1000) =>
      new Deno.Command("sh", {
        cwd: dir,
        args: [
          "-c",
          `
          HOME=$PWD/root
          id() { echo ${uid}; }
          adduser() { exit 2; }
          chown() { exit 2; }
          runuser() {
            [ "$1 $2 $3" = "-u deploy --" ] || exit 2
            shift 3
            HOME=$PWD/deploy "$@"
          }
          ${setup.replaceAll("~deploy", "$PWD/outer")} true
        `,
        ],
      }).output()
    const source = `${dir}/root/.ssh/authorized_keys`
    const ssh = `${dir}/deploy/.ssh`
    const keys = `${ssh}/authorized_keys`
    await Deno.mkdir(`${dir}/root/.ssh`, { recursive: true })
    await Deno.mkdir(ssh, { recursive: true })
    await Deno.writeTextFile(source, "new\n")
    await Deno.writeTextFile(keys, "old")
    // A newline repair before runuser would append to this file as root.
    await Deno.mkdir(`${dir}/outer/.ssh`, { recursive: true })
    const sentinel = `${dir}/outer/.ssh/authorized_keys`
    await Deno.writeTextFile(sentinel, "x")
    const mismatch = await run(1001)
    expect(mismatch.success).toBe(false)
    expect(new TextDecoder().decode(mismatch.stderr)).toContain("deploy has uid 1001")
    expect(await Deno.readTextFile(keys)).toBe("old")
    for (const initial of ["old", "old\n", ""]) {
      await Deno.writeTextFile(keys, initial)
      for (let i = 0; i < 2; i++) {
        const result = await run()
        expect(await Deno.readTextFile(sentinel)).toBe("x")
        expect(result.success, new TextDecoder().decode(result.stderr)).toBe(true)
        expect(await Deno.readTextFile(keys)).toBe(initial ? "old\nnew\n" : "new\n")
      }
    }
    expect((await Deno.stat(ssh)).mode! & 0o777).toBe(0o700)
    expect((await Deno.stat(keys)).mode! & 0o777).toBe(0o600)
    await Deno.remove(source)
    await Deno.mkdir(source)
    expect((await run()).success).toBe(false)
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
})
