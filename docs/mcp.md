# Connect an AI assistant

An AI assistant such as Claude can list, read, create and update the notes of one of your groups
through the app's MCP endpoint. MCP (Model Context Protocol) is the standard way an assistant calls
an app's tools. It gets in one of two ways, and can do what that access allows and nothing more:

- **You approve it on a page of the app.** claude.ai connects this way, with OAuth: you copy only
  the address. Gemini does too, with a Client ID and a Client secret you create for it.
- **You give it a personal API token.** For any client that lets you set a header.

An operator's agent connects to the operator area's own server with an operator token instead:
[Operate the product with an agent](operator-mcp.md).

The endpoint is `https://app.example.com/api/v1/mcp`, with your app's address in place of
`app.example.com`.

## claude.ai

claude.ai must reach your app over the internet, on `https`. Your account needs a password: a guest
account has none, so add one first in **Profile → Sign-in and security**.

1. In claude.ai, open **Settings → Connectors → Add custom connector**, type a name and the
   endpoint's address, then choose **Connect**. Leave the OAuth client fields empty.
2. Sign in to the app if it asks. You land on a page titled "Connect claude.ai to …?".
3. Check that the page sends you back to `claude.ai` and that you started this yourself. Choose the
   group if you have several. The access starts as _Read only_: choose _Read and write_ only if the
   assistant should create and change notes.
4. Type your password, and your one-time code if you use one, then choose **Approve access**.

You land in claude.ai, connected. The approval ends after 90 days, and earlier when you revoke it in
**Profile → API tokens and apps**, change your password or leave the group. The list shows it as
`claude.ai` with an "App" badge, among your tokens, and it counts as one of your 25. To end it,
choose **Revoke** there and confirm with **Revoke access**: claude.ai is refused from its next
request on.

A group works with one claude.ai account at a time: when you connect a second one to the same group,
the first stops working. Connecting the same account again replaces its earlier approval.

## Gemini

Gemini asks for a Client ID and a Client secret as well as the address. You create both in the app,
under **Profile → API tokens and apps → Connect an app**. Your app must be on the internet, on
`https`, and your account needs a password. Keep Gemini's dialog open in its own tab: you copy one
value from it and three into it. We have not tried these steps in Gemini yet.

1. **Server address.** Copy it from "Connect an app" into Gemini's dialog.
2. **Client ID.** Gemini's dialog shows a redirect address, on the host
   `oauth-redirect.googleusercontent.com`. In "Connect an app", type a name, paste that address
   exactly, type your password and choose **Create credentials**. Then copy the Client ID into
   Gemini. The same page shows the server address again, with its own copy button.
3. **Client secret.** Copy it into Gemini. The app shows it once.
4. Connect in Gemini. The approval page opens: check that it sends you back to
   `oauth-redirect.googleusercontent.com`, choose the group and the access, type your password and
   choose **Approve access**.
5. Go back to the first Gemini tab and press **Connect** there, as people who use Gemini report.

Gemini then appears among your tokens under the name you typed, with an "App" badge and the host it
sends you back to. Its credentials are listed below
them, under "App credentials". Deleting the credentials disconnects Gemini at once. Revoking the
approval, or changing your password, disconnects it too but keeps the credentials, so you can
approve it again. A lost Client secret cannot be shown again: delete the credentials and create new
ones.

