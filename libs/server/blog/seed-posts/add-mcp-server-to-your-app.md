---
slug: add-mcp-server-to-your-app
language: en
title: Add an MCP server to your app for Claude
description: Let Claude read and edit notes through your existing API. Connect Claude Code to Seed, test a refused write and add a tool for your own data.
tldr:
  - Give Claude a personal token for one group. Start with Read only.
  - Seed runs MCP tools through the same permission checks and rate limits as its REST API.
  - A Read and write token lets Claude create and edit notes. There is no MCP tool to delete one.
topic: Guides
intro: "Ask Claude to add milk to a shopping list. The first time, you want the server to say no."
cover: covers/add-mcp-server-to-your-app.svg
coverAlt: "A violet filing cabinet with one drawer open and the other locked."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-12-21T17:37:00Z
newsletter: false
---

To add an MCP server to your app, give Claude a tool for each action you want to allow and run
it through the same handler your API uses. In Seed, my [Hono SaaS starter](/blog/hono-saas-starter),
the Model Context Protocol (MCP) endpoint already does this for notes. You can try it with a
shopping list.

## 1. Connect it

In Seed, create a disposable group and make a note called “Shopping” with “Coffee” in the body.
Open **Profile → API tokens → New token**, pick that group and choose **Read only**.
The token covers every note in the group.

Add this [Claude Code configuration](https://code.claude.com/docs/en/mcp) to your project's `.mcp.json`.
Replace `app.example.com` with your app's host and set `SEED_API_TOKEN` in the environment where
you start Claude Code. Keep the placeholder in the file so the token stays out of Git.

```json
{
  "mcpServers": {
    "notes": {
      "type": "http",
      "url": "https://app.example.com/api/v1/mcp",
      "headers": { "Authorization": "Bearer ${SEED_API_TOKEN}" }
    }
  }
}
```

Run `claude mcp list` to check the connection. Seed's endpoint doesn't offer OAuth sign-in yet.
For Claude Desktop, the [connection guide](https://github.com/spy4x/seed/blob/main/docs/mcp.md)
shows how to use a bridge that sends the token.

## 2. Ask Claude to add milk

> Read my Shopping note, then add milk on a new line. Keep everything already on the list.

Claude can find the note with `list_notes` and read it with `get_note`. If it calls `update_note`,
the tool returns `TOKEN_SCOPE`. The list still says “Coffee”. Seed logs the refusal in the
account's audit trail in the admin app. If Claude declines without calling the tool, there's
no refusal to log.

Now create a **Read and write** token for the same group, switch the environment variable and
restart Claude Code. Ask again. If you can edit the note, Claude can save “Coffee” and “Milk”.
It can also use `create_note`. Seed has no MCP tool to delete a note, but anyone with the same
write token can delete notes through the REST API if your role allows it.

What if you added bread while Claude was thinking? `update_note` replaces the whole title and
body, so it must send the `version` it read. A stale edit gets `VERSION_CONFLICT`. Have Claude
read the note again and add milk to the new list. I'd like to keep the bread.

Revoke both test tokens. Ask Claude to call `get_note` again and check the tool result.
Claude can still remember your list, but the server rejects a missing or revoked token with
HTTP 401 before a tool runs.

## 3. Add a tool for your own data

If you [copied the notes feature to build tasks](/blog/your-first-feature-copy-the-notes-aggregate),
start with `get_task`. Model your token API resource on `apps/api/features/notes/token-resource.ts`.
List the task query in `messages` with `TokenNeed.READ` and the tool in `mcpTools`.
Register the resource in `apps/api/features/token-api-resources.ts`. Without the query in
`messages`, even a valid read token gets `TOKEN_SCOPE`.

Use `get_note` in `apps/api/features/notes/mcp-tools.ts` as the model. Its definition asks for
just the note ID. Inside `run`, it sends the same query as the REST route.

```ts
const { note } = await queryBus.execute(
  new NoteGetQuery({ actor, groupId, id: noteIdOf(args.id) }),
)
return { notice: NOTE_TEXT_NOTICE, note }
```

Take `actor` and `groupId` from the context Seed passes to `run`. That way the token decides
which group Claude can read. The query handler checks the caller's permissions, and both routes
count against the same token rate limit.

One detail I'd keep even for a shopping list is the `notice` alongside each result. It tells
Claude to treat the title and body as data. Anyone who can edit a note can put instructions in
it, and a warning can't rule out prompt injection. If all you want is a shopping list read aloud,
stick with **Read only**.
