"""Real Git trees, with no network access or changes to the caller's checkout."""
import os
from pathlib import Path
import runpy
import subprocess
import tempfile
import unittest

sync = runpy.run_path(str(Path(__file__).with_name("seed-sync.py")))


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
        git("config", "user.email", "test@example.com")
        git("config", "user.name", "Test")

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

    def test_competing_stamps_and_other_manifest_edits_remain_conflicts(self):
        lock = "i18n/app/de.lock"
        def files(n):
            return {lock: "a\t"+str(n)*16+"\n", "deno.json": '{"task":"%d.0.0"}' % n}
        self.histories(files(1), files(2), files(3))
        self.assertCountEqual(self.plan()[1], [lock, "deno.json"])



    def test_publish_once_wait_for_checks_and_pin_the_merge(self):
        self.histories({"a": "old"}, {"a": "new"}, {})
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
            issues[:] = [dict(payload, number=3, user={"login": "owner"})]
            return issues[0]

        for _ in range(2):
            sync["run"](api, wait=False)
        self.assertEqual(writes, [("POST", "repos/owner/app/issues")])
        for value in (self.base, self.tip, "    a"):
            self.assertIn(value, issues[0]["body"])
        self.assertNotIn("automation/seed-sync", git("branch"))
        git("--git-dir=upstream.git", "update-ref", "refs/heads/main",
            git("--git-dir=upstream.git", "commit-tree", self.tip+"^{tree}", "-p", self.tip, "-m", "later"))
        sync["run"](api, wait=False)
        self.assertEqual(writes[-1], ("PATCH", "repos/owner/app/issues/3"))


if __name__ == "__main__":
    unittest.main()
