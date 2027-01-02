"""Nightly Seed import. Build trees in a private index, never run the imported project's code."""
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
import time

MIGRATIONS = "libs/server/db/migrations/"
SEED = "https://github.com/spy4x/seed"
SEED_API = "repos/spy4x/seed"
# The Woodpecker half of Seed's full tests. hourly.yml on GitHub Actions is the other half.
# `e2e-full` stands for every part of e2e-shards. Products run older copies of this file, so a
# name here must keep reporting on Seed.
FULL_RUN = ("ci", "ci-browser", "e2e-full", "e2e-switched")
BRANCH = "automation/seed-sync"
MARKER = "<!-- agent -->\n<!-- seed-sync -->\n"


def git(*args, data=None, allow=(0,)):
    result = subprocess.run(["git", *args], input=data, stdout=subprocess.PIPE)
    if result.returncode not in allow:
        raise SystemExit(f"git {args[0]} failed. Check the repository and retry.")
    return result.stdout


def sha(*args):
    return git(*args).decode().strip()


def file_at(tree, path):
    return git("show", f"{tree}:{path}")


def stage(path, content):
    blob = git("hash-object", "-w", "--stdin", data=content).strip().decode()
    git("update-index", "--add", "--cacheinfo", "100644", blob, path)


def stamps(versions):
    """Merge existing English fingerprints by key. Never certify a translation by restamping."""
    maps = []
    for content in versions:
        entries = {}
        for line in content.splitlines():
            if not re.fullmatch(rb"[^\t]+\t[0-9a-f]{16}", line):
                return
            key, value = line.split(b"\t")
            if key in entries:
                return
            entries[key] = value
        maps.append(entries)
    result = []
    for key in sorted(set().union(*maps)):
        base, ours, theirs = [m.get(key) for m in maps]
        if ours != theirs and base not in (ours, theirs):
            return
        value = theirs if ours == base else ours
        if value is not None:
            result.append(key + b"\t" + value + b"\n")
    return b"".join(result)


PIN = re.compile(rb'("[^"\n]+"\s*:\s*"(?:npm|jsr):[^"\n]+@)(\d+\.\d+\.\d+)(?=")')


def pins(versions, folder):
    """Normalize competing exact pins of the same alias and package, then retry Git."""
    maps = [dict(PIN.findall(text)) for text in versions]
    chosen = {}
    for key in maps[0].keys() & maps[1].keys() & maps[2].keys():
        old, a, b = [m[key] for m in maps]
        if old not in (a, b) and all(text.count(key) == 1 for text in versions):
            chosen[key] = max(a, b, key=lambda v: tuple(map(int, v.split(b"."))))
    if not chosen:
        return
    paths = [folder / name for name in ("base", "product", "seed")]
    for path, text, versions_by_pin in zip(paths, versions, maps):
        for key, version in chosen.items():
            text = text.replace(key + versions_by_pin[key], key + version)
        path.write_bytes(text)
    base, product, seed = paths
    merged = subprocess.run(["git", "merge-file", "-p", product, base, seed], capture_output=True)
    if not merged.returncode:
        return merged.stdout


def lockfile(ours, folder):
    """Only manifests and the product lock enter this directory. No lifecycle scripts or tokens."""
    manifests = ("deno.json", "deno.jsonc", "package.json")
    if git("ls-tree", ours, "--", "linked.txt"):
        for path in Path("vendor").rglob("*"):
            if path.name in manifests and path.is_file():
                dest = folder / path
                dest.parent.mkdir(parents=True, exist_ok=True)
                dest.write_bytes(path.read_bytes())
    files = git("ls-files", "-z", "deno.json*", "*/deno.json*", "package.json", "*/package.json")
    for raw in files.split(b"\0")[:-1]:
        path = raw.decode()
        if Path(path).name in manifests:
            dest = folder / path
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(git("show", ":" + path))
    lock = folder / "deno.lock"
    lock.write_bytes(file_at(ours, "deno.lock"))
    result = subprocess.run(["deno", "install", "--node-modules-dir=none", "--frozen=false"],
                            cwd=folder, env={"PATH": os.environ["PATH"], "HOME": str(folder)},
                            capture_output=True, timeout=300)
    if not result.returncode:
        return lock.read_bytes()


def check_base(base, tip):
    if (not re.fullmatch("[a-f0-9]{40}", base) or
            subprocess.call(["git", "merge-base", "--is-ancestor", base, tip]) != 0 or
            sha("cat-file", "-t", base) != "commit"):
        raise SystemExit("Restore .seed/commit to the last full commit taken from Seed main.")


