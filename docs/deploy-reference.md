# Deploy reference

> Also on the website: [seedsaas.com/docs/deploy-reference](https://seedsaas.com/docs/deploy-reference).

This page lists two facts of the deploy that readers look up. How to deploy is in
[Deploy to a server](deploy.md) and [Deploy an update](deploy-updates.md).

| Fact                  | What is true                                                                          | Where                                          |
| --------------------- | ------------------------------------------------------------------------------------- | ---------------------------------------------- |
| Podman Compose        | A check that cannot read what Compose prints, as `podman-compose` may, is skipped.    | `infra/scripts/compose-checks.ts`              |
| Image versions        | Every image has a pinned version, except the nginx base of the SPA and admin images.  | `apps/spa/dockerfile.prod`, `apps/admin/dockerfile.prod` |

## Podman Compose

Before and after `compose up`, the deploy checks for a busy host port, a service that cannot
start, a recreated network and each container's health. Each check reads what Compose prints. When
the output is in a form the check does not know, such as `podman-compose`'s, the check is skipped
and the deploy runs as one `compose up`, without the check.

A server that runs Podman also needs `CONTAINER_PROVIDER=podman` in its env file
([Deploy an update](deploy-updates.md#a-server-deployed-with-an-older-seed)).

## The nginx base image

Both `apps/spa/dockerfile.prod` and `apps/admin/dockerfile.prod` end `FROM
docker.io/nginxinc/nginx-unprivileged:stable-alpine`: a moving tag, with no version and no digest.
Each build takes the newest stable image. The other images name a version.

## Next

- [Deploy to a server](deploy.md): from a fresh server to a healthy deployment.
- [Deploy an update](deploy-updates.md): every deploy after the first, and rolling back.
