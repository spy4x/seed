# Telegram reference

> Also on the website: [seedsaas.com/docs/telegram-reference](https://seedsaas.com/docs/telegram-reference).

This page lists the exact formats of linking a Telegram account, to look up. How a person links is
in [Telegram bot](telegram.md).

## The link code

| Part       | Value                                                                                      |
| ---------- | ------------------------------------------------------------------------------------------ |
| Format     | `<user id>_<binding>_<secret>`                                                             |
| Binding    | 96 random bits as base64url. It finds the code, so a user id alone reaches no code.        |
| Secret     | 144 random bits as base64url.                                                              |
| Length     | At most 52 characters of letters, digits, `_` and `-`.                                     |
| Lifetime   | `TELEGRAM_LINK_MINUTES` (10 minutes), and it works once.                                   |
| Carried by | `t.me/<bot>?start=<code>`, whose parameter takes 64 characters at most.                    |

Code: `libs/server/auth/telegram.ts`. A code sent to the bot only names the account. The link needs a
"Link" press from the same Telegram user.

## The link

| Part              | Value                                                                             |
| ----------------- | --------------------------------------------------------------------------------- |
| Row               | One `auth_keys` row.                                                              |
| Method            | `telegram`.                                                                       |
| Subject           | The Telegram user id.                                                             |
| Secret            | None: the row holds no secret.                                                    |
| Uniqueness        | `(method, subject)` is unique: one Telegram account links to one account only.    |

## What ends a link

A password reset or change unlinks Telegram in the same transaction that revokes the person's API
tokens (`apps/api/services/password-reset.ts`, `apps/api/services/password.ts`), so one linked with
a stolen session goes with them. Each unlink writes an audit row.

## Next

- [Telegram bot](telegram.md): set-up, linking, notifications and commands.
- [Settings](settings.md): the `TELEGRAM_*` variables.
