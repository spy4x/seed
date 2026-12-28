# Publish a release

How a version tag publishes your product's images to Docker Hub and downloads to GitHub.

**You need** the release pipeline and its repository secret `github_release_token` set up as
[the CI guide](woodpecker-ci-setup.md#releases) says,
and `IMAGE_PREFIX` set in [`.woodpecker/release.yml`](../.woodpecker/release.yml).

## Before the first release

Keep `<IMAGE_PREFIX>-base` public: the release pipeline pulls it without a login, and it holds
Deno and the installed dependencies, not the source tree. A new Docker Hub repository is public
unless the account says otherwise, and the other images hold the built product (`-api` and `-mpa`
the whole source tree), so unless the product is open source make `-api`, `-api-node`, `-api-bun`,
`-spa`, `-mpa`, `-mpa-node`, `-mpa-bun` and `-admin` private before the first tag. `-db` holds only
Postgres and time-zone names, so it may stay public.

## Releases

1. Switch to `main` and pull. The tag must point at a commit on `main`:

   ```sh
   git switch main && git pull --ff-only
   ```

2. Tag the release:

   ```sh
   git tag v1.2.3
   ```

3. Push the tag:

   ```sh
   git push origin v1.2.3
   ```

The pipeline publishes `<IMAGE_PREFIX>-base`, `-api`, `-api-node`, `-api-bun`, `-spa`, `-mpa`,
`-mpa-node`, `-mpa-bun`, `-admin` and `-db`. The worker
runs the API image of its runtime. It
refuses a tag whose commit is not on `main`.

After all images are pushed, the GitHub release offers `compose.images.yml` and
`images.env.example`. Both use the product's Docker Hub prefix and the exact tag.
Generate your own secrets before using the example. A tag such as `v1.2.3-rc.1` creates a
pre-release and leaves `latest` unchanged on both GitHub and Docker Hub.

## Next

- [Deploy an update](deploy-updates.md)
- [The CI guide](woodpecker-ci-setup.md)
