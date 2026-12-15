/// <reference lib="deno.ns" />
/**
 * Picks `count` distinct loopback ports and prints them on one line. Every listener stays open
 * until all are picked, so the OS cannot hand one port out twice.
 */

export interface PortListener {
  addr: { port: number }
  close(): void
}

export type ListenFn = (options: { hostname: string; port: number }) => PortListener

/** Opens `count` listeners at once, records their ports, then closes every listener. */
export function sparePorts(
  count: number,
  listen: ListenFn = (options) => Deno.listen(options),
): number[] {
  const open: PortListener[] = []
  try {
    for (let i = 0; i < count; i++) {
      open.push(listen({ hostname: `127.0.0.1`, port: 0 }))
    }
    return open.map((listener) => listener.addr.port)
  } finally {
    for (const listener of open) listener.close()
  }
}

if (import.meta.main) {
  const count = Number(Deno.args[0])
  if (!Number.isInteger(count) || count < 1) {
    console.error(`spare_ports needs a positive integer count, got: ${Deno.args[0] ?? ``}`)
    Deno.exit(1)
  }
  console.log(sparePorts(count).join(` `))
}
