/// <reference lib="deno.ns" />
/**
 * `e2e-local-reclaim.sh` and `close-fds.sh`, which `e2e-local.sh` sources. The engine is a fake,
 * temporary folders live under a `TMPDIR` of the test, and processes are marked with a variable
 * of the test's own, so nothing of a real run on this machine is read as this test's or removed.
 */
import { expect } from "@std/expect"

const SCRIPTS = new URL(`.`, import.meta.url).pathname
const RUN = `template-e2e-local-run`
const OWNER = `template-e2e-local-owner`

const VERB = `verb=$1
[ "$1" != image ] || verb="image-$2"
[ "$1" != network ] || verb="network-$2"`

/** A fake `podman`/`docker`: a container, image or network is a file of `label=value` lines. */
const ENGINE = `#!/usr/bin/env bash
cd "\${0%/*}"
echo "$*" >>calls
${VERB}
[ ! -e "fail-$verb" ] || exit 1
[ ! -e "hang-$verb" ] || exec sleep 60
[ ! -e "slow-$verb" ] || sleep 1.2
value() { sed -n "s|^$2=||p" "$1"; }
render() { # <file> <format> <where that kind keeps its labels>
  local out=\${2//'{{.Id}}'/\${1##*/}}
  while [[ "$out" =~ \\{\\{index\\ $3\\ \\"([^\\"]+)\\"\\}\\} ]]; do
    out=\${out/"\${BASH_REMATCH[0]}"/"$(value "$1" "\${BASH_REMATCH[1]}")"}
  done
  echo "$out"
}
matching() { # <folder> <arguments>: every label=… and name=… filter must hold, as engines AND them
  local folder=$1 file arg ok
  shift
  for file in "$folder"/*; do
    [ -e "$file" ] || continue
    ok=true
    for arg; do
      case "$arg" in
        label=*=*) grep -qxF -- "\${arg#label=}" "$file" || ok=false ;;
        label=*) grep -q -- "^\${arg#label=}=" "$file" || ok=false ;;
        name=*) grep -q -- "^name=\${arg#name=}" "$file" || ok=false ;;
      esac
    done
    ! $ok || echo "\${file##*/}"
  done
  true
}
case "$verb" in
  ps) matching containers "$@" ;;
  inspect) [ -f "containers/$4" ] && render "containers/$4" "$3" .Config.Labels ;;
  rm) [ -f "containers/$4" ] && rm -f "containers/$4" ;;
  image-ls) matching images "$@" ;;
  image-inspect) [ -f "images/$5" ] && render "images/$5" "$4" .Config.Labels ;;
  image-prune) matching images "$@" | while read -r id; do rm -f "images/$id"; done ;;
  network-ls) matching networks "$@" ;;
  network-inspect) [ -f "networks/$5" ] && render "networks/$5" "$4" .Labels ;;
  # An engine keeps a network a container is still on.
  network-prune) [ -n "$(matching containers "$@")" ] ||
    matching networks "$@" | while read -r id; do rm -f "networks/$id"; done ;;
esac
`

/** Keep the requested deadline except for the deliberate hang. Reclaim can discard stderr. */
const TIMEOUT = `#!/usr/bin/env bash
[ -z "$IN_FAKE_TIMEOUT" ] || exit 1
export IN_FAKE_TIMEOUT=1
deadline=$1
echo "$deadline" >>"$DIR/bin/deadlines"
engine=$2
shift 2
${VERB}
if [ "$verb" = ps ] && [ -e "$DIR/bin/hang-ps" ]; then deadline=1; fi
"$REAL_TIMEOUT" "$deadline" "$engine" "$@" || {
  status=$?
  echo "$verb $status" >>"$DIR/failures"
  exit "$status"
}
`

/**
 * The start of every scenario: the sourced scripts, a mark of the test's own, one pid that has
 * ended (\`$dead\`) and one of an unrelated live process (\`$other\`).
 */
