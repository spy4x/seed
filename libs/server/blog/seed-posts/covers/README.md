# Covers of Seed's blog posts

Every post of seedsaas.com's blog has one cover: an editorial illustration hand-written as SVG
code in one house style, so the blog list and link previews read as one set. Each post has one
file, `<slug>.svg`, with `viewBox="0 0 1600 900"` (16:9): sharp at every width, so the pages
need no smaller copies.

Translations share their original's cover: a post with a `translationOf` slug uses the file of
the slug it translates and has no cover of its own.

The website serves a cover from its own origin, so an SVG opened at its address could run script.
Two locks stop it. `checkCoverSvg` in `blog-cover.ts` searches the text for what it refuses:
script, event attributes, `<foreignObject>`, `<image>`, `<text>`, `<meta>`, a namespace other
than SVG and xlink, `javascript:`, `@import`, an `href` or `url(` that does not start with `#`,
a `<!DOCTYPE`, numeric character references and backslash escapes. It is a list of patterns, not
a parser, so a reviewer still looks at each cover. `blog-cover.test.ts` runs it over every
committed cover, so a hand edit that adds one fails the check. The covers route sends each SVG
with a Content-Security-Policy that blocks script.

`webp-route-fixture.webp` is no post's cover: it is one white pixel that proves the covers route
still serves WebP, the format of covers that products drew before SVG.

## The house style

`HOUSE_STYLE` in `blog-cover.ts` is the source; the script sends it before every scene.

- Flat vector shapes in a gentle isometric view, soft shadows and generous empty space: calm
  editorial art, like a technology magazine's. No paper grain or other full-canvas filter: an
  `feTurbulence` overlay cost 175-300 ms of paint per cover on a slow phone.
- One accent, Seed's violet (`#59168B`, the brand's `oklch(0.381 0.176 305)` from
  `libs/ui/brand.css`), with its lavender tints, warm greys and charcoal, on a muted lavender-grey
  background of its own. The site's dark theme dims every cover (`apps/mpa/styles.css`), so the
  background stays light and the SVG holds no dark variant.
- One subject that shows the post's point as a metaphor: a plant on a server, a bridge with a
  ferry below it, a scale.
- A composition that survives the link-preview card. The card (`apps/mpa/screenshots/blog-og.html`)
  is 1200×630 and gives the cover its right 600 px (the left in Arabic), cropped to fill. The cover
  scales by 630 / 900 = 0.7 to 1120×630, so only the middle 600 px shows: canvas x 371 to 1229, full
  height. The 120 px fade on the cover's title-side edge hides the first 171 px of that (x 371 to 543,
  or x 1058 to 1229 in Arabic). So the whole subject sits between x 400 and 1200 of the 1600 px
  canvas, its key parts between about x 550 and 1050, and the sides stay calm background.
- Never text, letters or numbers, logos or brand marks, code, screenshots, interface mockups,
  people, cartoon characters, memes or photorealism.

## Making a cover for a new post

Read the post, pick one scene that shows its point as a metaphor, and run, from the repository
root, on a machine where the Codex CLI (`codex`) is installed and signed in:

```sh
deno task blog:cover <slug> "A sealed glass terrarium with a thriving plant inside, sitting on a table, while a faded cloud floats above it."
```

The script runs `codex exec` in this folder, where its sandbox lets it write, and asks it to
hand-write the house style and the scene as one SVG, with no image tool, no download and no
`<text>`, into `.<slug>.draft.svg`. It checks the draft with `checkCoverSvg`, keeps it as
`<slug>.svg` and removes the draft either way; a draft that breaks a rule fails the run and names
the rule. A cover takes three to five minutes, and each CLI stops after ten. The script prints the
cover's path and which CLI drew it.

When Codex cannot draw (it is not installed, its run fails, or it saves no draft), the script
sends the same request to Claude on Opus (`claude -p … --model opus`), then to Gemini through
the Antigravity CLI (`agy -p … --model "Gemini 4 Neon (Medium)"`); one of the three must be
installed and signed in. A draft that breaks a rule is not handed on: the run fails with it.
Claude gets only its Write tool and may write only in this folder (`--tools Write
--permission-mode acceptEdits`). The Antigravity CLI has no option that confines it: its
`--sandbox` and `--mode accept-edits` still let it run commands and write outside this folder, so
it runs with `--dangerously-skip-permissions`. Read its draft before you commit it.

Look at the result before you commit it, beside the other covers: open it in a browser, or
render it to a PNG at 1600×900. Run it again with a clearer scene when the picture is empty or
broken, shows a colour outside the palette, a style the set does not share, or not its scene.
Then add the post's alt text to the table below and set the post's `cover` (`covers/<slug>.svg`)
and `coverAlt`; each translation sets `coverAlt` in its own language.

## Alt text

What each cover shows, in one sentence; a post's `coverAlt` takes it.

