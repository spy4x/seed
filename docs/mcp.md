# Connect an AI assistant

An AI assistant such as Claude can list, read, create and update the notes of one of your groups
through the app's MCP endpoint. MCP (Model Context Protocol) is the standard way an assistant calls
an app's tools. The assistant signs in with a personal API token, so it can do what the token can
do and nothing more.

An operator's agent connects to the operator area's own server with an operator token instead:
[Connect an agent](operator-access.md#connect-an-agent).

Sign-in with OAuth, which claude.ai and the Claude apps need to connect without a token, is coming
in [#1392](https://github.com/spy4x/seed/issues/1392).

## Before you start

Create a token in the app: **Profile → API tokens → New token** ([API reference](token-api.md#quick-start)).
Pick the group the assistant works in.

- A _Read only_ token lets the assistant list and read notes. It is refused every change.
- A _Read and write_ token also lets it create and update notes. It never deletes one.

The endpoint is `https://app.example.com/api/v1/mcp`, with your app's address in place of
`app.example.com`. Every request sends the token as `Authorization: Bearer <your-token>`.

## Claude Code

```sh
claude mcp add --transport http notes https://app.example.com/api/v1/mcp \
  --header "Authorization: Bearer <your-token>"
```

Run `claude mcp list` to see it connected, then ask Claude for your notes.

## Claude Desktop

Claude Desktop's own connectors sign in with OAuth, which this endpoint does not offer yet. Until
it does, connect through the `mcp-remote` bridge, which needs Node.js. Open **Settings → Developer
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

## Another MCP client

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

Every tool works in the token's group, so none takes a group.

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
{ "error": "This API token cannot do that", "code": "forbidden", "reason": "TOKEN_SCOPE", "requestId": "..." }
```

The reasons are the [API's](token-api.md#errors). A failure on the server says only "Request
failed" and the request id: quote it when you ask for help.

The request itself is refused, before any tool runs, with:

- **401** and `WWW-Authenticate`: the token is missing, revoked or expired.
- **429**: past the token's limit, 100 requests a minute by default. Each tool call is one request.
- **400**: a batch of several JSON-RPC requests in one body. Send one request at a time.
- **403**: a request from a web page (it carries an `Origin` header). Browsers are not clients.
- **413**: a body over 64 KiB.

A refusal for the token's scope (a write with a _Read only_ token) is kept in your account's audit
trail, as it is over the API.

## For whoever builds a product on Seed

A product adds its own tools without editing Seed's files: its token API resource names them in
`mcpTools` ([Adding routes for a product](token-api.md#adding-routes-for-a-product)). With
`NOTES=false` the endpoint still answers, with the product's tools and none of the notes'.