const PRELUDE = `set -euo pipefail
export TMPDIR="$DIR/tmp"
source "$SCRIPTS/close-fds.sh"
source "$SCRIPTS/e2e-local-reclaim.sh"
E2E_RUN_MARK="E2E_TEST_$$_$RANDOM"
export REAL_TIMEOUT=$(command -v timeout)
PATH="$DIR/bin:$PATH"
true & dead=$!
wait "$dead"
sleep 60 >/dev/null 2>&1 & other=$!
trap 'kill $(jobs -p) 2>/dev/null || true' EXIT
container() { # <folder> <id> <run id, or empty> <owner, or empty> [name]
  { echo "name=\${5:-$2}"; [ -z "$3" ] || echo "${RUN}=$3"; [ -z "$4" ] || echo "${OWNER}=$4"; } \\
    >"$DIR/bin/$1/$2"
}
`

/** Runs `body` after the prelude in a temp dir with the fakes, and gives what it printed. */
async function scenario(body: string, expectedFailures = ``): Promise<string> {
  const dir = await Deno.makeTempDir()
  try {
    for (const sub of [`bin/containers`, `bin/images`, `bin/networks`, `tmp`, `results`]) {
      await Deno.mkdir(`${dir}/${sub}`, { recursive: true })
    }
    for (const [name, text] of [[`engine`, ENGINE], [`timeout`, TIMEOUT]]) {
      await Deno.writeTextFile(`${dir}/bin/${name}`, text)
      await Deno.chmod(`${dir}/bin/${name}`, 0o755)
    }
    await Deno.writeTextFile(`${dir}/failures`, ``)
    await Deno.writeTextFile(`${dir}/scenario.sh`, PRELUDE + body)
    const { code, stdout, stderr } = await new Deno.Command(`bash`, {
      args: [`${dir}/scenario.sh`],
      env: { DIR: dir, SCRIPTS },
    }).output()
    const decode = (bytes: Uint8Array) => new TextDecoder().decode(bytes)
    const failures = await Deno.readTextFile(`${dir}/failures`)
    expect(failures, decode(stderr)).toBe(expectedFailures)
    // Not asserted empty: bash itself reports a background job that was killed.
    expect(code, decode(stderr)).toBe(0)
    return decode(stdout)
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
}

/** The rule a failure names. */
const rule = (what: string) =>
  `infra/scripts/e2e-local-reclaim.sh reclaims only what a finished run of this owner left; ${what}`

/** Who a resource says it belongs to, and whether the reclaim removes it. */
const ROWS = [
  { name: `of a finished run`, run: `$dead-1`, owner: `$E2E_OWNER`, result: `removed` },
  { name: `of this live run`, run: `$$-1`, owner: `$E2E_OWNER`, result: `kept` },
  { name: `whose pid is another process`, run: `$other-1`, owner: `$E2E_OWNER`, result: `kept` },
  { name: `of another owner`, run: `$dead-1`, owner: `0@elsewhere/1`, result: `kept` },
  { name: `with a malformed run id`, run: `$dead-x`, owner: `$E2E_OWNER`, result: `kept` },
  { name: `with no run id`, run: ``, owner: `$E2E_OWNER`, result: `kept` },
]

for (const { name, run, owner, result } of ROWS) {
  Deno.test(`a container ${name} is ${result}`, async () => {
    const out = await scenario(`
container containers c1 "${run}" "${owner}"
e2e_local_reclaim "$DIR/bin/engine" "$DIR/results"
[ -f "$DIR/bin/containers/c1" ] && echo kept || echo removed
`)
    expect(out, rule(`a container ${name} must be ${result}.`)).toBe(`${result}\n`)
  })

  Deno.test(`an image ${name} is ${result}`, async () => {
    const out = await scenario(`
container images i1 "${run}" "${owner}"
e2e_local_reclaim "$DIR/bin/engine" "$DIR/results"
[ -f "$DIR/bin/images/i1" ] && echo kept || echo removed
`)
    expect(out, rule(`an image ${name} must be ${result}.`)).toBe(`${result}\n`)
  })

  Deno.test(`a network ${name} is ${result}`, async () => {
    const out = await scenario(`
container networks n1 "${run}" "${owner}"
e2e_local_reclaim "$DIR/bin/engine" "$DIR/results"
[ -f "$DIR/bin/networks/n1" ] && echo kept || echo removed
`)
    expect(out, rule(`a network ${name} must be ${result}.`)).toBe(`${result}\n`)
  })

  Deno.test(`temporary folders ${name} are ${result}`, async () => {
    const out = await scenario(`
for dir in "$TMPDIR/template-e2e-local.abc" "$DIR/results/.local-1-1"; do
  mkdir "$dir"
  echo "${run} ${owner}" >"$dir/$E2E_OWNER_FILE"
  e2e_local_reclaim "" "$DIR/results"
  [ -d "$dir" ] && echo kept || echo removed
done
`)
    expect(out, rule(`folders ${name} must be ${result}.`)).toBe(`${result}\n${result}\n`)
  })
}

for (const kind of [`image`, `network`]) {
  Deno.test(`the ${kind} prune leaves another owner's ${kind} of the same run id`, async () => {
    const out = await scenario(`
container ${kind}s mine "$dead-1" "$E2E_OWNER"
container ${kind}s theirs "$dead-1" "0@elsewhere/1"
e2e_local_reclaim "$DIR/bin/engine" "$DIR/results"
ls "$DIR/bin/${kind}s"
`)
    expect(out, rule(`filter the ${kind} prune by owner as well as run id.`)).toBe(`theirs\n`)
  })
}

Deno.test(`an unlabelled container named like a run's is kept`, async () => {
  const out = await scenario(`
container containers c1 "" "" "template-e2e-kv-$dead-1"
e2e_local_reclaim "$DIR/bin/engine" "$DIR/results"
ls "$DIR/bin/containers"
`)
  expect(out, rule(`never select by container name.`)).toBe(`c1\n`)
})

Deno.test(`a folder the run marked as its own is removed once the run has ended`, async () => {
  const out = await scenario(`
dir=$(mktemp -d "$TMPDIR/template-e2e-local.XXXXXXXX")
e2e_local_own "$dir" "$dead-1"
mkdir "$dir/deeper"
e2e_local_reclaim "" "$DIR/results"
ls -A "$TMPDIR"
`)
  expect(out, rule(`e2e_local_own must write the owner file the reclaim reads.`)).toBe(``)
})

Deno.test(`folders without a real owner file of their own are kept`, async () => {
  const out = await scenario(`
mkdir "$TMPDIR/template-e2e-local.none" "$TMPDIR/template-e2e-local.linked-file" "$DIR/elsewhere"
e2e_local_own "$DIR/elsewhere" "$dead-1"
ln -s "$DIR/elsewhere/$E2E_OWNER_FILE" "$TMPDIR/template-e2e-local.linked-file/$E2E_OWNER_FILE"
ln -s "$DIR/elsewhere" "$TMPDIR/template-e2e-local.linked-dir"
e2e_local_reclaim "" "$DIR/results"
ls "$TMPDIR"
ls -A "$DIR/elsewhere"
`)
  expect(
    out,
    rule(`keep a folder with no owner file, a symlinked owner file, and a symlinked folder.`),
  ).toBe(
    `template-e2e-local.linked-dir\ntemplate-e2e-local.linked-file\ntemplate-e2e-local.none\n` +
      `.e2e-local-owner\n`,
  )
})

/** Starts a marked process and reports after the reclaim whether it still ran. */
const PROCESS = `
start_marked() { env "$1" sleep 30 >/dev/null 2>&1 & marked=$!
  for _ in $(seq 1 100); do [ "$(cat "/proc/$marked/comm")" != sleep ] || return 0; sleep 0.05; done
}
fate() { kill "$marked" 2>/dev/null || true; rc=0; wait "$marked" || rc=$?
  [ "$rc" = 137 ] && echo killed || echo kept; }
`

const PROCESSES = [
  { name: `of a finished run`, set: `$E2E_RUN_MARK=$dead-1`, result: `killed` },
  { name: `of this live run`, set: `$E2E_RUN_MARK=$$-1`, result: `kept` },
  { name: `whose run's pid is another process`, set: `$E2E_RUN_MARK=$other-1`, result: `kept` },
  { name: `with a malformed run id`, set: `$E2E_RUN_MARK=$dead-1x`, result: `kept` },
  { name: `with no run variable`, set: `UNMARKED=$dead-1`, result: `kept` },
  { name: `with a longer variable name`, set: `OLD_$E2E_RUN_MARK=$dead-1`, result: `kept` },
  { name: `naming the variable in a value`, set: `NOTE=$E2E_RUN_MARK=$dead-1`, result: `kept` },
]

for (const { name, set, result } of PROCESSES) {
  Deno.test(`a process ${name} is ${result}`, async () => {
    const out = await scenario(`${PROCESS}
start_marked "${set}"
e2e_local_reclaim "" "$DIR/results"
fate
`)
    expect(out, rule(`a process ${name} must be ${result}.`)).toBe(`${result}\n`)
  })
}

Deno.test(`a process in another pid namespace is kept`, async () => {
  const out = await scenario(`${PROCESS}
start_marked "$E2E_RUN_MARK=$dead-1"
export REAL_READLINK=$(command -v readlink) OTHER_NS=$marked
printf '%s\\n' '#!/usr/bin/env bash' \\
  '[ "$1" != "/proc/$OTHER_NS/ns/pid" ] || { echo "pid:[1]"; exit; }' \\
  'exec "$REAL_READLINK" "$@"' >"$DIR/bin/readlink"
chmod +x "$DIR/bin/readlink"
e2e_local_reclaim "" "$DIR/results"
fate
`)
  expect(out, rule(`a container's processes are not ours to judge.`)).toBe(`kept\n`)
})

for (const failure of [`fail`, `hang`]) {
  Deno.test(`an engine whose ps ${failure}s still leaves processes and folders reclaimed`, async () => {
    const out = await scenario(
      `${PROCESS}
start_marked "$E2E_RUN_MARK=$dead-1"
mkdir "$TMPDIR/template-e2e-local.abc"
e2e_local_own "$TMPDIR/template-e2e-local.abc" "$dead-1"
touch "$DIR/bin/${failure}-ps"
e2e_local_reclaim "$DIR/bin/engine" "$DIR/results" && echo ok || echo failed
fate
ls "$TMPDIR"
cat "$DIR/bin/deadlines"
`,
      `ps ${failure === `hang` ? 124 : 1}\n`,
    )
    expect(out, rule(`an engine that does not answer is reported and stops nothing else.`)).toBe(
      `failed\nkilled\n30\n`,
    )
  })
}

Deno.test(`a container gone between list and remove fails nothing, and the rest go`, async () => {
  const out = await scenario(
    `
container containers c1 "$dead-1" "$E2E_OWNER"
container containers c2 "$dead-1" "$E2E_OWNER"
touch "$DIR/bin/fail-rm"
e2e_local_reclaim "$DIR/bin/engine" "$DIR/results" && echo ok || echo failed
grep -c "^rm " "$DIR/bin/calls"
`,
    `rm 1\nrm 1\n`,
  )
  expect(out, rule(`a failed remove must not stop or fail the reclaim.`)).toBe(`ok\n2\n`)
})

Deno.test(`the images of a live run and an unlabelled one stay when a finished run's go`, async () => {
  const out = await scenario(`
container images finished "$dead-1" "$E2E_OWNER"
container images live "$$-1" "$E2E_OWNER"
container images unlabelled "" ""
e2e_local_reclaim "$DIR/bin/engine" "$DIR/results"
ls "$DIR/bin/images"
`)
  expect(out, rule(`prune by the finished run's label only.`)).toBe(`live\nunlabelled\n`)
})

Deno.test(`a slow prune removes a finished run's network after its container and keeps others`, async () => {
  const out = await scenario(`
touch "$DIR/bin/slow-network-prune"
container containers c1 "$dead-1" "$E2E_OWNER"
container networks finished "$dead-1" "$E2E_OWNER"
container networks live "$$-1" "$E2E_OWNER"
container networks unlabelled "" ""
e2e_local_reclaim "$DIR/bin/engine" "$DIR/results"
ls "$DIR/bin/networks"
`)
  expect(out, rule(`prune a finished run's network once its containers are gone.`)).toBe(
    `live\nunlabelled\n`,
  )
})

Deno.test(`an engine whose network ls fails is reported and still leaves folders reclaimed`, async () => {
  const out = await scenario(
    `
mkdir "$TMPDIR/template-e2e-local.abc"
e2e_local_own "$TMPDIR/template-e2e-local.abc" "$dead-1"
touch "$DIR/bin/fail-network-ls"
e2e_local_reclaim "$DIR/bin/engine" "$DIR/results" && echo ok || echo failed
ls "$TMPDIR"
`,
    `network-ls 1\n`,
  )
  expect(out, rule(`a network list that fails is reported and stops nothing else.`)).toBe(
    `failed\n`,
  )
})

Deno.test(`each engine call has a deadline, longer to remove and to prune`, async () => {
  const out = await scenario(`
container containers c1 "$dead-1" "$E2E_OWNER"
container images i1 "$dead-1" "$E2E_OWNER"
container networks n1 "$dead-1" "$E2E_OWNER"
e2e_local_reclaim "$DIR/bin/engine" "$DIR/results"
tr '\\n' ' ' <"$DIR/bin/deadlines"
`)
  expect(out, rule(`30 s a call, 60 s to remove or to prune networks, 120 s to prune images.`))
    .toBe(
      `30 30 60 30 30 120 30 30 60 `,
    )
})

Deno.test(`without an engine, none is called`, async () => {
  const out = await scenario(`
container containers c1 "$dead-1" "$E2E_OWNER"
e2e_local_reclaim "" "$DIR/results"
ls "$DIR/bin/containers"
[ -e "$DIR/bin/calls" ] && echo called || echo none
`)
  expect(out, rule(`a run without a container tool calls none.`)).toBe(`c1\nnone\n`)
})

/** Holds a lock on descriptor 9, starts `sleep` with `start`, drops the lock and tries it. */
const locked = (start: string) => `
exec 9>"$DIR/lock"
flock -n 9
${start} >/dev/null 2>&1 &
child=$!
for _ in $(seq 1 100); do [ "$(cat "/proc/$child/comm")" != sleep ] || break; sleep 0.05; done
exec 9>&-
flock -n "$DIR/lock" true && echo free || echo held
echo "$(cat "/proc/$child/comm") leads $([ "$(cut -d' ' -f5 "/proc/$child/stat")" = "$child" ] && echo yes || echo no)"
`

Deno.test(`a background process started with descriptors closed holds no lock and leads its group`, async () => {
  expect(
    await scenario(locked(`( close_inherited_fds; exec setsid sleep 30 )`)),
    `infra/scripts/close-fds.sh: close every descriptor above 2 and keep the command's pid in $!.`,
  ).toBe(`free\nsleep leads yes\n`)
  expect(
    await scenario(locked(`setsid sleep 30`)),
    `the control: without infra/scripts/close-fds.sh the child inherits the lock.`,
  ).toBe(`held\nsleep leads yes\n`)
})

Deno.test(`a command run through without_inherited_fds holds no lock and keeps the caller's`, async () => {
  const out = await scenario(`
exec 9>"$DIR/lock"
flock -n 9
without_inherited_fds bash -c '[ -e /proc/$$/fd/9 ] && echo open || echo closed'
[ -e "/proc/$$/fd/9" ] && echo "caller still holds it"
`)
  expect(
    out,
    `infra/scripts/close-fds.sh: close descriptors in a subshell, never in the caller.`,
  ).toBe(`closed\ncaller still holds it\n`)
})
