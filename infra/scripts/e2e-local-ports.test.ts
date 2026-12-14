/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { type ListenFn, sparePorts } from "./e2e-local-ports.ts"

/**
 * A LIFO port pool: closing a listener puts its port back on top, so a picker that closes one
 * listener before opening the next gets the same port again.
 */
function lifoPool(ports: number[]) {
  const free = [...ports]
  let open = 0
  const listen: ListenFn = () => {
    const port = free.pop()
    if (port === undefined) throw new Error(`no ports left`)
    open++
    let closed = false
    return {
      addr: { port },
      close() {
        if (closed) return
        closed = true
        open--
        free.push(port)
      },
    }
  }
  return { listen, openCount: () => open, free }
}

Deno.test(`sparePorts keeps every listener open until all ports are picked, then closes all of them`, () => {
  const pool = lifoPool([30001, 30002, 30003, 30004, 30005, 30006])

  const picked = sparePorts(6, pool.listen)

  expect(picked).toEqual([30006, 30005, 30004, 30003, 30002, 30001])
  expect(new Set(picked).size).toBe(6)
  expect(pool.openCount()).toBe(0)
})

Deno.test(`sparePorts closes already-opened listeners when a later listen fails`, () => {
  const pool = lifoPool([30001, 30002])

  expect(() => sparePorts(4, pool.listen)).toThrow(`no ports left`)
  expect(pool.openCount()).toBe(0)
})
