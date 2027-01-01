# Deploy reference

This page lists two facts of the deploy that readers look up. How to deploy is in
[Deploy to a server](deploy.md) and [Deploy an update](deploy-updates.md).

| Fact           | What is true                                                                                                      | Where                                                    |
| -------------- | ----------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| Podman Compose | When Compose's `config` cannot be read, as with `podman-compose`, the deploy is one `compose up`, with no checks. | `infra/scripts/compose.ts`                               |
| Image versions | Every image has a pinned version. The SPA and admin app also pin the nginx digest.                                | `apps/spa/dockerfile.prod`, `apps/admin/dockerfile.prod` |

## Podman Compose

Before and after `compose up`, the deploy checks for a busy host port, a service that cannot
start, a recreated network and each container's health. They read Compose's `config`. When that
cannot be read, as with `podman-compose`, the deploy runs as one `compose up` with no checks. When
only a check before the start cannot be made, that check is skipped and the start goes on. When the
health of the product services cannot be read after the start, the deploy exits 1 (`The health of
… could not be read`).

`podman-compose` starts no SPA with `SPA=false` ([Without the SPA](apps.md#without-the-spa)), but it
leaves one that already runs. Run `deno task compose down` before you set `SPA=false`, then deploy.

A server that runs Podman also needs `CONTAINER_PROVIDER=podman` in its env file
([Deploy an update](deploy-updates.md#a-server-deployed-with-an-older-seed)).

## The nginx base image

Keep the `nginx-runtime` stages in `apps/spa/dockerfile.prod` and `apps/admin/dockerfile.prod`
identical. Update the version and digest together in both files. Each build upgrades Alpine
packages before switching back to user 101. The weekly scan builds this stage from the SPA.

## Next

- [Deploy to a server](deploy.md): from a fresh server to a healthy deployment.
- [Deploy an update](deploy-updates.md): every deploy after the first, and rolling back.
