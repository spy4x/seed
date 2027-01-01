import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type { TelegramConversationStore } from "@spy4x/integrations/telegram"
import { GroupSelectedQuery } from "@domain/groups"
import { type Actor, UserMFAStatus } from "@domain/identity"
import { NoteListQuery } from "@domain/notes"
import type { TelegramAccountLabel } from "@server/auth/telegram.ts"
import { botText, createSeedBot, menuCommands, type TelegramLinkService } from "./bot.ts"
import { createTelegramProduct } from "./commands.ts"
import { NOTES_OFF } from "@server/notes/setup.ts"
import deApp from "@i18n/app/de.ts"
import type { TelegramAccountHandler, TelegramProduct } from "./extension.ts"
import {
  callbackUpdate,
  fakeTelegram,
  type FakeTelegramAnswer,
  TELEGRAM_USER_ID,
  textUpdate,
} from "./fake-telegram.ts"

const USER_ID = 42
const CODE = `42_${`a`.repeat(32)}`
const groupId = `7b6d8d6c-1af5-7f04-8ae4-b1ee5d111002`
const ADA: TelegramAccountLabel = { firstName: `Ada`, maskedAddress: `a•••@example.com` }
const ASK =
  `Press "Link" only if it's your own account. If you didn't ask for this, ignore this message.`
const BOT_TEXT = botText(`en`)
/** A value as the bot isolates it inside a message: between FSI and PDI. */
const iso = (value: string) => `\u2068${value}\u2069`

/**
 * Links kept in memory: a code works once and only from its Telegram user's "Link" press, as the
 * database's do.
 */
function memoryLinks(linked = false, label = ADA) {
  const codes = new Set([CODE])
  const tokens = new Map<string, number>()
  let owner: number | null = linked ? TELEGRAM_USER_ID : null
  const links: TelegramLinkService & { linked: () => boolean } = {
    linked: () => owner !== null,
    account: (telegramUserId) =>
      Promise.resolve(
        telegramUserId === owner
          ? { userId: USER_ID, firstName: label.firstName, mfa: UserMFAStatus.NOT_CONFIGURED }
          : null,
      ),
    prepare: (code, telegramUserId) => {
      if (!codes.delete(code)) return Promise.resolve(null)
      const token = `${USER_ID}_${tokens.size}`
      tokens.set(token, telegramUserId)
      return Promise.resolve({ ...label, token })
    },
    spend: (code) => (codes.delete(code), Promise.resolve()),
    link: (token, telegramUserId) => {
      if (tokens.get(token) !== telegramUserId) return Promise.resolve(`stale`)
      tokens.delete(token)
      owner = telegramUserId
      return Promise.resolve(`linked`)
    },
    unlink: (telegramUserId) => {
      const was = owner === telegramUserId
      if (was) owner = null
      return Promise.resolve(was)
    },
  }
  return links
}

function bot(
  {
    links = memoryLinks(),
    product = { commands: [] },
    store,
    log,
    answer,
  }: {
    links?: TelegramLinkService
    product?: TelegramProduct
    store?: TelegramConversationStore
    log?: (message: string, detail?: unknown) => void
    answer?: FakeTelegramAnswer
  } = {},
) {
  const telegram = fakeTelegram(answer)
  const seed = createSeedBot({
    client: telegram.client,
    username: `seed_bot`,
    store,
    webAppUrl: `https://app.example.com`,
    links,
    product,
    ...(log ? { log } : {}),
  })
  /** The data of the "Link" button in the last message that had one. */
  const button = () => {
    const withButton = telegram.calls.filter((call) => call.params.reply_markup).at(-1)
    const markup = withButton?.params.reply_markup as
      | { inline_keyboard: { callback_data: string }[][] }
      | undefined
    return markup?.inline_keyboard[0][0].callback_data ?? ``
  }
  return {
    ...telegram,
    button,
    media: (kind: `voice` | `photo`, chat = `private`, sender = true) => {
      const update = textUpdate(``, { chat })
      const message = update.message!
      delete message.text
      if (!sender) delete message.from
      if (kind === `voice`) {
        message.voice = { file_id: `voice`, file_unique_id: `v`, duration: 2 }
      } else {
        message.photo = [{ file_id: `photo`, file_unique_id: `p`, width: 90, height: 60 }]
      }
      return seed.handleUpdate(update)
    },
    handle: (text: string, chat?: string, language?: string) =>
      seed.handleUpdate(textUpdate(text, { chat, language })),
    press: (data: string, options?: Parameters<typeof callbackUpdate>[1]) =>
      seed.handleUpdate(callbackUpdate(data, options)),
  }
}

