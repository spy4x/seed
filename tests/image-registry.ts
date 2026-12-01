/**
 * Whether an image name says which registry it comes from: its first path part is a host, that is
 * it holds a dot or a port, or is `localhost` (`docker.io/valkey/valkey`, `localhost/app/x`). A
 * short name such as `valkey/valkey` is looked up in whatever registries the machine searches, so
 * it can pull nothing, or a stranger's image. A part that still holds a variable names no host.
 */
export function namesRegistry(image: string): boolean {
  const host = image.includes(`/`) ? image.split(`/`)[0] : ``
  return /[.:]/.test(host) && !host.includes(`$`) || host === `localhost`
}
