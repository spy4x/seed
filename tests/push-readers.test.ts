/// <reference lib="deno.ns" />
/**
 * Keeps `READERS` in `infra/scripts/test-readers.ts` complete: the pre-push hook runs only those
 * test files for a changed blog post or CI file, so a reader missing from the list is not run before
 * a push.
 */
import { expect } from "@std/expect"
import { groupOf, testFiles } from "../infra/scripts/test.ts"
import { READERS } from "../infra/scripts/test-readers.ts"

/** What a test file's text holds when it goes through every file git tracks, naming no folder. */
const WHOLE_TREE = /ls-files|["'`]grep["'`]/

/**
 * What a test file's text names when it may read a blog post or a CI file, and the files that name
 * it or match `WHOLE_TREE` and read none of them, each with what they do instead.
 */
const TOPICS: { named: RegExp; sample: string; others: Record<string, string> }[] = [
  {
    // `blog:social` is the task that prints a post's social texts.
    named: /seed-posts|readSeedPosts|blog:social/,
    sample: `libs/server/blog/seed-posts/x.md`,
    others: {
      "apps/mpa/blog-covers.test.ts": `asks for a file outside the covers folder, by name`,
      "apps/mpa/lighthouse/posts.test.ts": `reads only its own fixture posts`,
      "infra/scripts/test-integration.test.ts": `passes the folder's name to the change selection`,
      "infra/scripts/test.test.ts": `passes paths as examples to the change selection`,
      "libs/server/blog/seed-posts/covers/blog-cover.test.ts": `reads only the covers`,
      "tests/ci-browser-tests.test.ts": `passes a post's path as an example of a change`,
      "tests/ci-lighthouse-paths.test.ts": `lists every path and opens no post`,
      "tests/deno-version.test.ts": `searches every file outside the blog folder`,
      "tests/dockerfile-served.test.ts": `reads only the covers and sharing pictures`,
      "tests/file-size.test.ts": `reads only TypeScript files`,
      "tests/no-lib-back-imports.test.ts": `reads only TypeScript files`,
      "tests/pre-push-hook-readers.test.ts": `makes posts in a repository of its own`,
      "tests/push-readers.test.ts": `is this check`,
    },
  },
  {
    named: /\.woodpecker/,
    sample: `.woodpecker/ci.yml`,
    others: {
      "infra/scripts/test.test.ts": `passes paths as examples to the change selection`,
      "tests/ci-stage-install.test.ts": `names the pipeline in a message it expects`,
      "tests/file-size.test.ts": `reads only TypeScript files`,
      "tests/no-lib-back-imports.test.ts": `reads only TypeScript files`,
      "tests/pre-push-hook-readers.test.ts": `makes CI files in a repository of its own`,
      "tests/pre-push-hook-rules.test.ts": `makes CI files in a repository of its own`,
      "tests/push-readers.test.ts": `is this check`,
    },
  },
]

Deno.test(`every test that names blog posts or CI files is in the pre-push reader list`, async () => {
  const files = (await testFiles()).filter((file) =>
    /\.test\.tsx?$/.test(file) && !file.startsWith(`tests/integration/`)
  )
  const missing: string[] = []
  for (const file of files) {
    const text = await Deno.readTextFile(new URL(`../${file}`, import.meta.url))
    for (const { named, sample, others } of TOPICS) {
      const { tests } = READERS.find(({ pattern }) => pattern.test(sample))!
      if (
        (named.test(text) || WHOLE_TREE.test(text)) && !tests.includes(file) &&
        !Object.hasOwn(others, file)
      ) {
        missing.push(
          `${file} names ${sample}'s folder or lists every tracked file: add it to that entry of READERS in ` +
            `infra/scripts/test-readers.ts if it reads those files, so the pre-push hook runs it, or to ` +
            `that topic's "others" in tests/push-readers.test.ts with the reason.`,
        )
      }
    }
  }
  expect(missing).toEqual([])
})

Deno.test(`every file in the pre-push reader list exists and has a test group`, async () => {
  const files = new Set(await testFiles())
  const broken = READERS.flatMap(({ tests }) => tests)
    .filter((file) => !files.has(file) || !groupOf(file))
    .map((file) =>
      `${file} in READERS (infra/scripts/test-readers.ts) is no test file of a group: fix or remove it.`
    )
  expect(broken).toEqual([])
})
