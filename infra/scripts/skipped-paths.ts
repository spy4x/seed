/**
 * Folders no tree-walking check reads: built or installed code, local data and test output, all
 * git-ignored and written by tools rather than people. Gradle's `build` and `.gradle` appear after
 * an Android build, and their files can be half written or locked while Gradle runs.
 *
 * Each pattern matches a folder by name anywhere in a path, relative or absolute, with either
 * separator, and also every path inside it. Pass the array as `skip` to `@std/fs/walk`, or test a
 * path with `isSkipped` in a walker of your own. No tracked folder has one of these names.
 */
export const SKIPPED_PATHS: RegExp[] = [
  /(^|[\\/])(node_modules|dist|build|\.gradle|\.vite|\.volumes|\.git|\.deno-cache)([\\/]|$)/,
  // Playwright's results and reports; e2e-local.sh also copies its configuration into e2e/results.
  /(^|[\\/])(results|report|playwright-report)([\\/]|$)/,
  // Tests make these under tests/ and remove them, maybe while another run walks the checkout.
  /(^|[\\/])\.scratch-[^\\/]*([\\/]|$)/,
]

/** Whether a walker skips `path`, a folder or a file inside one of the skipped folders. */
export function isSkipped(path: string): boolean {
  return SKIPPED_PATHS.some((pattern) => pattern.test(path))
}
