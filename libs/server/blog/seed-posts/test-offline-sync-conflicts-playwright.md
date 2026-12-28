---
slug: test-offline-sync-conflicts-playwright
language: en
title: How to test offline sync conflicts with Playwright
description: Edit one note offline in two Playwright contexts. Check the server before and after resolving the conflict to catch a silent overwrite.
tldr:
  - Both devices can say Online after one edit has wiped out the other.
  - Keep B offline until the server returns A’s title. Check it again when B shows the conflict.
  - After you choose Keep mine on B, the server must return B’s title.
topic: Guides
intro: "Both devices say Online. Which edit survived? Here’s how I check what the server saved before anyone picks a winner."
relatedFeature: offline
cover: covers/test-offline-sync-conflicts-playwright.svg
coverAlt: "A violet pot holds a forked stem with two folded paper notes for leaves, one violet and one ivory."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-12-28T04:00:00Z
newsletter: false
---

To test offline sync conflicts with Playwright, edit the same note in two isolated browser contexts
while both are offline. Reconnect A and wait until the server returns A’s edit. Reconnect B and
check that B shows both versions while the server still has A’s.

A test that checks only the final title sees “Edited on B” whether you chose **Keep mine** or B
silently overwrote A. I use `page.request.get` to check the server **before** the click.

## 1. How do you set up two devices?

Run the [complete offline spec](https://github.com/spy4x/seed/blob/ee0a4989af7e8b67b2d6182ae6f3b27681a619ab/e2e/offline.e2e.ts#L263-L312)
from the root of a Seed checkout. You need Deno and Podman (or set `CONTAINER_PROVIDER=docker`
for Docker). Install Playwright’s Chromium once with `deno task e2e:browser`, then run the file
on its [own test stack](https://github.com/spy4x/seed/blob/ee0a4989af7e8b67b2d6182ae6f3b27681a619ab/docs/browser-tests.md).

```sh
deno task e2e:local e2e/offline.e2e.ts
```

The TypeScript below is an excerpt. The full file includes the helpers and cleanup.

Sign the same user into two separate `browser.newContext()` instances. Two tabs in one context
would share the [local database and write queue](/blog/offline-first-preact-signals-local-database-sync).
Open “Shared note” in the notes list on both devices while online. Wait for the service worker and
load the list again so [Seed can start offline](/features/offline).

## 2. Can each device save a different title offline?

Take each context offline with `setOffline(true)` and reload the page. That’s what
`reloadOffline` does **before either edit**. Save “Edited on A” on one device and “Edited on B”
on the other. Each list should show its own title with one change waiting.

```ts
await reloadOffline(contextA, a)
await reloadOffline(contextB, b)

for (const [page, title] of [[a, "Edited on A"], [b, "Edited on B"]] as const) {
  await page.getByRole("link", { name: "Shared note" }).click()
  await page.locator("[data-e2e=note-title]").fill(title)
  await saveOffline(page)
  await expect(page.locator("[data-e2e=note-item-title]")).toHaveText([title])
}
```

## 3. When is it safe to reconnect B?

Reconnect A. Wait for its pending indicator to disappear, then poll the notes API until it returns
“Edited on A”. The helper `serverNotes` reads the API directly with `page.request.get`.
With a fixed delay, B can reconnect before A’s save finishes.

```ts
await contextA.setOffline(false)
await expect(a.locator(WAITING)).toHaveCount(0, { timeout: 20_000 })
await expect.poll(async () => (await serverNotes(a, groupId)).map((n) => n.title))
  .toEqual(["Edited on A"])
```

Now reconnect B. On B, **mine** is B’s pending edit and **theirs** is A’s saved edit, even though
you signed in as the same person. Check the server again as soon as you see both versions.

```ts
await contextB.setOffline(false)
const conflict = b.locator("[data-e2e=offline-status] li")
await expect(conflict).toHaveCount(1, { timeout: 20_000 })
await expect(conflict.locator("[data-e2e=conflict-mine]")).toContainText("Edited on B")
await expect(conflict.locator("[data-e2e=conflict-theirs]")).toContainText("Edited on A")
expect((await serverNotes(a, groupId)).map((n) => n.title)).toEqual(["Edited on A"])
```

## 4. What should Keep mine save?

Click **Keep mine** on B. The conflict should disappear and the API should return “Edited on B”.
The other choice, [Use the server's](https://github.com/spy4x/seed/blob/ee0a4989af7e8b67b2d6182ae6f3b27681a619ab/docs/offline-writes.md#L74),
discards B’s edit and keeps A’s. This test takes the first path.

```ts
await conflict.getByRole("button", { name: "Keep mine" }).click()
await expect(conflict).toHaveCount(0)
await expect.poll(async () => (await serverNotes(a, groupId)).map((n) => n.title))
  .toEqual(["Edited on B"])
```

## Which failures would an Online check miss?

| Expected result                                  | What could otherwise pass                            |
| ------------------------------------------------ | ---------------------------------------------------- |
| Both lists start with one matching note          | One device never loaded the note.                    |
| Online disappears after each offline reload      | The app still reports a live connection.             |
| Save returns to the list with one change waiting | The editor closes and drops the change.              |
| Each list shows its own new title                | The old title stays on screen.                       |
| A’s pending indicator disappears                 | The app keeps reporting an unsent change.            |
| The API returns A before B reconnects            | A clears its queue without saving.                   |
| B shows exactly one conflict                     | B silently drops the edit or reports it twice.       |
| Mine contains B’s title                          | The chooser offers the wrong local edit.             |
| Theirs contains A’s title                        | The chooser shows the original title from the cache. |
| The API still returns A before the click         | B has already overwritten A.                         |
| The conflict disappears after Keep mine          | The app keeps asking about a resolved edit.          |
| The API now returns B                            | The button only dismissed the warning.               |

## Would an unsent edit survive a reload?

This test reloads **before** typing. It would still pass if reloading with a change waiting
lost that change. For a separate test, reload B again after saving, still offline. Check that
“Edited on B” and the waiting change both survive, then repeat the same reconnect order.
