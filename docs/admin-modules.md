# Admin modules

This page adds a section to the admin app, the operator area on `ADMIN_DOMAIN`. Every feature of
the product has its counterpart there, and that counterpart is a module.

You need:

- The feature built ([the aggregate reference](aggregates.md)).
- The rule it follows: "The admin panel stays in sync" in `AGENTS.md`.

A module is one section of the icon rail: its entry, its pages, optional tabs on a person's page,
and the API routes those pages call.

## The registered modules

Two registries list the same ids in the same order, the rail's order. A test on each side holds
them to it: `apps/admin/src/modules/registry.test.ts` and `apps/api/routes/admin/+routes.test.ts`.
`apps/api/routes/admin/registry.test.ts` checks which API modules each switch leaves in or out.

`mountAdminArea` (`apps/api/routes/admin/mount.ts`) mounts every route under `/api/admin`: first the
video upload routes and the operator MCP server, which take a token, then the modules and the other
session routes. The earliest route that matches a request answers it, so a new route can take over
the address of another. `apps/api/routes/admin/mount.test.ts` fails when one does and names both.
It does not report a fixed address registered before a plain parameter, such as `/users/export.csv`
before `/users/:id`, because that is usually meant. Write a parameter's fixed values into the route,
as in `:asset{captions|thumbnail}`, and the test checks each of them.

| Id              | Pages                                                                                                                 | API under `/api/admin`                                                           |
| --------------- | --------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `dashboard`     | `/`                                                                                                                   | `GET /stats`, `GET /strategy-reports`                                            |
| `stats`         | `/stats`                                                                                                              | `GET /website-stats`                                                             |
| `users`         | `/users`, `/users/:id`                                                                                                | `/users/*`                                                                       |
| `groups`        | `/groups`, `/groups/:id`                                                                                              | `/groups/*`                                                                      |
| `billing`       | `/billing`, `/billing/never-paid`, `/billing/:groupId`                                                                | `/billing/*`                                                                     |
| `newsletter`    | `/newsletter`                                                                                                         | `/newsletter/*`                                                                  |
| `blog`          | `/blog`, `/blog/new`, `/blog/:id`, `/blog/:id/sharing`, `/blog/channels` and `/:id`, `/blog/comments`                 | `/blog/*`                                                                        |
| `contact-links` | `/contact-links`, `/contact-links/new`, `/contact-links/:id`                                                          | `/contact-links*`                                                                |
| `catalog`       | `/catalog`, `/catalog/:id`, `/catalog/categories` and `/:id`, `/catalog/sources` and `/:id`                           | `/catalog*`, `GET /website-stats/items/:id`                                      |
| `feedback`      | `/feedback`                                                                                                           | `/feedback*`                                                                     |
| `search`        | `/search`                                                                                                             | `GET /search-insights`                                                           |
| `audit`         | `/audit`                                                                                                              | `/audit*`                                                                        |
| `jobs`          | `/jobs`, `/jobs/:id`                                                                                                  | `/jobs*`                                                                         |
| `imports`       | `/imports`                                                                                                            | `GET /imports`                                                                   |
| `system`        | `/system`                                                                                                             | `/system*`                                                                       |
| `api-tokens`    | `/api-tokens`, `/api-tokens/upload` and `/upload/new`, `/api-tokens/operator` and `/operator/new`, `/api-tokens/apps` | `/api-tokens*`, `/app-credentials*`, `/blog/upload-tokens*`, `/operator-tokens*` |

In **Feedback**, choose **Preview testimonial** on a message marked **May quote**. The preview
shows the message and only the name and picture the sender agreed to share. Approving a
testimonial shows it on the website's home page and leaves its New or Done status unchanged. The
page asks for the quotes on every visit, serves their pictures from `/testimonials/pictures/<id>`
on the website, and has no testimonials section while there is no quote. Open **Approved** to
review testimonials or withdraw approval. The demo only allows previews.

`GET /api/testimonials` returns up to three of the newest approved quotes without sign-in.
It excludes seeded feedback. Each item has only `message`, `quoteName` and `quotePictureId`.
The name and picture ID can be null. Withdrawing approval, deleting a quote or deleting the
sender's account removes it from the next response. Restoring the account brings the quote back.
`GET /api/testimonials/pictures/:pictureId` answers the bytes of a picture, without sign-in, only
while a quote in that list shows it, and 404 for anything else. Neither answer is cached.