describe(`Seed's Telegram bot`, () => {
  it(`names the account a /start code links to by first name and masked address, and links only after the Link press`, async () => {
    const links = memoryLinks()
    const { handle, press, button, sent } = bot({ links })

    await handle(`/start ${CODE}`)
    expect(links.linked()).toBe(false)
    expect(sent()).toEqual([
      `Link this Telegram to ${iso(`Ada`)}'s account on ${iso(`app.example.com`)} (${
        iso(`a•••@example.com`)
      })? ${ASK}`,
    ])

    await press(button())
    expect(links.linked()).toBe(true)
    expect(sent().at(-1)).toBe(BOT_TEXT.linked)
  })

  it(`says so when the account a code links to has neither a first name nor an address`, async () => {
    const { handle, sent } = bot({
      links: memoryLinks(false, { firstName: ``, maskedAddress: null }),
    })

    await handle(`/start ${CODE}`)
    expect(sent()).toEqual([
      `Link this Telegram to an account on ${iso(`app.example.com`)} with no name or email? ${ASK}`,
    ])
  })

  it(`names an account with an address and no first name by the masked address alone`, async () => {
    const { handle, sent } = bot({
      links: memoryLinks(false, { firstName: ``, maskedAddress: `a•••@example.com` }),
    })

    await handle(`/start ${CODE}`)
    expect(sent()).toEqual([
      `Link this Telegram to an account on ${iso(`app.example.com`)} (${
        iso(`a•••@example.com`)
      })? ${ASK}`,
    ])
  })

  it(`names an account with a first name and no address by the name alone`, async () => {
    const { handle, sent } = bot({
      links: memoryLinks(false, { firstName: `Ada`, maskedAddress: null }),
    })

    await handle(`/start ${CODE}`)
    expect(sent()).toEqual([
      `Link this Telegram to ${iso(`Ada`)}'s account on ${iso(`app.example.com`)}? ${ASK}`,
    ])
  })

  it(`asks and labels the Link button in the Telegram user's language`, async () => {
    const { handle, sent, calls } = bot()

    await handle(`/start ${CODE}`, undefined, `ru`)

    expect(sent()).toEqual([botText(`ru`).confirm(ADA, `app.example.com`)])
    expect(sent()[0]).toContain(`«Привязать»`)
    const markup = calls.at(-1)?.params.reply_markup as { inline_keyboard: { text: string }[][] }
    expect(markup.inline_keyboard[0][0].text).toBe(`Привязать`)
  })

  it(`answers in English when Telegram reports a language the app does not offer`, async () => {
    const { handle, sent } = bot()

    await handle(`/link`, undefined, `it`)

    expect(sent()).toEqual([BOT_TEXT.howToLink(`https://app.example.com/profile/notifications`)])
  })

  it(`answers in English when Telegram reports no language`, async () => {
    const { handle, sent } = bot()

    await handle(`/link`)

    expect(sent()).toEqual([
      `To link your account, open ${
        iso(`https://app.example.com/profile/notifications`)
      }, choose "Link Telegram" and send me the code it shows.`,
    ])
  })

  it(`names the app's Link Telegram button as the app shows it in the Telegram user's language`, async () => {
    const { handle, sent } = bot()

    await handle(`/link`, undefined, `de`)

    expect(sent()[0]).toContain(`„${deApp[`ProfileTelegram.link`]}“`)
  })

  it(`isolates the settings address, so it reads left to right inside Arabic`, async () => {
    const { handle, sent } = bot()

    await handle(`/link`, undefined, `ar`)

    expect(sent()[0]).toContain(`افتح ${iso(`https://app.example.com/profile/notifications`)}،`)
  })

  it(`greets a linked person on /start with their isolated name, and without one when blank`, async () => {
    const named = bot({ links: memoryLinks(true) })
    await named.handle(`/start`)
    await named.handle(`/start`, undefined, `ar`)

    expect(named.sent()).toEqual([
      `Hi ${iso(`Ada`)}! Your account is linked. Send /help to see what I can do.`,
      `مرحبًا ${iso(`Ada`)}! حسابك مرتبط. أرسل /help لترى ما يمكنني فعله.`,
    ])

    const nameless = bot({ links: memoryLinks(true, { firstName: ``, maskedAddress: null }) })
    await nameless.handle(`/start`)
    expect(nameless.sent()).toEqual([
      `Hi! Your account is linked. Send /help to see what I can do.`,
    ])

    const unlinked = bot()
    await unlinked.handle(`/start`)
    expect(unlinked.sent()).toEqual([
      BOT_TEXT.howToLink(`https://app.example.com/profile/notifications`),
    ])
  })

  it(`answers a used Link button as a stale button, not as a mistyped code, and links nothing more`, async () => {
    const links = memoryLinks()
    const { handle, press, button, sent } = bot({ links })
    await handle(`/link ${CODE}`)
    const used = button()
    await press(used)
    await links.unlink(TELEGRAM_USER_ID)

    await press(used)

    expect(links.linked()).toBe(false)
    expect(sent().at(-1)).toBe(BOT_TEXT.stale)
    expect(BOT_TEXT.stale).not.toBe(BOT_TEXT.invalid)
  })

  it(`takes the Link button off its message once it is pressed, whatever the press ends in`, async () => {
    const links = memoryLinks()
    const { handle, press, button, calls } = bot({ links })
    await handle(`/link ${CODE}`)
    const data = button()

    await press(data)
    await press(data)

    const removals = calls.filter((call) => call.method === `editMessageReplyMarkup`)
    expect(removals).toHaveLength(2)
    for (const removal of removals) {
      expect(removal.params.chat_id).toBe(TELEGRAM_USER_ID)
      expect(typeof removal.params.message_id).toBe(`number`)
      expect(removal.params.reply_markup).toBeUndefined()
    }
  })

  it(`answers a Link press before taking the button off, so a slow edit cannot delay the reply`, async () => {
    const links = memoryLinks()
    const { handle, press, button, calls } = bot({ links })
    await handle(`/link ${CODE}`)
    const before = calls.length

    await press(button())

    const methods = calls.slice(before).map((call) => call.method)
    const reply = methods.indexOf(`sendMessage`)
    const remove = methods.indexOf(`editMessageReplyMarkup`)
    expect(reply).toBeGreaterThanOrEqual(0)
    expect(remove).toBeGreaterThan(reply)
  })

  it(`links nothing when another Telegram user presses the Link button`, async () => {
    const links = memoryLinks()
    const { handle, press, button, sent } = bot({ links })
    await handle(`/link ${CODE}`)

    await press(button(), { from: TELEGRAM_USER_ID + 1 })

    expect(links.linked()).toBe(false)
    expect(sent().at(-1)).toBe(BOT_TEXT.stale)
  })

  it(`ignores a Link button press from a group chat, leaving the button live for a private chat`, async () => {
    const links = memoryLinks()
    const { handle, press, button, sent, calls } = bot({ links })
    await handle(`/link ${CODE}`)
    const data = button()
    const before = calls.length

    await press(data, { chat: `group` })

    expect(links.linked()).toBe(false)
    expect(
      calls.slice(before).filter(({ method }) =>
        method === `sendMessage` || method === `editMessageReplyMarkup`
      ),
    ).toEqual([])

    await press(data)
    expect(links.linked()).toBe(true)
    expect(sent().at(-1)).toBe(BOT_TEXT.linked)
  })

  it(`refuses a code used once already, and offers no Link button for it`, async () => {
    const links = memoryLinks()
    const { handle, press, button, sent, calls } = bot({ links })
    await handle(`/link ${CODE}`)
    await press(button())
    await links.unlink(TELEGRAM_USER_ID)
    const buttons = calls.filter((call) => call.params.reply_markup).length

    await handle(`/link ${CODE}`)

    expect(links.linked()).toBe(false)
    expect(sent().at(-1)).toBe(BOT_TEXT.invalid)
    expect(calls.filter((call) => call.params.reply_markup)).toHaveLength(buttons)
  })

  it(`spends a code sent in a group, where others could read it, and links nothing`, async () => {
    const links = memoryLinks()
    const { handle, sent } = bot({ links })

    await handle(`/link ${CODE}`, `group`)
    await handle(`/link ${CODE}`)

    expect(links.linked()).toBe(false)
    expect(sent()).toEqual([BOT_TEXT.codeSpent, BOT_TEXT.invalid])
  })

  it(`unlinks with /unlink, after which a product command no longer acts`, async () => {
    const acted: Actor[] = []
    const { handle, sent } = bot({
      links: memoryLinks(true),
      product: {
        commands: [{
          name: `ping`,
          description: `Ping`,
          handler: (_ctx, a) => acted.push(a.actor),
        }],
      },
    })

    await handle(`/unlink`)
    await handle(`/ping`)

    expect(acted).toEqual([])
    expect(sent()[0]).toBe(BOT_TEXT.unlinked)
    expect(sent()[1]).toContain(BOT_TEXT.notLinked)
    expect(sent()[1]).toContain(`https://app.example.com/profile/notifications`)
  })

  it(`answers a product command in a group with the private-chat note, and runs nothing`, async () => {
    const acted: number[] = []
    const { handle, sent } = bot({
      links: memoryLinks(true),
      product: {
        commands: [{
          name: `ping`,
          description: `Ping`,
          handler: (_ctx, a) => acted.push(a.userId),
        }],
      },
    })

    await handle(`/ping`, `group`)

    expect(acted).toEqual([])
    expect(sent()).toEqual([BOT_TEXT.privateOnly])
  })

  it(`keeps Seed's /unlink, once in the menu, when a product registers a command of that name`, async () => {
    const acted: number[] = []
    const links = memoryLinks(true)
    const { handle, sent } = bot({
      links,
      product: {
        commands: [{
          name: `unlink`,
          description: `Mine`,
          handler: (_ctx, a) => acted.push(a.userId),
        }],
      },
    })

    await handle(`/unlink`)

    expect(acted).toEqual([])
    expect(links.linked()).toBe(false)
    expect(sent()).toEqual([BOT_TEXT.unlinked])
    expect(
      menuCommands({ commands: [{ name: `unlink`, description: `Mine`, handler: () => {} }] })
        .filter(({ command }) => command === `unlink`),
    ).toHaveLength(1)
  })

  it(`lists the product's commands before Seed's in /help and in the command menu`, async () => {
    const product = {
      commands: [{ name: `add`, description: `Add a transaction`, handler: () => {} }],
    }
    const { handle, sent } = bot({ product })

    await handle(`/help`)

    expect(menuCommands(product).map((command) => command.command)).toEqual([
      `add`,
      `link`,
      `unlink`,
      `help`,
    ])
    expect(sent()[0]).toBe(
      `/add - Add a transaction\n/link - Link your account with a code from the app\n` +
        `/unlink - Stop this chat acting for your account\n/help - What I can do`,
    )
  })
})

