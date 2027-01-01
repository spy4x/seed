/// <reference lib="deno.ns" />
/**
 * Runs `tests/runtimes/smoke.sh` against fake `deno`, `node`, `curl`, `openssl` and `sleep`: a
 * failed run prints the whole log of the process that failed, a passing run prints no log, and
 * a failed database drop fails the run without hiding an earlier failure.
 */

import { expect } from "@std/expect"
import { fromFileUrl } from "@std/path"

const SCRIPT = fromFileUrl(new URL(`./runtimes/smoke.sh`, import.meta.url))
/** More than a `tail` of the log would keep. */
const LINES = 60

// Each fake reads its case from the environment. `$FAKE` is the folder of the run, and
// `$FAKE/current` names the process the script is waiting for.
const FAKES = {
  deno: `case "$*" in
  *"stack-database.ts create"*) [ "$FAIL_CREATE" = true ] && exit 23; echo template_runtimes_fake ;;
  *"stack-database.ts drop"*)
    echo "$DB_NAME \${!#}" >>"$FAKE/drops"
    echo "private drop output"
    echo "private drop error" >&2
    exit "$DROP_CODE" ;;
  "task vapid-key:create") echo '{}' >infra/configs/vapid.json ;;
  *"check.ts api"*) [ "$FAIL_CHECK" != api ] && echo worker >"$FAKE/current" ;;
  *"check.ts website"*)
    if [ -n "$SIGNAL" ]; then kill -s "$SIGNAL" "$PPID"; fi
    [ "$FAIL_CHECK" != website ] ;;
esac`,
  node: `case "$1" in
  */api.js) name=api ;;
  */worker.js) name=worker ;;
  *) name=website ;;
esac
echo $$ >"$FAKE/pid-$name"
for i in $(seq 1 ${LINES}); do echo "$name line $i"; done
if [ $name = worker ] && [ "$SILENT" != worker ] && [ "$EXITS" != worker ]; then
  echo "Worker started"
fi
: >"$FAKE/printed-$name"
[ "$EXITS" = $name ] || exec tail -f /dev/null`,
  openssl: `echo fake`,
  // Answers only once the log is written, so a failed check finds all of it.
  curl: `case "\${!#}" in
  *:8000/*) name=api ;;
  *) name=website ;;
esac
echo $name >"$FAKE/current"
[ "$EXITS" != $name ] && [ "$SILENT" != $name ] || exit 1
for _ in $(seq 1 1000); do [ -e "$FAKE/printed-$name" ] && exit 0; "$REAL_SLEEP" 0.01; done
exit 1`,
  // Returns once the awaited process has written its log, and has ended if the case says so, so
  // the script's polling never outruns a fake on a busy machine.
  sleep: `read -r name 2>/dev/null <"$FAKE/current" || name=api
for ((i=0; i<1000; i++)); do
  if [ -e "$FAKE/printed-$name" ]; then
    [ "$EXITS" = $name ] && kill -0 "$(cat "$FAKE/pid-$name")" 2>/dev/null || exit 0
  fi
  "$REAL_SLEEP" 0.01
done`,
}

interface Case {
  /** The process that ends after writing its log. */
  exits?: string
  /** The process that stays alive and never gets ready. */
  silent?: string
  /** The `check.ts` call that fails. */
  failCheck?: string
  dropCode?: number
  failCreate?: boolean
  signal?: string
}