| Slug                                               | Alt text                                                                                                                                             |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `account-deletion-and-data-export-gdpr`            | A raised bed of violet plants with one patch of fresh soil where a plant was lifted out, and a sealed violet crate with a leaf on its lid beside it. |
| `admin-panel-for-every-feature`                    | A row of potted violet plants on a shelf, each with its own round gauge on the control desk in front of it.                                          |
| `best-open-source-saas-boilerplates`               | Ten young plants of different kinds, each in its own plain pot, on a curved wooden shelf, with a violet seedling in a violet pot in the middle.      |
| `ctrl-k-command-palette-offline`                   | A blank violet keyboard key glows on a desk beside an unplugged cable, and four paper cards rise from it, showing a moon, a sun, a page and a house. |
| `deno-vs-node-vs-bun-for-saas`                     | Three different watering cans, a tall violet one, a round grey one and a small charcoal one, pour water onto the same young violet plant in a pot.   |
| `deploy-saas-to-one-hetzner-server`                | A single server tower on a small grassy island with a young plant growing from its top, and a path leading to it from a seed packet.                 |
| `free-saas-boilerplate`                            | Seven young plants in starter pots on a wooden shelf behind an open garden gate.                                                                     |
| `hono-saas-starter`                                | A violet flame alone in a stone bowl on bare ground, beside a glass greenhouse full of violet plants with the same flame at its centre.              |
| `install-seed-and-run-it-locally`                  | Four stepping stones leading to a small computer with a potted seedling on top, the last stone glowing.                                              |
| `makerkit-alternatives`                            | A large violet toolbox standing open with trays full of tools, beside a small closed grey toolbox with a padlock.                                    |
| `multi-tenant-saas-groups-roles-postgres`          | A greenhouse divided into glass rooms, each with its own plants and its own violet door, with a key hanging beside each door.                        |
| `nextjs-saas-starter-alternatives`                 | A small wooden frame around a single seedling, in front of a finished glass greenhouse full of violet plants.                                        |
| `nine-languages-and-right-to-left-from-day-one`    | A violet globe circled by empty speech bubbles, with arrows turning both ways around it.                                                             |
| `offline-first-preact-signals-local-database-sync` | A plant thriving inside a glass terrarium on a table, linked to a cloud above by a dashed line with arrows both ways.                                |
| `open-saas-alternatives`                           | A glass greenhouse with a shared planter of violet plants inside and a row of five single small pots by its open door.                               |
| `over-engineering-a-saas-boilerplate`              | A tall violet scaffolding tower built around a tiny seedling in a pot, next to a plain pot where a full plant grows on its own.                      |
| `passkeys-2fa-sessions-without-auth-saas`          | A key with a leaf for its handle floating towards a round violet door with two locks in a garden wall.                                               |
| `per-seat-billing-stripe-webhooks-retries`         | A row of violet theatre seats, each holding a potted plant, with a new seedling lowered on a string into one more seat.                              |
| `realtime-websocket-with-http-fallback`            | Two rocky islands joined by a bright bridge, with a small ferry waiting on the water below as a second way across.                                   |
| `rebuilding-financy-on-seed-part-1`                | A young violet plant moved from a cracked grey pot into a new violet pot, watered by a big violet plant.                                             |
| `saas-pegasus-alternatives`                        | A balance scale holding a locked treasure chest with a blank price tag on one side and two open seed packets on the other.                           |
| `seed-runs-on-deno-node-and-bun`                   | A violet seedling in a pot on top of a hill, with three paths leading up to it: stepping stones, wooden planks and gravel.                           |
| `self-hosted-saas-backup-and-restore`              | A violet plant on a server on one island, and on another a sealed jar with a cutting of it beside a pot it is replanted into.                        |
| `shipfast-alternatives`                            | Seven sailboats of different shapes lined up on calm water, one of them violet.                                                                      |
| `shipfast-vs-supastarter-vs-makerkit`              | Three toolboxes of different sizes on a wooden shelf, each with a blank price tag, beside an open violet seed packet and a sprouting seedling.       |
| `start-a-product-from-seed-and-keep-its-updates`   | A large violet plant and a young cutting of it in a separate pot, joined by a thin line carrying drops from one to the other.                        |
| `supastarter-alternatives`                         | A long violet rowing boat with many oars and empty seats, tied to a pier where a grey yacht with a blank price tag is moored.                        |
| `test-offline-sync-conflicts-playwright`           | A violet pot holds a forked stem with two folded paper notes for leaves, one violet and one ivory.                                                   |
| `turn-web-app-into-android-and-ios-apps`           | Two empty wooden frames, a tall one and a narrow one, stand on a ledge in front of a garden bed, with one violet plant seen through the tall frame.  |
| `welcome-to-the-seed-blog`                         | A violet seedling in a pot beside an open envelope from which leaves drift out like letters.                                                         |
| `whats-new-in-seed-november-december-2026`         | A glass greenhouse holding a violet tree with buds shaped like a key, a coin, a spark, a shield and a phone, with pale snowflakes drifting outside.  |
| `whats-new-in-seed-october-2026`                   | A tree whose new branches end in buds shaped like a key, a coin, a globe, a house and a gear, with leaves falling around it.                         |
| `why-seed-free-saas-starter-web-standards`         | A violet sprout growing from a violet cube on top of a stepped pile of plain grey cubes.                                                             |
| `your-first-feature-copy-the-notes-aggregate`      | A stack of translucent violet and grey layers beside a copy of it being built, one more layer hovering into place.                                   |
