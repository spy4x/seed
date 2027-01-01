import type { Context } from "hono"
import { BOT_CHECK_FIELD, BOT_CHECK_FIELD_CODE, type BotCheckAction } from "@domain/identity"
import type { EnvReader } from "@spy4x/platform/server/process"
import {
  readTurnstileSetup,
  type TurnstileCheck as BotCheck,
  TurnstileResult as BotCheckResult,
} from "@spy4x/server/http/turnstile"
import { errorResponse } from "./error-response.ts"
import { requestClientIp } from "@server/http/client-ip.ts"

/** Read the API's bot check configuration once at startup. */
export function readBotCheckSetup(
  env: EnvReader,
  production: boolean,
  log: (message: string) => void,
) {
  const setup = readTurnstileSetup(env, { production })
  if (production && !setup) {
    log(`warn: The bot check is off. Set TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY to enable it.`)
  }
  return setup
}

/** The answer to a missing or refused bot-check token. */
export const BOT_CHECK_REFUSED = `Confirm you are a person and try again.`

/** The answer when Cloudflare cannot check the token: nothing was mailed. */
export const BOT_CHECK_UNAVAILABLE = `We can't check this request right now. Try again in a minute.`

/**
 * Runs the bot check for a public form that mails an address, before any mail budget is spent.
 * `null` lets the request on. A missing or refused token gets the same validation answer as any
 * other bad field (`Field.botCheck`); Cloudflare failing to answer gets 503, so the visitor knows
 * to try again.
 */
export async function botCheckRefusal(
  c: Context,
  botCheck: BotCheck,
  action: BotCheckAction | readonly BotCheckAction[],
  token: string | undefined,
): Promise<Response | null> {
  switch (await botCheck.verify(token, action, requestClientIp(c))) {
    case BotCheckResult.Passed:
      return null
    case BotCheckResult.Unavailable:
      return errorResponse(c, `internal`, {
        message: BOT_CHECK_UNAVAILABLE,
        reason: `BOT_CHECK_UNAVAILABLE`,
        status: 503,
      })
    case BotCheckResult.Refused:
      return errorResponse(c, `bad_request`, {
        message: BOT_CHECK_REFUSED,
        reason: `validation`,
        fields: { [BOT_CHECK_FIELD]: { code: BOT_CHECK_FIELD_CODE } },
      })
  }
}
