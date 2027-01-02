"""Real Git trees, with no network access or changes to the caller's checkout."""
from contextlib import redirect_stdout
import io
import json
import os
from pathlib import Path
import runpy
import subprocess
import tempfile
import unittest
from unittest.mock import patch

sync = runpy.run_path(str(Path(__file__).with_name("seed-sync.py")))
select_and_run = sync["run"]
SEED_RUNS = ("repos/spy4x/seed/actions/workflows/hourly.yml/runs"
             "?event=workflow_dispatch&branch=main&status=success&per_page=100")
WORKFLOWS = ("ci", "ci-browser", "e2e-full", "e2e-switched")


def statuses(pipeline, **states):
    """One Woodpecker cron pipeline as GitHub lists it: newest first, each workflow once pending.

    A workflow whose state is None never ran."""
    url = f"https://ci.example.org/repos/15/pipeline/{pipeline}/"
    rows = [(name, states.get(name.replace("-", "_"), "success")) for name in WORKFLOWS]
    return [{"context": "ci/woodpecker/cron/" + name, "state": state, "target_url": url + str(n)}
            for group in (rows, [(name, state and "pending") for name, state in rows])
            for n, (name, state) in enumerate(group, 1) if state]


def seed_passes(api):
    """Answer that every Seed commit passed. The other tests are about what follows."""
    def answer(path, *args, **payload):
        if path == SEED_RUNS:
            commits = git("--git-dir=upstream.git", "rev-list", "main").splitlines()
            return {"workflow_runs": [{"head_sha": c} for c in commits]}
        return statuses(1) if path.startswith("repos/spy4x/seed/") else api(path, *args, **payload)
    return answer


sync["run"] = lambda api, **options: select_and_run(seed_passes(api), **options)


def git(*args):
    return subprocess.check_output(["git", *args], text=True).strip()


def commit(files):
    for path, text in files.items():
        file = Path(path)
        file.parent.mkdir(parents=True, exist_ok=True)
        if text is None:
            file.unlink()
        else:
            file.write_text(text)
    git("add", "-A")
    git("commit", "-qm", "fixture")
    return git("rev-parse", "HEAD")