/** Runs the script on Node only and returns its exit code and output lines. */
async function smoke({
  exits = ``,
  silent = ``,
  failCheck = ``,
  dropCode = 0,
  failCreate = false,
  signal = ``,
}: Case) {
  const dir = await Deno.makeTempDir({
    dir: fromFileUrl(new URL(`.`, import.meta.url)),
    prefix: `.scratch-`,
  })
  try {
    for (const path of [`bin`, `tmp`, `infra/configs`]) {
      await Deno.mkdir(`${dir}/${path}`, { recursive: true })
    }
    for (const [name, body] of Object.entries(FAKES)) {
      await Deno.writeTextFile(`${dir}/bin/${name}`, `#!/usr/bin/env bash\n${body}\n`)
      await Deno.chmod(`${dir}/bin/${name}`, 0o755)
    }
    await Deno.writeTextFile(`${dir}/drops`, ``)
    const result = await new Deno.Command(`bash`, {
      args: [
        `-c`,
        // Exercise retries and exhaustion without launching 120 probes for a silent process.
        `if [ -n "$SILENT" ]; then
          seq() {
            if [[ "$*" == "1 120" ]]; then echo 1 2 3; else command seq "$@"; fi
          }
          export -f seq
        fi
        REAL_SLEEP=$(command -v sleep) PATH="$1:$PATH" exec timeout 60 bash "$2"`,
        `_`,
        `${dir}/bin`,
        SCRIPT,
      ],
      cwd: dir,
      env: {
        LC_ALL: `C`, // Keep unavailable host locales from adding Bash warnings to stderr.
        RUNTIMES_SMOKE_COPY: `1`,
        RUNTIMES: `node`,
        API_PORT: `8000`,
        MPA_PORT: `8001`,
        DB_NAME: `postgres`,
        TMPDIR: `${dir}/tmp`,
        FAKE: dir,
        EXITS: exits,
        SILENT: silent,
        FAIL_CHECK: failCheck,
        DROP_CODE: String(dropCode),
        FAIL_CREATE: String(failCreate),
        SIGNAL: signal,
      },
    }).output()
    const alive = await new Deno.Command(`bash`, {
      args: [
        `-c`,
        `shopt -s nullglob
        for f in "$1"/pid-*; do kill -0 "$(cat "$f")" 2>/dev/null && echo "$f"; done; true`,
        `_`,
        dir,
      ],
    }).output()
    expect(
      new TextDecoder().decode(alive.stdout),
      `tests/runtimes/smoke.sh left these processes running: stop them in "cleanup".`,
    ).toBe(``)
    expect(await Array.fromAsync(Deno.readDir(`${dir}/tmp`))).toEqual([])
    await expect(Deno.lstat(`${dir}/vapid.json`)).rejects.toThrow(Deno.errors.NotFound)
    expect(await Deno.readTextFile(`${dir}/drops`)).toBe(
      failCreate ? `` : `postgres template_runtimes_fake\n`,
    )
    const stdout = new TextDecoder().decode(result.stdout)
    expect(stdout).not.toContain(`private drop`)
    const stderr = new TextDecoder().decode(result.stderr)
    return { code: result.code, lines: stdout.split(`\n`), stderr }
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
}

const FAILURES: (Case & { title: string; log: string; reason?: string })[] = [
  {
    title: `a worker that never starts`,
    silent: `worker`,
    log: `worker`,
    reason: `worker did not start within 60 s`,
  },
  { title: `a worker that stops`, exits: `worker`, log: `worker`, reason: `worker stopped` },
  { title: `an API that stops`, exits: `api`, log: `api`, reason: `api stopped` },
  {
    title: `an API that never answers`,
    silent: `api`,
    log: `api`,
    reason: `api did not answer at http://127.0.0.1:8000/api/health within 60 s`,
  },
  { title: `a website that stops`, exits: `website`, log: `website`, reason: `website stopped` },
  { title: `a failed API check`, failCheck: `api`, log: `api` },
  { title: `a failed website check`, failCheck: `website`, log: `website` },
]

for (const { title, log, reason, ...fault } of FAILURES) {
  Deno.test(`tests/runtimes/smoke.sh prints the whole log for ${title}`, async () => {
    const { code, lines, stderr } = await smoke(fault)
    expect(stderr).toBe(``)
    const output = lines.join(`\n`)
    expect(code, `tests/runtimes/smoke.sh must fail for ${title}:\n${output}`).toBe(1)
    if (reason) {
      expect(lines, `tests/runtimes/smoke.sh must print "${reason}" for ${title}.`).toContain(
        reason,
      )
    }
    expect(
      lines.filter((line) => line.startsWith(`${log} line `)),
      `tests/runtimes/smoke.sh must print all of ${log}.log in order for ${title}.`,
    ).toEqual(Array.from({ length: LINES }, (_, i) => `${log} line ${i + 1}`))
  })
}

Deno.test(`tests/runtimes/smoke.sh prints no log when every check passes`, async () => {
  const { code, lines, stderr } = await smoke({})
  expect(stderr).toBe(``)
  const output = lines.join(`\n`)
  expect(code, `tests/runtimes/smoke.sh must pass when every fake succeeds:\n${output}`).toBe(0)
  expect(lines).toContain(`website: home page, stylesheet and video`)
  expect(
    lines.filter((line) => /^(api|worker|website) line \d+$|^Worker started$/.test(line)),
    `tests/runtimes/smoke.sh must print a process log only when that process fails.`,
  ).toEqual([])
})

const DROP_ERROR = `Failed to drop the runtime smoke database. Check for a leftover database.\n`

for (const dropCode of [42, 124]) {
  Deno.test(`a passing smoke run fails when database cleanup exits ${dropCode}`, async () => {
    const { code, stderr } = await smoke({ dropCode })
    expect(code).not.toBe(0)
    expect(stderr).toBe(DROP_ERROR)
  })
}

Deno.test(`a failed website check keeps its status and log when the drop fails`, async () => {
  const { code, lines, stderr } = await smoke({ failCheck: `website`, dropCode: 42 })
  expect(code).toBe(1)
  expect(lines).toContain(`website line 1`)
  expect(lines).toContain(`website line ${LINES}`)
  expect(stderr).toBe(DROP_ERROR)
})

for (const [signal, status] of [[`INT`, 130], [`TERM`, 143]] as const) {
  Deno.test(`a failed drop preserves the ${signal} exit status`, async () => {
    const { code, stderr } = await smoke({ signal, dropCode: 42 })
    expect(code).toBe(status)
    expect(stderr).toBe(DROP_ERROR)
  })
}

Deno.test(`a failed database creation skips the drop`, async () => {
  const { code, stderr } = await smoke({ failCreate: true })
  expect(code).toBe(23)
  expect(stderr).toBe(``)
})
