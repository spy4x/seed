/// <reference lib="deno.ns" />
import { expect } from "@std/expect"

// After a deploy an old page may request a chunk that has disappeared.
for (const app of [`admin`, `spa`]) {
  const path = `apps/${app}/nginx.conf`
  const config = (await Deno.readTextFile(new URL(`../${path}`, import.meta.url)))
    .replace(/#.*$/gm, ``)
    .replace(/\s+/g, ` `)
  const headers = `include /etc/nginx/${app}/security-headers.conf;`

  Deno.test(`${app} revalidates the start page on direct and fallback requests`, () => {
    const page = config.match(/location = \/index\.html \{([^}]*)\}/)?.[1]
    expect(config).toContain(`index index.html;`)
    expect(config).toMatch(/location \/ \{[^}]*try_files \$uri \$uri\/ \/index\.html;/)
    expect(page, `Set no-cache on /index.html in ${path}`).toContain(
      `add_header Cache-Control "no-cache" always;`,
    )
    expect(page, `Restore the security headers on /index.html in ${path}`).toContain(headers)
  })

  Deno.test(`${app} marks assets immutable for a year but leaves 404s out`, () => {
    const assets = config.match(/location \/assets\/ \{([^}]*)\}/)?.[1]
    expect(assets, `Return 404 for missing assets in ${path}`).toContain(`try_files $uri =404;`)
    expect(assets, `Cache successful asset responses without always in ${path}`).toContain(
      `add_header Cache-Control "public, max-age=31536000, immutable";`,
    )
    expect(assets, `Restore the security headers on /assets/ in ${path}`).toContain(headers)
  })

  Deno.test(`${app} hides the nginx version on the whole server`, () => {
    const server = config.slice(config.indexOf(`server {`))
      .replace(/location [^{]*\{[^}]*\}/g, ``)
    expect(server, `Add "server_tokens off;" to server {}, outside location blocks, in ${path}`)
      .toContain(`server_tokens off;`)
  })
}
