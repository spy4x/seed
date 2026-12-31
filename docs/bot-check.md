# Bot check

This page turns on Cloudflare Turnstile, a check that a person and not a script fills in the
forms that mail a typed address. It is off by default; the honeypot field stays on either way.

You need a Cloudflare account. Turnstile is free and works for a domain hosted anywhere.

## Turn it on

1. In the Cloudflare dashboard, open **Turnstile** and add a widget. Name the web app's host
   (`DOMAIN`) and, when you run the website, its host (`MPA_DOMAIN`). Choose **Managed** mode.
2. In `infra/envs/.env`, set both keys the dashboard shows:

   ```sh
   TURNSTILE_SITE_KEY=<site key>
   TURNSTILE_SECRET_KEY=<secret key>
   ```

3. Deploy as usual. The admin app's **System** page then shows **Bot check: On**.

| Variable               | What it does                                                    | Default |
| ---------------------- | --------------------------------------------------------------- | ------- |
| `TURNSTILE_SITE_KEY`   | The public key. The web app and the website draw the widget.    | empty   |
| `TURNSTILE_SECRET_KEY` | The secret key. Only the API has it, to ask Cloudflare.         | empty   |

Set both or neither: the API refuses to start with one of them. Compose passes the site key to
the web app as `SPA_TURNSTILE_SITE_KEY` and to the website as `TURNSTILE_SITE_KEY`. The secret key
reaches the `api` service only.

To try it locally, use Cloudflare's testing keys from its
[Turnstile testing page](https://developers.cloudflare.com/turnstile/troubleshooting/testing/): a
site key that always passes and a secret key that always passes.

In production (`ENV=prod`), the API refuses to start with either testing key and names the
variable to replace. If both keys are missing or blank, the API starts with the bot check off
and logs a warning once at startup. In development, leaving both keys unset is silent.

## What it guards

| Form                     | API route                          |
| ------------------------ | ---------------------------------- |
| Newsletter subscribe     | `POST /api/subscribers`            |
| Sign up with a password  | `POST /api/auth/password/sign-up`  |
| Email me a sign-in code  | `POST /api/auth/code`              |
| Forgot password          | `POST /api/auth/password/forgot`   |

Each form names its own action, and the API accepts a token only on that form's route. "Email me
a sign-in code" also sits on the sign-up screen, so `/api/auth/code` takes a sign-up token too.
A token counts only when it was solved on `DOMAIN` or `MPA_DOMAIN`. Each token works once.

## What a visitor sees

The widget sits right above the button that sends the mail, in the page's language and, in the web
app, its light or dark theme. Password sign-in loads no Turnstile script. With the check on,
"Email me a sign-in code" opens the code form with the typed email ready to edit. With it off,
the button sends a code directly to a typed address. Most visitors only see the widget tick.
When it fails or expires, a line under it says so.

Both apps draw it with `Turnstile` and `turnstileField` from `@spy4x/preact-ui/turnstile`; the API
checks the token with `createTurnstileCheck` from `@spy4x/server/http/turnstile`.

- **Missing or refused token:** the line under the widget says "Confirm you are a person, then try
  again.", the widget runs again, and no mail goes out. The address field shows no error. On the
  website, the line hides once the widget passes again.
- **Cloudflare does not answer within 5 seconds:** the API answers 503 with "We can't check this
  request right now. Try again in a minute." Nothing is mailed: the check fails closed.
- **The website's footer form:** it has no widget, so sending it opens the subscribe page with
  the address filled in, the widget below it, and a message, which takes focus: "One more step:
  once the bot check below passes, this page sends your sign-up by itself. If nothing happens,
  press Subscribe." That page, and no other, loads `apps/mpa/static/bot-check.js`, which the
  widget calls when the check passes and which sends the form once, when the page is at least two
  seconds old: the API refuses a younger form. If the visitor presses the button between
  the check and that moment, the press waits for it too. The page does not send after Back or
  Forward, or when the visitor has changed the address: the button sends it then.
- **Cloudflare's script does not load** (a blocker or a network filter): the web app's widget says
  "The bot check did not load. Reload the page to try again." at once. The website's subscribe
  page shows the same line over the widget's empty box after a few seconds, and says it again,
  focused, when Subscribe is pressed. On the website, the refusal of a token takes focus too.
- **No JavaScript:** the widget cannot run, so these forms cannot be sent while the check is on.
  The website's subscribe page says so where the widget would be, and pressing Subscribe shows
  only that message, focused, not the "did not load" one.

## Find the sender in the logs

When the visitor's address is available, the API logs it as `ip=<address>` in the JSON `data`
field. The rate limits use the same address as the log. Behind Traefik it comes from `X-Real-IP`,
otherwise from the connection. With Cloudflare's proxy in front, it is the visitor's own address.
Log retention does not change.

To trace a burst, replace `192.0.2.4` with the sender's address. Match the whole field so the
search skips addresses such as `192.0.2.44`. To narrow the results to a route, append
`| grep -F '/api/webhooks/billing'` with the path you need.

```sh
deno task compose logs --no-log-prefix api | grep -F '"data":"ip=192.0.2.4"'
```

## The content security policy

While the check is on, both apps allow `https://challenges.cloudflare.com` in `script-src`, for
Turnstile's script, and in `frame-src`, for its widget. Framing the apps themselves stays
forbidden. See [Security headers](security-headers.md).

## Next

- [Security headers](security-headers.md)
- [Deploy an update](deploy-updates.md)
