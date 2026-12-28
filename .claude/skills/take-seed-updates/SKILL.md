---
name: take-seed-updates
description: Bring Seed's later changes (fixes, security updates, new features) into a product built on Seed. Use for "sync Seed", "update from the template", "take Seed's changes". Only for a product, never for Seed's own repository.
---

# Take Seed's updates

## Is this a product?

This skill is for a product built on Seed. Stop if the `origin` remote is `spy4x/seed`, because
that is Seed's own repository. It has no `.seed/commit`. A product records one. If a product lacks
it, record it first, as "Start a product" in [docs/products.md](../../../docs/products.md) says.

## Read first

[docs/products.md](../../../docs/products.md), "Take Seed's changes".

## Order of work

1. Check the nightly Seed sync issue and pull request first. `deno task seed:sync --preview`
   lists conflicts on the product's main branch without publishing. `deno task seed:sync` runs
   the nightly sync now.
2. For a manual sync, follow "Take Seed's changes" on a branch of its own.
3. If the patch does not apply, follow "When the patch does not apply" in the same guide.
4. Before the next deploy, check "A server deployed with an older Seed" in
   [docs/deploy-updates.md](../../../docs/deploy-updates.md) for one-time server steps.

## Easy to miss

- `.seed/commit` must name the new Seed commit, also after you resolve conflicts by hand.
- A file the product deleted or took over goes into `.seed/skip`, in the same pull request.
- Some synced features stay off until the product sets new env settings. "When the patch does not
  apply" describes one, the bot check, even for a patch that applies.

## Done when

`deno task check` passes and `.seed/commit` names the commit you synced to.
