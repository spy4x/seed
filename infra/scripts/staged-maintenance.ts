/// <reference lib="deno.ns" />

/** Temporary public response during a migration that requires downtime. */
export function maintenanceResponse(): Response {
  return new Response(null, {
    status: 503,
    headers: { "Retry-After": `60`, "Cache-Control": `no-store` },
  })
}

if (import.meta.main) Deno.serve({ port: 8080 }, maintenanceResponse)
