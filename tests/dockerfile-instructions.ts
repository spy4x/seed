/** The instructions of a Dockerfile: comments dropped, lines ending in `\` joined to the next. */
export function instructions(dockerfile: string): string[] {
  return dockerfile.replace(/\\\r?\n/g, " ").split(/\r?\n/).map((line) => line.trim())
    .filter((line) => line !== "" && !line.startsWith("#"))
}
