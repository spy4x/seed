# The image the `runtimes` step in .woodpecker/ci.yml runs in: the Node image with the Deno and Bun
# releases and unzip, so the step downloads and installs nothing. .woodpecker/ci-image.yml builds
# and publishes it on a `ci-image-<n>` tag, as the tag `runtimes-<n>` of the CI image's repository
# (docs/woodpecker-ci-setup.md, "The CI image"). A change here takes effect only when you publish a
# new tag and pin its digest in the step and in its copy, the `runtimes` job of
# .github/workflows/browser.yml.
#
# Node 26.13.0, Deno 2.9.7 and Bun 1.4.4 must equal the versions of the API and website images
# (apps/api/dockerfile.node, apps/api/dockerfile.bun) and `DENO_VERSION` in
# infra/envs/.env.example. Change them together.
FROM docker.io/library/node:26.13.0-bookworm@sha256:fa52d1669505e29b58c042875b1d65c229e0787a3610fd52869b22b68e480853

# unzip unpacks the Deno and Bun releases below.
RUN apt-get update -qq \
  && apt-get install -y -qq --no-install-recommends unzip \
  && find /var/lib/apt/lists -mindepth 1 -delete

# The pinned releases themselves, each checked against its SHA-256.
RUN curl -fsSL --retry 5 --retry-all-errors --retry-delay 5 -o /tmp/deno.zip https://github.com/denoland/deno/releases/download/v2.9.7/deno-x86_64-unknown-linux-gnu.zip \
  && echo "c6527f24f4b16031d3ae4fa9f658d5f11534c8d84ce7dc8502420280919c3490  /tmp/deno.zip" | sha256sum -c - \
  && unzip -q -o /tmp/deno.zip -d /usr/local/bin \
  && curl -fsSL --retry 5 --retry-all-errors --retry-delay 5 -o /tmp/bun.zip https://github.com/oven-sh/bun/releases/download/bun-v1.4.4/bun-linux-x64.zip \
  && echo "bf8ccbfb2b0b80159e0f9a6d15c55317add8077534dbc6130a3edb52fccb395c  /tmp/bun.zip" | sha256sum -c - \
  && unzip -q -o -j /tmp/bun.zip bun-linux-x64/bun -d /usr/local/bin \
  && chmod +x /usr/local/bin/deno /usr/local/bin/bun \
  && find /tmp/deno.zip /tmp/bun.zip -delete