The feedback API lists new messages by default. `GET /api/admin/feedback?status=approved` lists
approved testimonials across new and done messages. Each item includes `testimonialApproved`.
Operators use `POST /api/admin/feedback/:id/approve` or `POST /api/admin/feedback/:id/withdraw`.
Approval requires the sender's consent. Both calls return `{ changed }` and log only changes.

The `api-tokens` module lists every token and every app a person approved, with one filter for the
state and one for the kind (any, token or app). An app carries an "App" badge, and revoking it
writes the same audit row as revoking a token.

The `api-tokens` module also adds three tabs to a person's page: API tokens and apps, Devices and
Notifications. It answers them under `/api/admin/users/:id/`. Its blog upload tokens page
(`/api-tokens/upload`, under "More actions" on "API tokens and apps") lists, creates and revokes the
tokens of [blog.md](blog.md#the-upload-token), whose API is `/api/admin/blog/upload-tokens`. Its
operator tokens page (`/api-tokens/operator`, from the same menu) does the same for the tokens of
[operator-access.md](operator-access.md#operator-tokens), whose API is
`/api/admin/operator-tokens`; that API is a core route, served outside any module. Its app
credentials page (`/api-tokens/apps`, from the same menu) lists the
[credentials people created for an app](token-api.md#credentials-for-an-app), without any secret,
and deletes them after a confirmation through `/api/admin/app-credentials`.

**Optional modules.** An optional module is on only when the product turns it on. Its API module
has `enabled(context)`, and its admin module has `optional: true`. When it is off, its routes are
not mounted and `GET /api/admin/modules` leaves it out. The catalog is the one optional module
(`CATALOG=true`, [catalog.md](catalog.md)). The list also carries `view-as` while the API can open
[a read-only view](operator-access.md#open-a-read-only-view); without it the person page has no
"View as this person".

## The files of a module

| Where                                    | What it holds                                                       |
| ---------------------------------------- | ------------------------------------------------------------------- |
| `apps/admin/src/modules/<id>/module.tsx` | The `AdminModule`: `id`, `nav`, `routes` and optional `personTabs`  |
| `apps/admin/src/modules/<id>/state.ts`   | State the module's pages share, over `context.request`, with a test |
| `libs/ui/admin/<id>-screen.tsx`          | The screens: props in, callbacks out                                |
| `apps/api/routes/admin/<id>.ts`          | The `AdminApiModule`: `id` and `routes(context)`, a Hono app        |
| `libs/server/<area>/admin-<id>.ts`       | The SQL, when the module reads anything                             |

List state uses `createListState` (or `createReadGuard` for custom state shapes) from
`@spy4x/preact-signals/guarded-read`, so stale answers never overwrite newer reads.

`nav` holds the rail entry's name, first page and icon. A module with a key in `ADMIN_GO_KEYS`
(`apps/admin/src/shortcuts.ts`) gets a `g` sequence and a Go to command in the Ctrl K palette;
the other words that find the command, in English and Russian, are its entry in `GO_TO_ALIASES`
(`libs/ui/admin/palette-commands.ts`). The "Keyboard shortcuts" dialog lists every palette command
with those words under "Palette commands", so an operator can see them.

A page's own actions get a command under the palette's "This page": the view hands them over with
`usePageCommands` (`apps/admin/src/page-commands.ts`), built with `adminPageCommand`, and they
leave with the view. Each runs the handler of its button, tab or menu entry, and is left out
wherever that entry is hidden or disabled; a destructive one only opens its confirmation. A
page's `c` action in `ADMIN_PAGE_ACTIONS` gets its command without that.

Each page is a view that gets the `AdminContext`:

| Field        | What it is                                               |
| ------------ | -------------------------------------------------------- |
| `request`    | The API on the app's own origin. A 401 signs the app out |
| `toasts`     | The app's toasts                                         |
| `operator`   | The signed-in operator                                   |
| `navigate`   | The router's navigate                                    |
| `personTabs` | Every module's tabs for a person's page                  |

A view keeps its own state. The users module keeps one store per context, so a new session starts
empty.

A person tab's `render({ context, userId })` mounts only while the tab is open, so it may load its
own data then. Its id must differ from the page's own tabs (`ADMIN_USER_TABS`) and from every
other module's.

## Add a module

1. Write the files above.
2. Add a `lazyModule({ ... })` descriptor to `ADMIN_MODULES` in
   `apps/admin/src/modules/registry.ts` with a literal dynamic `import("./<id>/module.tsx")`. Do
   not statically import the module or its screens from the registry: `registry.test.ts` checks
   that every descriptor matches its loaded module.
3. Add the same line, in the same place, to `ADMIN_API_MODULES` in
   `apps/api/routes/admin/registry.ts`.
4. Test the API routes.
5. Add the module's paths to `ROUTES` in `apps/api/routes/admin/+routes.test.ts`. A loop over it
   checks that anyone below operator gets 404.

## Lazy loading and bundle budget

Each module in `apps/admin/src/modules/registry.ts` is wrapped with `lazyModule`
(`apps/admin/src/modules/lazy.tsx`). The entry bundle holds only the shell, icons and static
navigation metadata; each module's views, screens and person tabs load on demand in a separate
chunk. Loaded modules are cached for the session, concurrent loads share one request, and a failed
load clears the in-flight request so **Try again** retries cleanly.

`deno task admin:build` runs the `admin-bundle-budget` Vite plugin (`apps/admin/vite.config.ts`),
which calls `checkAdminEntryBudget` (`apps/admin/src/bundle-budget.ts`). The entry JavaScript chunk
must stay at or below `ADMIN_ENTRY_BUDGET_BYTES` (**1,050.00 kB**, 1,075,200 bytes raw). CI runs
`deno task admin:build` in the `browser` step (`.woodpecker/ci-browser.yml`) and the `browser-pages`
job (`.github/workflows/browser.yml`) on every pull request that changes the app. If the entry chunk
exceeds the limit, lazy-load the new code into a module chunk, or update `ADMIN_ENTRY_BUDGET_BYTES`
and this section together when the increase is justified.

## What the operator gate guarantees

`createAdminRoute` (`apps/api/routes/admin/+routes.ts`) runs these checks before any module's
route:

1. A signed-in session, with its second factor when it has one.
2. The operator role or above. Anyone below gets 404, as if the area did not exist.
3. The mutation guards.

A module cannot opt out: its routes are mounted after those checks. A path no module answers is 404
too.

## What an operator may see

A module answers counts and account facts only, never a note's text or any other aggregate's
content.

Two exceptions show content. The first is the
[read-only view](operator-access.md#open-a-read-only-view): an operator opens the app as a person
sees it, notes included, for at most 30 minutes, and the person's audit trail records its start and
end.

The second helps the operator remove abusive content. A group's Files tab shows each file's name
and the title of its record (a note, or a product's own kind). The operator can open or
download the file through the admin API, since
the admin host's `img-src 'self'` cannot load the file store.
The API mounts the group's file routes and lists `attachments` in `GET /api/admin/modules` when
it serves at least one attachment kind (notes or a kind the product registers). The Files tab
needs both `attachments` and `files` in that list. Each file row carries its record's title.

Operators can read daily [token API calls](token-api.md) at
`GET /api/admin/groups/:id/widgets/api.calls?from=YYYY-MM-DD&to=YYYY-MM-DD`. The dates are
inclusive UTC days regardless of `timeZone`. The range can cover up to 366 days.

With the notes off (`NOTES=false`), note widgets answer 404 and API calls remain available.
`GET /api/admin/modules` lists the id `notes` only while they are on. With notes off, the admin
app skips note widgets. The group page shows daily token API calls and no note count
(the tag count stays). With no other kind served, the file routes answer 404
too, and the page shows no Files tab or file count, and an address with `?tab=files` opens Members;
with a product's own kind served and `files` enabled, the Files tab stays and lists that kind's
files, which the operator can open, download and remove, audited as ever. The dashboard, the
group list and the audit log's event filter leave the notes out too; the filter keeps the tag
events. Until that list is read, the group page draws the note widgets as
loading and asks for nothing of the notes, and every page draws as with the notes on.

| Route under `/api/admin/groups/:id/files/:fileId` | Audit row |
| ------------------------------------------------- | --------- |
| `/open`                                           | yes       |
| `/download`                                       | yes       |
| `/thumbnail`                                      | no        |

The thumbnail route serves the whole original image; the 40 px tile only scales it down. So an
operator who opens the thumbnail's address sees the full image without an audit row. Thumbnails
spend a per-operator budget of their own, ten times the normal one (`THUMBNAIL_LIMIT_FACTOR`), so a
page of 25 tiles leaves the operator's other admin calls alone.

## Next

- [Add your first feature](first-feature.md)
- [Connect a feature to the app](aggregate-extras.md)