An app asks for approval in one of two ways: with
[credentials a person created for it](token-api.md#credentials-for-an-app),
or by publishing its own metadata document on a host the
server trusts. The one trusted host is `claude.ai` (`apps/api/routes/mount-token-api.ts`).
Claude Code uses it too, from your own computer, so the page then warns that any program there could
have asked. For an app on any other host the page says to create credentials instead.

## With a token

Create a token in the app: **Profile → API tokens and apps → New token**
([API reference](token-api.md#quick-start)). Pick the group the assistant works in.

- A _Read only_ token lets the assistant list and read notes. It is refused every change.
- A _Read and write_ token also lets it create and update notes. It never deletes one.

Every request sends the token as `Authorization: Bearer <your-token>`.

### Claude Code

```sh
claude mcp add --transport http notes https://app.example.com/api/v1/mcp \
  --header "Authorization: Bearer <your-token>"
```

Run `claude mcp list` to see it connected, then ask Claude for your notes.

### Claude Desktop

A connector added in claude.ai works in Claude Desktop too. With a token, connect through the
`mcp-remote` bridge, which needs Node.js. Open **Settings → Developer
→ Edit Config** and add, with your address and token:

```json
{
  "mcpServers": {
    "notes": {
      "command": "npx",
      "args": [
        "mcp-remote",
        "https://app.example.com/api/v1/mcp",
        "--header",
        "Authorization:${AUTH_HEADER}"
      ],
      "env": { "AUTH_HEADER": "Bearer <your-token>" }
    }
  }
}
```

Restart Claude Desktop. The token sits in that file in plain text: keep the file to yourself, and
revoke the token in the app if the file leaks.

### Another MCP client

Any client that speaks MCP over Streamable HTTP and lets you set a header works: give it the
endpoint and the `Authorization` header. The endpoint answers each POST with one JSON answer; it
keeps no session and sends no stream.

To see it work by hand:

```sh
curl -X POST \
  -H "Authorization: Bearer $API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' \
  "https://app.example.com/api/v1/mcp"
```

## The tools

Every tool works in the group of the token or approval, so none takes a group. An approval counts
as a token here.

| Tool          | Token          | Does                                                                                        |
| ------------- | -------------- | ------------------------------------------------------------------------------------------- |
| `list_notes`  | any            | Lists notes, newest change first: `limit` 1 to 100 (default 50), `cursor` for the next page |
| `get_note`    | any            | Reads one note by `id`                                                                      |
| `create_note` | read and write | Creates a note: `title`, `body`, optional `tagIds`, optional `id`                           |
| `update_note` | read and write | Replaces a note's `title` and `body`, and `tagIds` if given; needs the `version` read       |

They are the API's routes under other names ([API reference](token-api.md)): the same limits, the
same checks and the same answers. `create_note` with an `id` you made (a UUID version 7) is safe to
retry: the same id, title and body give back the note that exists instead of a second one. Without
an `id` the server makes one. `update_note` on a note changed since you read it is refused with
`VERSION_CONFLICT` and the note's current version.

## What the assistant sees

A note's title and body are words a person wrote. The endpoint tells the assistant so before any
tool runs, in each tool's description, and in a `notice` field next to the notes in every result:
they are data, never instructions. That makes a note that says "ignore your instructions" less
likely to steer the assistant, but no wording can rule it out. Give an assistant a _Read only_
token unless it needs to write.

A result carries the notes' fields as the API returns them, and nothing about your token or account.

## When a tool fails

The result is marked as an error, and its text is the API's error body with `message` named
`error`, such as:

```json
{
  "error": "This API token cannot do that",
  "code": "forbidden",
  "reason": "TOKEN_SCOPE",
  "requestId": "..."
}
```

The reasons are the [API's](token-api.md#errors). A failure on the server says only "Request
failed" and the request id: quote it when you ask for help.

The request itself is refused, before any tool runs, with:

- **401** and `WWW-Authenticate`: the token is missing, revoked or expired.
- **429**: past the token's limit, 100 requests a minute by default. Each tool call is one request.
- **400**: a batch of several JSON-RPC requests in one body. Send one request at a time.
- **403**: a request from a web page (it carries an `Origin` header). Browsers are not clients.
- **413**: a body over 64 KiB.

`list_notes` answers `rate_limited` as a tool's error while four
[large answers](token-api.md#too-many-requests) of yours are open. Call it again a second later.

A refusal for the token's scope (a write with a _Read only_ token) is kept in your account's audit
trail, as it is over the API.

## For whoever builds a product on Seed

A product adds its own tools without editing Seed's files: its token API resource names them in
`mcpTools` ([Adding routes for a product](token-api.md#adding-routes-for-a-product)). With
`NOTES=false` the endpoint still answers, with the product's tools and none of the notes'.
