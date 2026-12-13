import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { UserRole } from "@domain/identity"
import {
  askNewPassword,
  createOperator,
  OPERATOR_CREATE_USAGE,
  operatorCreateMessage,
  OperatorCreateOutcome,
  type OperatorCreatePorts,
  parseOperatorCreateArgs,
  readSecret,
  type SecretInput,
} from "./operator-create.ts"

const PASSWORD = `correct horse battery`

/** People by address, with their role and proven state, and what the ports were asked to do. */
function fakeDatabase(
  people: Record<string, UserRole> = {},
  password: string | null = PASSWORD,
  unproven: readonly string[] = [],
) {
  const ids = new Map(Object.keys(people).map((address, index) => [address, index + 1]))
  const proven = new Set(Object.keys(people).filter((address) => !unproven.includes(address)))
  const calls: string[] = []
  const ports: OperatorCreatePorts = {
    raise: (address) => {
      calls.push(`raise ${address}`)
      const previous = people[address]
      if (previous === undefined) return Promise.resolve(null)
      people[address] = UserRole.ADMIN
      return Promise.resolve({ id: ids.get(address)!, previous })
    },
    prove: (address, userId) => {
      calls.push(`prove ${address} #${userId}`)
      if (ids.get(address) !== userId || proven.has(address)) return Promise.resolve(false)
      proven.add(address)
      return Promise.resolve(true)
    },
    askPassword: () => {
      calls.push(`ask`)
      return Promise.resolve(password)
    },
    create: (address, given) => {
      calls.push(`create ${address} ${given === password ? `with the typed password` : given}`)
      ids.set(address, ids.size + 1)
      people[address] = UserRole.VIEWER
      return Promise.resolve()
    },
  }
  return { ports, people, proven, calls }
}

/** A terminal or a pipe that hands over `chunks` one read at a time. */
function fakeInput(chunks: string[], terminal: boolean) {
  const raw: boolean[] = []
  const queue = chunks.map((chunk) => new TextEncoder().encode(chunk))
  const input: SecretInput = {
    isTerminal: () => terminal,
    setRaw: (on) => void raw.push(on),
    read: (buffer) => {
      const next = queue.shift()
      if (!next) return Promise.resolve(null)
      buffer.set(next)
      return Promise.resolve(next.length)
    },
  }
  return { input, raw }
}

describe(`operator:create arguments`, () => {
  it(`takes one address and normalises it as sign-up does`, () => {
    expect(parseOperatorCreateArgs([` Seller@Example.COM `])).toBe(`seller@example.com`)
  })

  it(`refuses a password given as a second argument, no address and a wrong one`, () => {
    expect(parseOperatorCreateArgs([`seller@example.com`, PASSWORD])).toBe(null)
    expect(parseOperatorCreateArgs([])).toBe(null)
    expect(parseOperatorCreateArgs([`seller`])).toBe(null)
    expect(OPERATOR_CREATE_USAGE).toContain(`never an argument`)
  })
})