def woodpecker_passed(api, commit):
    """All four scheduled workflows passed in one pipeline. GitHub lists the newest status first."""
    pipelines = {}
    for status in api(f"{SEED_API}/commits/{commit}/statuses?per_page=100"):
        url = (status["target_url"] or "").rsplit("/", 1)[0]
        pipelines.setdefault(url, {}).setdefault(status["context"], status["state"])
    return any(all(states.get("ci/woodpecker/cron/" + name) == "success" for name in FULL_RUN)
               for states in pipelines.values())


def newest_ready(api, base):
    """Seed's newest commit since base that passed the full tests without a linked library, or base.

    Also returns the tip of Seed's main. Evidence that is missing or unfinished counts as no pass.
    """
    git("fetch", "-q", "--no-tags", SEED, "+main:refs/seed/main")
    main = sha("rev-parse", "refs/seed/main")
    check_base(base, main)
    commits = [c for c in sha("rev-list", "--first-parent", f"{base}..{main}").splitlines()
               if not git("ls-tree", "--full-tree", c, "--", "linked.txt")]
    if not commits:
        return base, main
    runs = api(f"{SEED_API}/actions/workflows/hourly.yml/runs"
               "?event=workflow_dispatch&branch=main&status=success&per_page=100")
    passed = {run["head_sha"] for run in runs["workflow_runs"]}
    return next((c for c in commits if c in passed and woodpecker_passed(api, c)), base), main


def print_tip(api):
    """For the manual sync in docs/products.md. Reads the checkout, which may not be on GitHub."""
    print(newest_ready(api, Path(".seed/commit").read_text().strip())[0])


def plan(ours, base, tip, skip, rules=True):
    """Return a publishable tree or the paths needing a human. No branch or checkout changes."""
    check_base(base, tip)
    if base == tip:
        return sha("rev-parse", ours+"^{tree}"), []
    previous = os.environ.get("GIT_INDEX_FILE")
    with tempfile.TemporaryDirectory() as tmp:
        os.environ["GIT_INDEX_FILE"] = tmp + "/index"
        try:
            return combine(ours, base, tip, skip, rules, Path(tmp))
        finally:
            if previous is None:
                del os.environ["GIT_INDEX_FILE"]
            else:
                os.environ["GIT_INDEX_FILE"] = previous


def combine(ours, base, tip, skip, rules, folder):
    # Exclude paths before merging. A rename across the boundary is a delete and an add.
    git("read-tree", base)
    exclude = [":!" + p for p in skip if p] + [":!.seed"]
    git("restore", "--staged", "--source=" + tip, "--", ".", *exclude)
    filtered = sha("commit-tree", sha("write-tree"), "-p", base, "-m", "Filtered Seed")
    output = git("merge-tree", "--write-tree", "--no-messages", "-z", "-Xno-renames",
                 "--merge-base=" + base, ours, filtered, allow=(0, 1))
    tree, *records = output.decode().rstrip("\0").split("\0")
    conflicts = {}
    for record in records:
        meta, path = record.split("\t", 1)
        mode, blob, side = meta.split()
        conflicts.setdefault(path, {})[side] = (mode, blob)
    git("read-tree", tree)
    # Keep the existing migration order check authoritative. Never rename an applied file.
    migrations = git("diff", "--name-only", "-z", base, filtered, "--", MIGRATIONS)
    pending = set(migrations.decode().split("\0")[:-1]) | set(conflicts)
    deleted = []
    if rules:
        moves = git("diff", "-M", "--diff-filter=R", "--name-status", "-z", base, ours)
        moved = set(moves.decode().split("\0")[1::3])
        for path, sides in conflicts.items():
            if path in moved or path.startswith(MIGRATIONS):
                continue
            if any(mode != "100644" for mode, _ in sides.values()):
                continue
            if sides.keys() == {"1", "3"} and re.fullmatch(r"[\w./ -]+", path):
                git("update-index", "--force-remove", "--", path)
                deleted.append(path)
                pending.remove(path)
            elif len(sides) == 3:
                if re.fullmatch("i18n/[^/]+/([^/]+/)?[^/]+[.]lock", path):
                    resolve = stamps
                elif Path(path).name in ("deno.json", "deno.jsonc"):
                    resolve = lambda versions: pins(versions, folder)
                else:
                    continue
                content = resolve([git("cat-file", "blob", sides[n][1]) for n in "123"])
                if content is not None:
                    stage(path, content)
                    pending.remove(path)
        if (pending == {"deno.lock"} and len(conflicts["deno.lock"]) == 3 and
                all(mode == "100644" for mode, _ in conflicts["deno.lock"].values())):
            try:
                content = lockfile(ours, folder)
            except subprocess.TimeoutExpired:
                content = None
            if content is not None:
                stage("deno.lock", content)
                pending.clear()
    if pending:
        # Git disambiguates a file/directory or mode clash with a temporary commit suffix.
        return None, sorted({p.removesuffix("~" + filtered).removesuffix("~" + ours)
                             for p in pending})
    if deleted:
        stage(".seed/skip", ("\n".join(skip + sorted(deleted)) + "\n").encode())
    stage(".seed/commit", (tip + "\n").encode())
    return sha("write-tree"), []


