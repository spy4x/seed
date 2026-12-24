/**
 * Preload of the app's test groups (`deno test --preload`): every test file gets Web Lock names of
 * its own, as if it were a browser of its own.
 *
 * `deno test --parallel` runs its files in one process, which has one lock table. In Deno 2.9.7 a
 * file that ends after its queued request was granted, but before it picked the grant up, never
 * releases the lock, and every other file that asks for that name waits for ever.
 */

import { uuidV7 } from "@spy4x/platform/universal/uuid"

const file = uuidV7()

navigator.locks.request = new Proxy(navigator.locks.request, {
  apply: (request, locks, [name, ...rest]) =>
    Reflect.apply(request, locks, [`${file}:${name}`, ...rest]),
})