for (const kind of [`voice`, `photo`] as const) {
  describe(`Telegram media: ${kind}`, () => {
    const other = kind === `voice` ? `photo` : `voice`
    const unexpected = () => {
      throw new Error(`unexpected media handler`)
    }
    const product = { commands: [], voice: unexpected, photo: unexpected }

    it(`passes each private message and the linked account to its handler once`, async () => {
      const received: unknown[] = []
      const handler: TelegramAccountHandler = (ctx, account) => {
        const message = ctx.update.message!
        const file = message.voice?.file_id ?? message.photo?.[0].file_id
        received.push([file, account.userId, account.actor.userId])
      }
      const { media } = bot({
        links: memoryLinks(true),
        product: { ...product, [kind]: handler },
      })
      await media(kind)
      await media(kind)
      expect(received).toEqual([[kind, USER_ID, USER_ID], [kind, USER_ID, USER_ID]])
    })

    it(`gives an unlinked sender the linking steps without running the handler`, async () => {
      const { media, sent } = bot({ product })
      await media(kind)
      expect(sent()).toEqual([
        `${BOT_TEXT.notLinked} ${
          BOT_TEXT.howToLink(`https://app.example.com/profile/notifications`)
        }`,
      ])
    })

    it(`ignores groups silently even for a linked sender`, async () => {
      const { media, calls } = bot({ links: memoryLinks(true), product })
      await media(kind, `group`)
      expect(calls).toEqual([])
    })

    it(`stays silent without media handlers`, async () => {
      const { media, calls } = bot()
      await media(kind)
      expect(calls).toEqual([])
    })

    it(`registers a single handler independently`, async () => {
      const { media, calls } = bot({
        links: memoryLinks(true),
        product: { commands: [], [kind]: unexpected },
      })
      await media(other)
      expect(calls).toEqual([])
      await expect(media(kind)).rejects.toThrow(`unexpected media handler`)
    })

    it(`ignores a message without a sender`, async () => {
      const { media, calls } = bot({ product })
      await media(kind, `private`, false)
      expect(calls).toEqual([])
    })
  })
}

describe(`the example product command /notes`, () => {
  it(`answers with the newest notes of the linked person's selected group, read as them`, async () => {
    const queries: unknown[] = []
    const queryBus = {
      execute: (query: unknown) => {
        queries.push(query)
        if (query instanceof GroupSelectedQuery) return Promise.resolve({ groupId, version: 1 })
        return Promise.resolve({
          notes: [{ title: `Groceries` }, { title: `` }],
          nextPageKey: null,
        })
      },
    } as unknown as Parameters<typeof createTelegramProduct>[0]["queryBus"]
    const { handle, sent } = bot({
      links: memoryLinks(true),
      product: createTelegramProduct({ queryBus }),
    })

    await handle(`/notes`)

    expect(sent()).toEqual([`• Groceries\n• Untitled`])
    const list = queries[1] as NoteListQuery
    expect(list).toBeInstanceOf(NoteListQuery)
    expect(list.data.groupId).toBe(groupId)
    expect(list.data.actor.userId).toBe(USER_ID)
  })
})

describe(`the example product command /notes with the notes off`, () => {
  it(`is not offered, so the bot reads no note`, () => {
    const queryBus = {
      execute: () => Promise.reject(new Error(`no query may run`)),
    } as unknown as Parameters<typeof createTelegramProduct>[0]["queryBus"]

    expect(createTelegramProduct({ queryBus, notes: NOTES_OFF }).commands).toEqual([])
  })
})

function failingStore(failOn: (`get` | `set` | `del`)[] = [`get`, `set`, `del`]) {
  const error = new Error(`Valkey unavailable`)
  const store: TelegramConversationStore = {
    get: () => failOn.includes(`get`) ? Promise.reject(error) : Promise.resolve(null),
    set: () => failOn.includes(`set`) ? Promise.reject(error) : Promise.resolve(),
    del: () => failOn.includes(`del`) ? Promise.reject(error) : Promise.resolve(),
  }
  return { store, error }
}

describe(`/unlink when the conversation store fails`, () => {
  it(`unlinks in the database, logs a warning, and replies unlinked when del fails`, async () => {
    const logs: { message: string; detail?: unknown }[] = []
    const links = memoryLinks(true)
    const { store } = failingStore([`del`])
    const { handle, sent } = bot({
      links,
      store,
      log: (message, detail) => logs.push({ message, detail }),
    })

    await handle(`/unlink`)

    expect(links.linked()).toBe(false)
    expect(sent()).toEqual([BOT_TEXT.unlinked])
    expect(logs.some((entry) => entry.message.includes(`warn:`))).toBe(true)
  })

  it(`unlinks even with a product conversation registered when get and del both fail`, async () => {
    const logs: { message: string; detail?: unknown }[] = []
    const links = memoryLinks(true)
    const { store } = failingStore([`get`, `del`])
    const { handle, sent } = bot({
      links,
      store,
      log: (message, detail) => logs.push({ message, detail }),
      product: {
        commands: [],
        conversations: {
          wizard: {
            first: () => ({ done: true }),
          },
        },
      },
    })

    await handle(`/unlink`)

    expect(links.linked()).toBe(false)
    expect(sent()).toEqual([BOT_TEXT.unlinked])
    expect(logs.length).toBeGreaterThanOrEqual(2)
    expect(logs.every((entry) => entry.message.includes(`warn:`))).toBe(true)
  })

  it(`replies notLinked and logs a warning when not linked and the store fails`, async () => {
    const logs: { message: string; detail?: unknown }[] = []
    const links = memoryLinks(false)
    const { store } = failingStore([`del`])
    const { handle, sent } = bot({
      links,
      store,
      log: (message, detail) => logs.push({ message, detail }),
    })

    await handle(`/unlink`)

    expect(links.linked()).toBe(false)
    expect(sent()).toEqual([BOT_TEXT.notLinked])
    expect(logs.some((entry) => entry.message.includes(`warn:`))).toBe(true)
  })
})

describe(`refused Telegram replies`, () => {
  it(`logs a warning with code and reason, without message text, when a Seed command reply is refused`, async () => {
    const logs: { message: string; detail?: unknown }[] = []
    const { handle } = bot({
      log: (message, detail) => logs.push({ message, detail }),
      answer: (call) =>
        call.method === `sendMessage`
          ? {
            status: 403,
            body: {
              ok: false,
              error_code: 403,
              description: `Forbidden: bot was blocked by the user`,
            },
          }
          : { status: 200, body: { ok: true, result: true } },
    })

    await handle(`/help`)

    expect(logs).toHaveLength(1)
    expect(logs[0].message).toContain(`warn: a Telegram reply was refused: http_error`)
    expect(logs[0].message).toContain(`Forbidden: bot was blocked by the user`)
    expect(logs[0].message).not.toContain(`/help - What I can do`)
    expect(logs[0].detail).toEqual({ code: `http_error`, status: 403 })
  })

  it(`logs a warning with code and reason when a product command reply is refused`, async () => {
    const logs: { message: string; detail?: unknown }[] = []
    const secretText = `private-note-content-123`
    const { handle } = bot({
      links: memoryLinks(true),
      log: (message, detail) => logs.push({ message, detail }),
      product: {
        commands: [{
          name: `ping`,
          description: `Ping`,
          handler: async (ctx) => {
            await ctx.reply(secretText)
          },
        }],
      },
      answer: (call) =>
        call.method === `sendMessage`
          ? {
            status: 400,
            body: { ok: false, error_code: 400, description: `Bad Request: chat not found` },
          }
          : { status: 200, body: { ok: true, result: true } },
    })

    await handle(`/ping`)

    expect(logs).toHaveLength(1)
    expect(logs[0].message).toContain(`warn: a Telegram reply was refused: http_error`)
    expect(logs[0].message).toContain(`Bad Request: chat not found`)
    expect(logs[0].message).not.toContain(secretText)
    expect(logs[0].detail).toEqual({ code: `http_error`, status: 400 })
  })

  it(`does not log a reply refusal when removeButton is refused on a Link press`, async () => {
    const logs: { message: string; detail?: unknown }[] = []
    const links = memoryLinks()
    const { handle, press, button } = bot({
      links,
      log: (message, detail) => logs.push({ message, detail }),
      answer: (call) =>
        call.method === `editMessageReplyMarkup`
          ? {
            status: 400,
            body: {
              ok: false,
              error_code: 400,
              description: `Bad Request: message is not modified`,
            },
          }
          : { status: 200, body: { ok: true, result: true } },
    })

    await handle(`/link ${CODE}`)
    await press(button())

    expect(links.linked()).toBe(true)
    expect(logs).toEqual([])
  })
})
