import { expect } from "@std/expect"
import { afterEach, describe, it } from "@std/testing/bdd"
import { ENGLISH } from "@ui/shell/i18n-testing.ts"
import { BOT_CHECK_ACTIONS, BOT_CHECK_FIELD, BOT_CHECK_FIELD_CODE } from "@domain/identity"
import { botCheckProps, refuseBotCheck, spendBotCheck, startBotCheck } from "./bot-check.ts"
import { themeStore } from "./theme.ts"

const SITE_KEY = `1x00000000000000000000AA`
const { signUp, subscribe } = BOT_CHECK_ACTIONS

/** The API's 400 for a token Cloudflare refused. */
const REFUSED = {
  message: `Confirm you are a person and try again.`,
  fields: { [BOT_CHECK_FIELD]: { code: BOT_CHECK_FIELD_CODE } },
}

describe(`the app's bot check`, () => {
  afterEach(() => startBotCheck(undefined))

  it(`draws no widget and sends no field without a site key`, () => {
    startBotCheck(`  `)

    expect(botCheckProps(subscribe, ENGLISH)).toBeNull()
    expect(spendBotCheck()).toEqual({})
  })

  it(`draws the widget for the form's action in the app's theme and language`, () => {
    startBotCheck(SITE_KEY)

    expect(botCheckProps(signUp, ENGLISH)).toMatchObject({
      siteKey: SITE_KEY,
      action: signUp,
      theme: themeStore.actual.value,
      language: ENGLISH.language,
    })
  })

  it(`sends a passed token once and resets the widget for the next request`, () => {
    startBotCheck(SITE_KEY)
    const before = botCheckProps(subscribe, ENGLISH)!
    before.onToken!(`token-1`)

    expect(spendBotCheck()).toEqual({ [BOT_CHECK_FIELD]: `token-1` })
    expect(botCheckProps(subscribe, ENGLISH)!.resetKey).not.toBe(before.resetKey)
    expect(spendBotCheck()).toEqual({ [BOT_CHECK_FIELD]: `` })
  })

  it(`drops a token the widget withdrew`, () => {
    startBotCheck(SITE_KEY)
    const props = botCheckProps(subscribe, ENGLISH)!
    props.onToken!(`token-1`)
    props.onToken!(null)

    expect(spendBotCheck()).toEqual({ [BOT_CHECK_FIELD]: `` })
  })

  it(`shows a refused token on the widget of the form that sent it until a new token`, () => {
    startBotCheck(SITE_KEY)

    expect(refuseBotCheck(signUp, REFUSED)).toBe(true)
    expect(botCheckProps(signUp, ENGLISH)!.error).toBe(`Confirm you are a person, then try again.`)
    expect(botCheckProps(subscribe, ENGLISH)!.error).toBeUndefined()

    botCheckProps(signUp, ENGLISH)!.onToken!(`token-2`)
    expect(botCheckProps(signUp, ENGLISH)!.error).toBeUndefined()
  })

  it(`leaves a refusal of another field to the form`, () => {
    startBotCheck(SITE_KEY)

    expect(refuseBotCheck(signUp, { message: `Bad`, fields: { email: { code: `email` } } }))
      .toBe(false)
    expect(refuseBotCheck(signUp, undefined)).toBe(false)
    expect(botCheckProps(signUp, ENGLISH)!.error).toBeUndefined()
  })
})