describe(`createOperator`, () => {
  it(`creates an unknown address with the typed password and makes it an administrator`, async () => {
    const { ports, people, proven, calls } = fakeDatabase()
    const result = await createOperator(`seller@example.com`, ports)

    expect(result).toEqual({ outcome: OperatorCreateOutcome.Created, id: 1 })
    expect(people[`seller@example.com`]).toBe(UserRole.ADMIN)
    expect(proven.has(`seller@example.com`)).toBe(true)
    expect(calls).toEqual([
      `raise seller@example.com`,
      `ask`,
      `create seller@example.com with the typed password`,
      `raise seller@example.com`,
      `prove seller@example.com #1`,
    ])
  })

  it(`changes nothing on a second run and asks for no password`, async () => {
    const { ports, calls } = fakeDatabase()
    await createOperator(`seller@example.com`, ports)
    calls.length = 0

    expect(await createOperator(`seller@example.com`, ports)).toEqual({
      outcome: OperatorCreateOutcome.Unchanged,
      id: 1,
    })
    expect(calls).toEqual([`raise seller@example.com`, `prove seller@example.com #1`])
  })

  it(`raises an existing person to administrator without asking for or changing a password`, async () => {
    const { ports, people, calls } = fakeDatabase({ "ops@example.com": UserRole.OPERATOR })

    expect(await createOperator(`ops@example.com`, ports)).toEqual({
      outcome: OperatorCreateOutcome.Raised,
      id: 1,
    })
    expect(people[`ops@example.com`]).toBe(UserRole.ADMIN)
    expect(calls).toEqual([`raise ops@example.com`, `prove ops@example.com #1`])
  })

  // spy4x/seed#1618: a crash between signUp and prove leaves an unproven account; rerunning proves it.
  it(`proves an existing unproven address on a rerun, whether viewer or administrator (#1618)`, async () => {
    const halfCreated = fakeDatabase(
      { "seller@example.com": UserRole.VIEWER },
      PASSWORD,
      [`seller@example.com`],
    )
    expect(await createOperator(`seller@example.com`, halfCreated.ports)).toEqual({
      outcome: OperatorCreateOutcome.Raised,
      id: 1,
    })
    expect(halfCreated.people[`seller@example.com`]).toBe(UserRole.ADMIN)
    expect(halfCreated.proven.has(`seller@example.com`)).toBe(true)
    expect(halfCreated.calls).toEqual([`raise seller@example.com`, `prove seller@example.com #1`])

    const unprovenAdmin = fakeDatabase(
      { "admin@example.com": UserRole.ADMIN },
      PASSWORD,
      [`admin@example.com`],
    )
    const proved = await createOperator(`admin@example.com`, unprovenAdmin.ports)
    expect(proved).toEqual({ outcome: OperatorCreateOutcome.Proved, id: 1 })
    expect(unprovenAdmin.proven.has(`admin@example.com`)).toBe(true)
    expect(operatorCreateMessage(`admin@example.com`, proved)).toContain(`proven`)
    expect(await createOperator(`admin@example.com`, unprovenAdmin.ports)).toEqual({
      outcome: OperatorCreateOutcome.Unchanged,
      id: 1,
    })
  })

  it(`creates nothing for a password sign-up would refuse, or none at all`, async () => {
    for (const password of [`short`, `x`.repeat(51), null]) {
      const { ports, people, calls } = fakeDatabase({}, password)
      const result = await createOperator(`seller@example.com`, ports)

      expect(`error` in result).toBe(true)
      expect(people).toEqual({})
      expect(calls).toEqual([`raise seller@example.com`, `ask`])
    }
  })

  it(`prints the address and the role, and never the password, whatever happened`, async () => {
    const runs: [Record<string, UserRole>, string][] = [
      [{}, PASSWORD],
      [{ "seller@example.com": UserRole.VIEWER }, PASSWORD],
      [{}, `short`],
    ]
    for (const [people, password] of runs) {
      const { ports } = fakeDatabase({ ...people }, password)
      const result = await createOperator(`seller@example.com`, ports)
      const message = operatorCreateMessage(`seller@example.com`, result)

      expect(message).not.toContain(password)
      if (`error` in result) continue
      expect(message).toContain(`seller@example.com`)
      expect(message).toContain(`administrator`)
    }
  })
})

describe(`readSecret`, () => {
  it(`turns echo off on a terminal and writes only the prompt and a line break`, async () => {
    const { input, raw } = fakeInput([`corr`, `ect horse battery\r`], true)
    const written: string[] = []

    expect(await readSecret(input, (text) => written.push(text), `Password: `)).toBe(PASSWORD)
    expect(raw).toEqual([true, false])
    expect(written).toEqual([`Password: `, `\n`])
  })

  it(`takes Backspace, and answers null to Ctrl+C with echo back on`, async () => {
    const typo = fakeInput([`pass\u007fs-word\n`], true)
    expect(await readSecret(typo.input, () => {}, ``)).toBe(`pass-word`)

    const cancelled = fakeInput([`secret\u0003more\r`], true)
    expect(await readSecret(cancelled.input, () => {}, ``)).toBe(null)
    expect(cancelled.raw).toEqual([true, false])
  })

  it(`drops arrow keys from the password instead of storing their escape sequences`, async () => {
    const { input } = fakeInput([`abc\u001b[Dd\r`], true)
    expect(await readSecret(input, () => {}, ``)).toBe(`abcd`)
  })

  it(`reads the first line from a pipe without touching the terminal`, async () => {
    const { input, raw } = fakeInput([`${PASSWORD}\nsomething else\n`], false)

    expect(await readSecret(input, () => {}, ``)).toBe(PASSWORD)
    expect(raw).toEqual([])
  })
})

describe(`askNewPassword`, () => {
  it(`asks twice on a terminal and gives no password when the two differ`, async () => {
    const same = fakeInput([`${PASSWORD}\r`, `${PASSWORD}\r`], true)
    expect(await askNewPassword(same.input, () => {})).toBe(PASSWORD)

    const differ = fakeInput([`${PASSWORD}\r`, `correct horse battery staple\r`], true)
    const written: string[] = []
    expect(await askNewPassword(differ.input, (text) => written.push(text))).toBe(null)
    expect(written.join(``)).not.toContain(PASSWORD)
  })

  it(`asks once from a pipe`, async () => {
    const { input } = fakeInput([`${PASSWORD}\n`], false)
    expect(await askNewPassword(input, () => {})).toBe(PASSWORD)
  })
})
