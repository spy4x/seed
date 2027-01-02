# Platform libraries

Reusable technical primitives and contracts live here. Platform code must not import domain,
server, client, or app code. Product-specific commands and handlers stay in their owning app or
domain library.

The generic primitives this folder used to hold (validation, API envelopes, the command, query and
event bus, the cache, tokens) now come from the published `@spy4x/validation` and
`@spy4x/platform` packages. Add code here only when it is platform-level and not in those
packages.

The error reporter itself moved to `@spy4x/platform` too (docs/stack.md, "Error tracking"); the
wiring of it stays here. What is left here, imported as `@platform/…`, is shared by the SPA and the
admin app:

- `automatic-locale.ts`: the region format picked when a person pins none. The mails use it too.
- `error-reporting.ts`: starts the reporter with this template's settings and reports caught errors.
- `i18n.ts`: the interface language, the choice the device keeps, and the translator.
- `leave.ts`: `guardNavigate`, a `navigate` that asks first while a page holds unsaved changes.
- `oauth-paths.ts`: the OAuth addresses on the app's host, which the API answers. The API and the
  browser tests' proxies import it too.
- `owed-sign-out.ts`: stores, settles, and retries an owed sign-out on `online`.
- `palette-recent.ts`: where the search palette keeps its recent picks on this device.
- `shortcuts.ts`: binding the keyboard shortcuts, with single-key shortcuts on or off.
