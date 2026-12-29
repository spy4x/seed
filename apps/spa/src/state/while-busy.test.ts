import { expect } from "@std/expect"
import { it } from "@std/testing/bdd"
import { stub } from "@std/testing/mock"
import { FakeTime } from "@std/testing/time"
import { ReadRefused } from "@spy4x/realtime/read-cache"
import { whileBusy } from "./while-busy.ts"

it(`reads refused together come back at different moments, none before a second`, async () => {
  const time = new FakeTime()
  const draws = [0, 0.5]
  const random = stub(Math, `random`, () => draws.shift()!)
  try {
    const asked: string[] = []
    const read = (name: string) => () => {
      asked.push(name)
      return asked.length > 2
        ? Promise.resolve()
        : Promise.reject(new ReadRefused(`Too many large reads are open`, 429))
    }
    const both = [whileBusy(read(`a`)), whileBusy(read(`b`))]

    await time.tickAsync(999)
    expect(asked).toEqual([`a`, `b`])
    await time.tickAsync(1)
    expect(asked).toEqual([`a`, `b`, `a`])
    await time.tickAsync(250)
    expect(asked).toEqual([`a`, `b`, `a`, `b`])
    await Promise.all(both)
  } finally {
    random.restore()
    time.restore()
  }
})