def github(path, method="GET", **payload):
    """Use the CLI's credentials, never a token on the command line."""
    command = ["gh", "api", "--hostname", "github.com", "-X", method, path]
    pages = method == "GET" and "/issues?" in path
    if pages:
        command += ["--paginate", "--slurp"]
    if payload:
        command += ["--input", "-"]
    response = subprocess.check_output(command, input=json.dumps(payload).encode() if payload else None)
    value = json.loads(response)
    return [item for page in value for item in page] if pages else value


def report(api, repo, actor, base, tip, paths):
    """Only edit the authenticated user's marked issue. Leave discussion and other issues alone."""
    url = f"repos/{repo}/issues"
    issues = api(f"{url}?creator={actor}&state=open&per_page=100")
    previous = next((i for i in issues if "pull_request" not in i and
                     i["user"]["login"] == actor and (i["body"] or "").startswith(MARKER)), None)
    if not paths:
        if previous:
            api(f"{url}/{previous['number']}", "PATCH", state="closed")
        return
    title = "Seed sync needs a manual merge"
    body = (MARKER + "## In short\n\nThe nightly sync stopped before pushing. "
            f"Review {len(paths)} paths in [these Seed commits]({SEED}/compare/{base}...{tip}).\n\n"
            "## Why it matters\n\nThe product still uses the previous Seed revision.\n\n"
            "## What I suggest\n\nFollow the manual sync in docs/products.md. "
            "Check migration order before recording the new revision.\n\n"
            "## Done when\n\n- [ ] The product has taken these commits and its checks pass.\n\n"
            "<details><summary>Conflicts and migrations</summary>\n\n")
    for path in paths:
        name = json.dumps(path, ensure_ascii=True)[1:-1]
        if len(body) + len(name) > 64000:
            body += "\nRun deno task seed:sync --preview for the full list.\n"
            break
        body += "    " + name + "\n"
    body += "\n</details>"
    if not previous:
        # Only on creation: an update would replace the labels people set since.
        issue = api(url, "POST", title=title, body=body, labels=["p1-tooling"])
    elif previous["body"] != body:
        issue = api(f"{url}/{previous['number']}", "PATCH", title=title, body=body)
    else:
        issue = previous
    print(f"https://github.com/{repo}/issues/{issue['number']}")


def publish(api, repo, actor, ours, tree, tip):
    """One fast-forward-only branch. Preserve the last sync as a parent when updating it."""
    url = f"repos/{repo}/pulls"
    remote = f"https://github.com/{repo}"
    ref = "refs/heads/" + BRANCH
    pulls = api(f"{url}?state=open&head={repo.split('/')[0]}:{BRANCH}")
    pr = next((p for p in pulls if (p["head"]["repo"] or {}).get("full_name") == repo), None)
    if pr and (pr["user"]["login"] != actor or pr["base"]["ref"] != "main" or
               not (pr["body"] or "").startswith(MARKER)):
        raise SystemExit("Another pull request uses the Seed sync branch. Inspect it first.")
    old = sha("ls-remote", remote, ref).split()
    parents = ["-p", ours]
    head = None
    if old:
        old = old[0]
        git("fetch", "-q", "--no-tags", remote, old)
        if not re.fullmatch(r"chore: sync Seed to [0-9a-f]{40}", sha("log", "-1", "--format=%s", old)):
            raise SystemExit("Manual changes on the Seed sync branch. Inspect it first.")
        if sha("rev-parse", old+"^{tree}") == tree and sha("rev-parse", old+"^") == ours:
            head = old
        else:
            parents += ["-p", old]
    if pr and (not old or pr["head"]["sha"] != old):
        raise SystemExit("The sync branch moved. Retry after inspecting the pull request.")
    if not head:
        head = sha("commit-tree", tree, *parents, "-m", "chore: sync Seed to " + tip)
        git("push", remote, f"{head}:{ref}")
    if not pr:
        pr = api(url, "POST", title="chore: take Seed updates", head=BRANCH, base="main",
                 body=MARKER + "Updates the product from Seed. See .seed/commit for the revision.")
    print(f"https://github.com/{repo}/pull/{pr['number']}", flush=True)
    return pr["number"], head


