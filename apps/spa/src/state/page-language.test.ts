import { expect } from "@std/expect"
import { it } from "@std/testing/bdd"

it(`takes a link's language before the language setting reads the device's choice`, async () => {
  const stored = new Map<string, string>()
  const fakes = {
    location: { href: `https://app.example.com/sign-up?lang=de` },
    history: { state: null, replaceState: () => {} },
    localStorage: {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value),
      removeItem: (key: string) => stored.delete(key),
    },
  }
  const real = Object.keys(fakes).map((name) =>
    [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const
  )
  try {
    for (const [name, value] of Object.entries(fakes)) {
      Object.defineProperty(globalThis, name, { value, configurable: true })
    }
    const { pageLanguage } = await import(`./page-language.ts`)
    expect(pageLanguage.current.value).toBe(`de`)
    pageLanguage.stop()
  } finally {
    for (const [name, descriptor] of real) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor)
      else Reflect.deleteProperty(globalThis, name)
    }
  }
})
