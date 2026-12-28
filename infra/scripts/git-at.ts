/// <reference lib="deno.ns" />
/** Runs `git` with `args` in the repository's root; its output, or an error naming the command. */
export type Git = (args: string[]) => Promise<string>

/**
 * `git` run for real, in the repository at `cwd`. A git hook exports `GIT_DIR`, which would make
 * git read another repository, so the flags name this one; they win over the environment. The
 * environment is otherwise kept, as CI's global git config and `fetch` credentials need it.
 */
export function gitAt(cwd: string): Git {
  const where = [`--git-dir=.git`, `--work-tree=.`]
  return async (args) => {
    const output = await new Deno.Command(`git`, {
      args: [...where, ...args],
      cwd,
      stderr: `piped`,
    }).output()
    if (!output.success) {
      throw new Error(
        `git ${args.join(` `)} failed: ${new TextDecoder().decode(output.stderr).trim()}`,
      )
    }
    return new TextDecoder().decode(output.stdout)
  }
}