def checks_pass(api, repo, head, browser):
    """Require the product's aggregate workflow or both jobs from one Woodpecker pipeline."""
    if browser:
        checks = api(f"repos/{repo}/actions/workflows/browser.yml/runs"
                     f"?event=pull_request&head_sha={head}&per_page=1")
        run = next((r for r in checks["workflow_runs"] if r["head_sha"] == head), None)
        if run and run["conclusion"] not in (None, "success"):
            return False
        return True if run and run["conclusion"] == "success" else None
    status = api(f"repos/{repo}/commits/{head}/status")
    required = {"ci/woodpecker/pr/ci", "ci/woodpecker/pr/ci-browser"}
    jobs = {s["context"]: s for s in status["statuses"] if s["context"] in required}
    if status["sha"] != head or jobs.keys() != required:
        return None
    pipelines = {(s["target_url"] or "").rsplit("/", 1)[0] for s in jobs.values()}
    if len(pipelines) != 1 or not re.search(r"/pipeline/\d+$", pipelines.pop()):
        return None
    states = {s["state"] for s in jobs.values()}
    if states & {"error", "failure"}:
        return False
    return True if states == {"success"} else None


def merge(api, repo, number, head, wait, browser):
    """Pin the head that passed. The product's main may have moved since."""
    url = f"repos/{repo}/pulls/{number}"
    deadline = time.monotonic() + 45 * 60
    while True:
        pr = api(url)
        if pr["state"] != "open" or pr["base"]["ref"] != "main":
            return
        # Immediately after a push GitHub can still show the previous head.
        passed = checks_pass(api, repo, head, browser) if pr["head"]["sha"] == head else None
        if passed and pr["mergeable_state"] == "clean":
            api(url + "/merge", "PUT", sha=head, merge_method="squash")
            return
        if not wait:
            return
        if passed is False or time.monotonic() >= deadline:
            raise SystemExit("Inspect the sync pull request. The required checks have not passed.")
        time.sleep(30)


def run(api, wait=True, preview=False):
    origin = sha("config", "--get", "remote.origin.url").removesuffix(".git")
    match = re.fullmatch(r"(?:https://github.com/|git@github.com:)([\w.-]+/[\w.-]+)", origin)
    if not match:
        raise SystemExit("Use a GitHub product checkout with origin set to its GitHub URL.")
    repo = match[1]
    if repo.lower() == "spy4x/seed":
        return
    if os.environ.get("GITHUB_REPOSITORY", repo) != repo:
        raise SystemExit("Run in the product's own repository.")
    git("fetch", "-q", "--no-tags", f"https://github.com/{repo}", "+main:refs/seed/product")
    ours = sha("rev-parse", "refs/seed/product")
    if not {"commit", "skip"} <= set(sha("ls-tree", "--name-only", ours + ":.seed").splitlines()):
        raise SystemExit("Record .seed/commit and .seed/skip first. See docs/products.md.")
    base = file_at(ours, ".seed/commit").decode().strip()
    skip = file_at(ours, ".seed/skip").decode().splitlines()
    tip, main = newest_ready(api, base)
    tree, paths = plan(ours, base, tip, skip)
    print(f"Seed {base}..{tip}: {len(paths)} paths need review.")
    if tip != main:
        print("Newer Seed commits wait: their full tests have not passed, "
              "or they use a linked library that is not released yet.")
    if preview:
        for path in paths:
            print(json.dumps(path))
        return
    actor = api("user")["login"]
    report(api, repo, actor, base, tip, paths)
    if tree and tip != base:
        number, head = publish(api, repo, actor, ours, tree, tip)
        browser = git("ls-tree", ours, "--", ".github/workflows/browser.yml")
        merge(api, repo, number, head, wait, browser)


if __name__ == "__main__":
    import sys
    if sys.argv[1:] not in ([], ["--preview"], ["--tip"]):
        raise SystemExit("Usage: deno task seed:sync [--preview | --tip]")
    os.environ.update(GIT_AUTHOR_NAME="Seed sync", GIT_AUTHOR_EMAIL="seed-sync@users.noreply.github.com",
                      GIT_COMMITTER_NAME="Seed sync", GIT_COMMITTER_EMAIL="seed-sync@users.noreply.github.com",
                      GIT_CONFIG_COUNT="1", GIT_CONFIG_KEY_0="credential.https://github.com.helper",
                      GIT_CONFIG_VALUE_0="!gh auth git-credential")
    if "--tip" in sys.argv:
        print_tip(github)
    else:
        run(github, preview="--preview" in sys.argv)