class Product(unittest.TestCase):
    def setUp(self):
        os.environ["GITHUB_REPOSITORY"] = "owner/app"
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.addCleanup(os.chdir, os.getcwd())
        os.chdir(temp.name)
        git("init", "-qb", "main")
        for role in ("AUTHOR", "COMMITTER"):
            os.environ[f"GIT_{role}_NAME"] = "Test"
            os.environ[f"GIT_{role}_EMAIL"] = "test@example.com"

    def histories(self, original, seed, product, skip=""):
        self.base = commit(original)
        self.tip = commit(seed)
        git("checkout", "-qb", "product", self.base)
        self.ours = commit({**product, ".seed/commit": self.base+"\n", ".seed/skip": skip})

    def plan(self, rules=True):
        return sync["plan"](self.ours, self.base, self.tip,
                            Path(".seed/skip").read_text().splitlines(), rules)

    def test_clean_skip_and_idempotence(self):
        self.histories({"a": "base", "own/file": "first"},
                       {"a": "new", "own/file": "second", "a b.md": "new"},
                       {"own/file": "mine"}, "own/\na *.md\n")
        tree, conflicts = self.plan()
        self.assertFalse(conflicts)
        self.assertEqual(git("show", tree+":own/file"), "mine")
        self.assertNotIn("a b.md", git("ls-tree", "--name-only", tree))
        self.assertEqual(git("show", tree+":a"), "new")
        self.assertEqual(git("show", tree+":.seed/commit"), self.tip)
        self.assertEqual(git("status", "--porcelain"), "")
        self.assertEqual(self.plan(), (tree, conflicts))
        taken = git("commit-tree", tree, "-p", self.ours, "-m", "done")
        self.assertEqual(sync["plan"](taken, self.tip, self.tip, [], True), (tree, []))

    def test_skip_future_seed_posts_and_artwork_but_update_the_loader(self):
        posts = "libs/server/blog/seed-posts"
        loader = "libs/server/blog/seed-posts.ts"
        self.histories({posts+"/old.md": "old", posts+"/README.md": "guide", loader: "old"},
                       {posts+"/new.md": "new", posts+"/covers/new.svg": "cover",
                        posts+"/og/new.png": "card", loader: "updated"},
                       {posts+"/old.md": None, posts+"/local.md": "mine"}, posts+"/\n")
        tree, conflicts = self.plan()
        self.assertFalse(conflicts)
        self.assertEqual(git("ls-tree", "-r", tree+":"+posts),
                         git("ls-tree", "-r", self.ours+":"+posts))
        self.assertEqual(git("show", tree+":"+loader), "updated")

    def test_rebuild_lock_from_staged_manifests_and_fetched_links(self):
        self.histories({"deno.lock": "old", "deno.jsonc": "{}"}, {"deno.lock": "new"},
                       {"deno.lock": '{"version":"5","specifiers":{},'
                                     '"workspace":{"dependencies":["jsr:@example/old@1"]}}',
                        "linked.txt": "ts-libs "+"a"*40+"\n",
                        "deno.jsonc": '{"links":["./vendor/ts-libs"]}'})
        Path("deno.jsonc").write_text("unstaged")
        self.assertEqual(self.plan(), (None, ["deno.lock"]))
        manifest = Path("vendor/ts-libs/deno.json")
        manifest.parent.mkdir(parents=True)
        manifest.write_text("invalid")
        self.assertEqual(self.plan(), (None, ["deno.lock"]))
        manifest.write_text('{"name":"@example/lib","version":"1.0.0","exports":"./mod.ts"}')
        tree, conflicts = self.plan()
        self.assertFalse(conflicts)
        lock = json.loads(git("show", tree+":deno.lock"))
        self.assertEqual(lock["workspace"], {"links": {"jsr:@example/lib@1.0.0": {}}})
        self.assertNotIn("vendor", git("ls-tree", "--name-only", tree))

    def test_do_not_turn_a_lockfile_symlink_into_a_regular_file(self):
        self.histories({"deno.lock": "old"}, {"deno.lock": "new"}, {"deno.lock": None})
        Path("deno.lock").symlink_to("elsewhere")
        self.ours = commit({})
        self.assertEqual(self.plan(), (None, ["deno.lock"]))

    def test_refuse_unrelated_base(self):
        self.histories({"a": "base"}, {"a": "new"}, {})
        for base in [self.ours, "HEAD", "0"*40]:
            with self.assertRaises(SystemExit):
                sync["plan"](self.ours, base, self.tip, [], True)

    def test_dont_guess_on_content_or_migrations(self):
        migration = "libs/server/db/migrations/2027_01_01_0001_a.sql"
        self.histories({"a": "base"}, {"a": "new", migration: "create"}, {"a": "mine"})
        tree, conflicts = self.plan()
        self.assertIsNone(tree)
        self.assertCountEqual(conflicts, ["a", migration])
        self.assertEqual(git("status", "--porcelain"), "")

    def test_resolve_only_independent_stamps_pins_and_deletions(self):
        lock = "i18n/app/es.lock"
        pins = lambda v: '{"imports": {"p": "jsr:@example/p@' + v + '"}}\n'
        a, b, c = [key+"\t"+"0"*16+"\n" for key in "abc"]
        self.histories({lock: a, "deno.jsonc": pins("1.0.0"), "gone": "old"},
                       {lock: a+b, "deno.jsonc": pins("1.9.0"), "gone": "new"},
                       {lock: a+c, "deno.jsonc": pins("1.10.0"), "gone": None})
        self.assertEqual(len(self.plan(False)[1]), 3)
        tree, conflicts = self.plan()
        self.assertFalse(conflicts)
        self.assertEqual(git("show", tree+":"+lock), (a+b+c).strip())
        self.assertEqual(git("show", tree+":deno.jsonc"), pins("1.10.0").strip())
        self.assertEqual(git("show", tree+":.seed/skip"), "gone")
        self.assertNotIn("gone", git("ls-tree", "--name-only", tree))

    def test_merge_independent_feature_stamps(self):
        lock = "i18n/app/billing/de.lock"
        a, b, c = [key+"\t"+"0"*16+"\n" for key in "abc"]
        self.histories({lock: a}, {lock: a+b}, {lock: a+c})
        tree, conflicts = self.plan()
        self.assertFalse(conflicts)
        self.assertEqual(git("show", tree+":"+lock), (a+b+c).strip())

    def test_merge_feature_stamps_but_leave_unrelated_conflicts(self):
        lock = "i18n/app/billing/de.lock"
        other = "i18n/app/billing/sub/de.lock"
        a, b, c = [key+"\t"+"0"*16+"\n" for key in "abc"]
        self.histories({lock: a, other: a}, {lock: a+b, other: a+b}, {lock: a+c, other: a+c})
        self.assertEqual(self.plan()[1], [other])

    def test_competing_stamps_and_other_manifest_edits_remain_conflicts(self):
        lock = "i18n/app/de.lock"
        def files(n):
            return {lock: "a\t"+str(n)*16+"\n", "deno.json": '{"task":"%d.0.0"}' % n}
        self.histories(files(1), files(2), files(3))
        self.assertCountEqual(self.plan()[1], [lock, "deno.json"])

    def test_moved_file_is_not_a_deletion(self):
        self.histories({"old": "old"}, {"old": "fix"}, {"old": None, "new": "old"})
        self.assertEqual(self.plan(), (None, ["old"]))

    def test_woodpecker_only_waits_for_one_whole_pipeline_and_current_head(self):
        self.histories({"a": "old"}, {"a": "new"}, {})
        self.remote()
        statuses = []
        writes = []
        head = None
        stale = False

        def api(path, method="GET", **payload):
            nonlocal head, stale
            if path == "user":
                return {"login": "owner"}
            if "/issues" in path or "/pulls?" in path:
                return []
            if path.endswith("/pulls"):
                head = git("rev-parse", "automation/seed-sync")
                return {"number": 8}
            if path.endswith("/pulls/8"):
                current = self.ours if stale else head
                stale = False
                return {"head": {"sha": current}, "state": "open",
                        "base": {"ref": "main"}, "mergeable_state": "clean"}
            if path.endswith("/status"):
                return {"sha": head, "statuses": statuses}
            if path.endswith("/merge"):
                writes.append(payload["sha"])
                return {"merged": True}
            self.fail(path)

        sync["run"](api, wait=False)
        for name, pipeline in [("ci", 1), ("ci-browser", 2)]:
            statuses.append({"context": "ci/woodpecker/pr/" + name, "state": "success",
                             "target_url": f"https://example.org/pipeline/{pipeline}/1"})
            sync["run"](api, wait=False)
        self.assertFalse(writes)
        statuses[1]["target_url"] = "https://example.org/pipeline/1/2"
        stale = True
        with patch("time.sleep", side_effect=[None]) as sleep:
            sync["run"](api)
            sleep.assert_called_once()
        self.assertEqual(writes, [head])

    def test_manual_commit_stops_publication(self):
        self.histories({"a": "old"}, {"a": "new"}, {})
        self.remote()
        git("branch", "automation/seed-sync", self.ours)
        def api(path, **payload):
            return {"login": "owner"} if path == "user" else []
        with self.assertRaisesRegex(SystemExit, "Manual changes"):
            sync["run"](api, wait=False)

    def test_publish_once_wait_for_checks_and_pin_the_merge(self):
        self.histories({"a": "old"}, {"a": "new"}, {})
        self.ours = commit({".github/workflows/browser.yml": "name: browser"})
        self.remote()
        writes = []
        pulls = []
        green = False

        def api(path, method="GET", **payload):
            if method != "GET":
                writes.append((path, payload))
            if path == "user":
                return {"login": "owner"}
            if "/issues" in path:
                return []
            if "/pulls?" in path:
                return pulls
            if path.endswith("/pulls"):
                head = git("rev-parse", "automation/seed-sync")
                pulls.append({"number": 5, "head": {"sha": head, "repo": {"full_name": "owner/app"}},
                              "base": {"ref": "main"}, "body": payload["body"],
                              "user": {"login": "owner"}, "state": "open", "mergeable_state": "clean"})
                return pulls[0]
            if path.endswith("/pulls/5"):
                return pulls[0]
            if "/actions/workflows/browser.yml/runs?event=pull_request&head_sha=" in path:
                return {"workflow_runs": [{"head_sha": pulls[0]["head"]["sha"],
                                        "conclusion": "success" if green else "failure"}]}
            if path.endswith("/merge"):
                return {"merged": True}
            self.fail(path)

        for _ in range(2):
            sync["run"](api, wait=False)
        self.assertEqual(len(writes), 1)
        head = git("rev-parse", "automation/seed-sync")
        self.assertEqual(git("show", head+":a"), "new")
        self.assertEqual(git("show", head+":.seed/commit"), self.tip)
        green = True
        pulls[0]["mergeable_state"] = "blocked"
        sync["run"](api, wait=False)
        self.assertEqual(len(writes), 1)
        pulls[0]["mergeable_state"] = "clean"
        sync["run"](api, wait=False)
        self.assertEqual(writes[-1][1]["sha"], head)
        self.assertEqual(len(writes), 2)

    def remote(self):
        git("remote", "add", "origin", "https://github.com/owner/app.git")
        git("branch", "seed-main", self.tip)
        git("branch", "-f", "main", self.ours)
        git("clone", "-q", "--bare", ".", "upstream.git")
        git("--git-dir=upstream.git", "update-ref", "refs/heads/main", self.tip)
        git("config", "url." + os.getcwd() + "/upstream.git.insteadOf", "https://github.com/spy4x/seed")
        git("config", "url." + os.getcwd() + ".insteadOf", "https://github.com/owner/app")

    def seed_main(self, *states):
        """One Seed commit per state, "linked" or "unlinked". The product has taken the first."""
        commits = []
        for n, state in enumerate(states):
            linked = state == "linked"
            commits.append(commit({
                "a": str(n), "deno.lock": state,
                "deno.jsonc": '{"links": ["./vendor/ts-libs"]}' if linked else "{}",
                **({"linked.txt": "ts-libs "+"a"*40} if linked else
                   {"linked.txt": None} if Path("linked.txt").exists() else {})}))
        self.base, self.tip = commits[0], commits[-1]
        git("checkout", "-qb", "product", self.base)
        self.ours = commit({".seed/commit": self.base+"\n", ".seed/skip": ""})
        self.remote()
        return commits

    def test_take_the_newest_seed_commit_without_a_linked_library(self):
        held = "linked library"
        for states, taken in [(["unlinked", "unlinked", "linked", "linked"], 1),
                              (["unlinked", "unlinked", "unlinked"], 2),
                              (["unlinked", "linked", "unlinked"], 2),
                              (["linked", "unlinked", "linked"], 1),
                              (["linked", "unlinked"], 1)]:
            with self.subTest(states):
                self.setUp()
                commits = self.seed_main(*states)
                pushed = []

                def api(path, method="GET", **payload):
                    if path == "user":
                        return {"login": "owner"}
                    if path.endswith("/pulls"):
                        pushed.append(git("rev-parse", "automation/seed-sync"))
                        return {"number": 5}
                    if path.endswith("/pulls/5"):
                        return {"state": "closed"}
                    return []

                for _ in range(2):
                    with redirect_stdout(io.StringIO()) as output:
                        sync["run"](api, wait=False)
                    self.assertIn(f"Seed {commits[0]}..{commits[taken]}:", output.getvalue())
                    self.assertEqual(held in output.getvalue(), taken != len(states) - 1)
                self.assertEqual(pushed[0], pushed[1])
                self.assertEqual(git("show", pushed[0]+":.seed/commit"), commits[taken])
                self.assertEqual(git("show", pushed[0]+":a"), str(taken))
                self.assertEqual(git("show", pushed[0]+":deno.jsonc"), "{}")
                self.assertEqual(git("show", pushed[0]+":deno.lock"), "unlinked")
                self.assertNotIn("linked.txt", git("ls-tree", "--name-only", pushed[0]))

    def test_take_nothing_while_every_newer_seed_commit_is_linked(self):
        for states in [["unlinked", "linked", "linked"], ["linked", "linked"]]:
            with self.subTest(states):
                self.setUp()
                self.seed_main(*states)

                def api(path, method="GET", **payload):
                    self.assertEqual(method, "GET")
                    return {"login": "owner"} if path == "user" else []

                with redirect_stdout(io.StringIO()) as output:
                    sync["run"](api, wait=False)
                self.assertIn(f"Seed {self.base}..{self.base}: 0 paths", output.getvalue())
                self.assertIn("linked library", output.getvalue())
                self.assertNotIn("automation/seed-sync", git("branch"))

    def test_refuse_a_base_outside_seed_while_every_newer_commit_is_linked(self):
        self.seed_main("unlinked", "linked")
        for base in [self.ours, "0"*40]:
            commit({".seed/commit": base+"\n"})
            git("branch", "-f", "main", "HEAD")
            with self.assertRaisesRegex(SystemExit, "Restore .seed/commit"):
                sync["run"](self.fail, wait=False)

    def test_take_only_a_fully_tested_seed_commit(self):
        passed = statuses(7)
        split = (statuses(8, ci_browser=None, e2e_full=None, e2e_switched=None) +
                 statuses(7, ci="failure"))
        # Evidence for the two commits after the product's: GitHub jobs passed, Woodpecker statuses.
        for name, older, newer, taken in [
            ("both passed", (True, passed), (True, passed), 2),
            ("newer has no run", (True, passed), (False, []), 1),
            ("newer lacks the GitHub jobs", (True, passed), (False, passed), 1),
            ("newer lacks Woodpecker", (True, passed), (True, []), 1),
            ("newer still runs", (True, passed), (True, statuses(7, e2e_full="pending")), 1),
            *[("newer failed " + w, (True, passed),
               (True, statuses(7, **{w.replace("-", "_"): "failure"})), 1) for w in WORKFLOWS],
            ("newer never started a workflow", (True, passed),
             (True, statuses(7, e2e_full=None)), 1),
            ("two partial pipelines are no full run", (True, passed), (True, split), 1),
            ("a failed rerun keeps the earlier pass", (True, passed),
             (True, statuses(8, ci="failure") + passed), 2),
            ("only a push pipeline passed", (True, passed),
             (True, [{**s, "context": s["context"].replace("cron", "push")} for s in passed]), 1),
            ("none passed", (False, passed), (True, []), 0),
        ]:
            with self.subTest(name):
                self.setUp()
                commits = self.seed_main("unlinked", "unlinked", "unlinked")
                evidence = dict(zip(commits[1:], (older, newer)))
                pushed = []

                def api(path, method="GET", **payload):
                    if path == SEED_RUNS:
                        return {"workflow_runs": [{"head_sha": c} for c, e in evidence.items() if e[0]]}
                    if path.startswith("repos/spy4x/seed/"):
                        found = [c for c in evidence if path ==
                                 f"repos/spy4x/seed/commits/{c}/statuses?per_page=100"]
                        return evidence[found[0]][1]
                    if path == "user":
                        return {"login": "owner"}
                    if path.endswith("/pulls"):
                        pushed.append(git("rev-parse", "automation/seed-sync"))
                        return {"number": 5}
                    if path.endswith("/pulls/5"):
                        return {"state": "closed"}
                    self.assertEqual(method, "GET")
                    return []

                with redirect_stdout(io.StringIO()) as output:
                    select_and_run(api, wait=False)
                    sync["print_tip"](api)
                self.assertIn(f"Seed {commits[0]}..{commits[taken]}:", output.getvalue())
                self.assertEqual("full tests" in output.getvalue(), taken != 2)
                self.assertEqual(output.getvalue().splitlines()[-1], commits[taken])
                if taken:
                    self.assertEqual(git("show", pushed[0]+":.seed/commit"), commits[taken])
                    self.assertEqual(git("show", pushed[0]+":a"), str(taken))
                else:
                    self.assertFalse(pushed)
                    self.assertNotIn("automation/seed-sync", git("branch"))

    def test_one_issue_and_no_branch_on_conflict(self):
        self.histories({"a": "old"}, {"a": "new"}, {"a": "mine"})
        self.remote()
        issues, writes = [], []

        def api(path, method="GET", **payload):
            if path == "user":
                return {"login": "owner"}
            if method == "GET":
                return issues if "/issues" in path else []
            writes.append((method, path))
            # Like GitHub, a PATCH keeps every field it does not send.
            kept = issues[0] if method == "PATCH" else {"number": 3, "user": {"login": "owner"}}
            issues[:] = [{**kept, **payload}]
            return issues[0]

        for _ in range(2):
            sync["run"](api, wait=False)
        self.assertEqual(writes, [("POST", "repos/owner/app/issues")])
        self.assertEqual(issues[0]["labels"], ["p1-tooling"])
        issues[0]["labels"] = ["p2-high", "in-progress"]
        for value in (self.base, self.tip, "    a"):
            self.assertIn(value, issues[0]["body"])
        self.assertNotIn("automation/seed-sync", git("branch"))
        git("--git-dir=upstream.git", "update-ref", "refs/heads/main",
            git("--git-dir=upstream.git", "commit-tree", self.tip+"^{tree}", "-p", self.tip, "-m", "later"))
        sync["run"](api, wait=False)
        self.assertEqual(writes[1:], [("PATCH", "repos/owner/app/issues/3")])
        self.assertEqual(issues[0]["labels"], ["p2-high", "in-progress"])
        git("--git-dir=upstream.git", "update-ref", "refs/heads/main", self.base)
        sync["run"](api, wait=False)
        self.assertEqual(issues[0]["state"], "closed")


if __name__ == "__main__":
    unittest.main()
