/// <reference lib="deno.ns" />
import { expect } from "@std/expect"

// Only this reviewed literal may reach sh. Markdown is data.
const setup =
  `{ id deploy >/dev/null 2>&1 || adduser --uid 1000 --disabled-password --gecos '' deploy; } &&
   { [ "$(id -u deploy)" = 1000 ] ||
       { echo "deploy has uid $(id -u deploy), expected 1000" >&2; false; }; } &&
   runuser -u deploy -- sh -c '
     set -e
     umask 077
     mkdir -p "$HOME/.ssh"
     cd "$HOME/.ssh"
     chmod 700 .
     touch authorized_keys
     chmod 600 authorized_keys
     last=$(tail -c1 authorized_keys)
     [ -z "$last" ] || echo >> authorized_keys
     { grep -vxFf authorized_keys || [ $? -eq 1 ]; } >> authorized_keys
   ' < ~/.ssh/authorized_keys &&`

function assertReviewedSetup(guide: string) {
  const start = guide.indexOf("{ id deploy")
  if (start < 0 || !guide.startsWith(`${setup}\n   usermod -aG docker deploy`, start)) {
    throw new Error("Review the deploy setup in docs/deploy.md and sync tests/deploy-keys.test.ts")
  }
}

Deno.test("reject a changed or missing deploy setup before starting the shell", async () => {
  const guide = await Deno.readTextFile("docs/deploy.md")
  expect(() => assertReviewedSetup(guide.replace("runuser -u deploy", "true && runuser -u deploy")))
    .toThrow("docs/deploy.md")
  expect(() => assertReviewedSetup("")).toThrow("docs/deploy.md")
})

Deno.test("only deploy merges SSH keys, once, and setup stops on a wrong uid or read error", async () => {
  assertReviewedSetup(await Deno.readTextFile("docs/deploy.md"))
  const dir = await Deno.makeTempDir({ dir: "tests", prefix: ".scratch-deploy-keys-" })
  try {
    // Only the simulated deploy shell sees the destination as its home.
    const run = (uid = 1000) =>
      new Deno.Command("sh", {
        cwd: dir,
        clearEnv: true,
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
