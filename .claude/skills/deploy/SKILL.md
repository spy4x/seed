---
name: deploy
description: Deploy the product to its server, the first time or as an update, or roll back to an older version. Use for "deploy", "ship this to production", "set up the server", "roll back".
---

# Deploy

## Before anything

Deploy or change the server only when the person asked for it, or the repository's own rules allow
it. See "What not to let it touch" in
[docs/ai-agents.md](../../../docs/ai-agents.md).

## Read first

- The first deploy to a server is [docs/deploy.md](../../../docs/deploy.md), from the top.
- Every later deploy is [docs/deploy-updates.md](../../../docs/deploy-updates.md), "Deploy".
- A rollback is "Roll back" in [docs/deploy-updates.md](../../../docs/deploy-updates.md).

## Order of work

1. Follow the guide for your case, in its order.
2. For a server deployed with an older Seed, also follow "A server deployed with an older Seed" in
   the updates guide.

## Easy to miss

- Env values and the key that encrypts them never go in chat, commits or logs.
- The working tree must be clean before a deploy.
- Edit the env file on your machine, never on the server. Each deploy replaces the server's copy.
- A rollback replaces the code but does not reverse migrations. Read what "Roll back" says first.

## Done when

The checks of "Check it" in [docs/deploy.md](../../../docs/deploy.md) pass.
