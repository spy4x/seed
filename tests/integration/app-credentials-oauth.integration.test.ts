/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
// Deno finds the package's types only without the ending its modules load by.
// @ts-types="@modelcontextprotocol/sdk/client/index"
import { Client as McpClient } from "@modelcontextprotocol/sdk/client/index.js"
// @ts-types="@modelcontextprotocol/sdk/client/auth"
import { UnauthorizedError } from "@modelcontextprotocol/sdk/client/auth.js"
// @ts-types="@modelcontextprotocol/sdk/client/streamableHttp"
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js"
import type { OAuthClientProvider } from "@modelcontextprotocol/sdk/client/auth"
import type { OAuthTokens } from "@modelcontextprotocol/sdk/shared/auth"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { AuthAuditEventType } from "@domain/identity"
import {
  approvalPath,
  approve,
  auditsOf,
  buildApp,
  call,
  createClient,
  formOf,
  mcpStatus,
  METADATA_CLIENT,
  METADATA_REDIRECT,
  open,
  person,
  post,
  redeem,
  REDIRECT,
  refresh,
  refusal,
  sentBy,
  WEB_APP_URL,
} from "./app-credentials.ts"
import { withSchema } from "./demo.ts"

/**
 * An app that connects with credentials a person created, through the real approval page and token
 * endpoint against a real Postgres: who may approve them, which secret gets a token, and what a
 * delete ends.
 */

const { APP_APPROVED, APP_REVOKED } = AuthAuditEventType

/** The approval page's `data-e2e` names and its text. */
async function shown(response: Response) {
  const html = await response.text()
  return { hooks: [...html.matchAll(/data-e2e="([^"]+)"/g)].map(([, name]) => name), html }
}

Deno.test("an MCP client with a typed Client ID and secret connects, and a delete refuses its next request", async () => {
  await withSchema(async (sql) => {
    const app = await buildApp(sql)
    const ada = await person(sql, "ada@example.com")
    const client = await createClient(app, ada)

    const kept: { tokens?: OAuthTokens; verifier?: string; opens?: URL } = {}
    const authProvider: OAuthClientProvider = {
      redirectUrl: REDIRECT,
      clientMetadata: {
        redirect_uris: [REDIRECT],
        token_endpoint_auth_method: "client_secret_post",
      },
      clientInformation: () => sentBy(client),
      tokens: () => kept.tokens,
      saveTokens: (tokens) => void (kept.tokens = tokens),
      redirectToAuthorization: (url) => void (kept.opens = url),
      saveCodeVerifier: (verifier) => void (kept.verifier = verifier),
      codeVerifier: () => kept.verifier!,
    }
    const connect = () => {
      const transport = new StreamableHTTPClientTransport(new URL(`${WEB_APP_URL}/api/v1/mcp`), {
        authProvider,
        // The proxies put `/api` in front of the public addresses and speak plain HTTP behind.
        fetch: (input, init) => {
          const url = new URL(input)
          url.protocol = "http:"
          if (!url.pathname.startsWith("/api/")) url.pathname = `/api${url.pathname}`
          const headers = new Headers(init?.headers)
          headers.set("x-real-ip", "198.51.100.7")
          return Promise.resolve(app.app.request(url.href, { ...init, headers }))
        },
      })
      const mcp = new McpClient({ name: "test", version: "1.0.0" })
      return { mcp, transport, connected: mcp.connect(transport) }
    }

    const first = connect()
    await expect(first.connected).rejects.toThrow(UnauthorizedError)
    const path = kept.opens!.pathname + kept.opens!.search
    const sent = await post(app, path, await formOf(app, path, ada), ada.cookie)
    const back = new URL(sent.headers.get("location")!)
    expect(back.origin + back.pathname).toBe(REDIRECT)
    await first.transport.finishAuth(back.searchParams.get("code")!)

    const { mcp, connected } = connect()
    await connected
    expect(await mcp.ping()).toEqual({})
    expect((await call(app, ada.cookie, "DELETE", `/${client.id}`)).status).toBe(200)
    expect(await mcpStatus(app, kept.tokens!.access_token)).toBe(401)
    await mcp.close()
    expect(app.fetched).toEqual([])
  })
})

Deno.test("the page names the credentials as the person did and says when they were created", async () => {
  await withSchema(async (sql) => {
    const app = await buildApp(sql)
    const ada = await person(sql, "ada@example.com")
    const client = await createClient(app, ada)
    await sql`UPDATE app_credentials SET created_at = '2026-10-04T12:00:00Z'`

    const page = await shown(await open(app, await approvalPath(client.id), ada.cookie))
    expect(page.hooks).toContain("approval")
    expect(page.html).toContain("My assistant")
    expect(page.html).toMatch(/You created these credentials on [^<]*2026/)
    expect(page.html).not.toContain("calls itself")

    await approve(app, client.id, ada)
    const rows = await sql`SELECT name, oauth_client_id FROM api_tokens`
    expect(rows.map((row) => ({ ...row }))).toEqual([
      { name: "My assistant", oauthClientId: client.id },
    ])
    expect((await auditsOf(sql, ada.userId, APP_APPROVED)).length).toBe(1)
  })
})

Deno.test("another account can neither open nor approve nor cancel with the owner's Client ID in the address, and learns no name or address", async () => {
  await withSchema(async (sql) => {
    const app = await buildApp(sql)
    const ada = await person(sql, "ada@example.com")
    const bob = await person(sql, "bob@example.com")
    const client = await createClient(app, ada)
    const path = await approvalPath(client.id)
    const adas = await formOf(app, path, ada)
    const wrongAddress = await approvalPath(client.id, { redirect_uri: "https://example.net/cb" })

    for (
      const response of [
        await open(app, path, bob.cookie),
        await open(app, wrongAddress, bob.cookie),
        await post(app, path, { ...adas, groupId: bob.groupId }, bob.cookie),
        await post(app, path, { ...adas, decision: "deny" }, bob.cookie),
        // The form without the query that names the app: the pending request still does.
        await post(app, "/authorize", { ...adas, groupId: bob.groupId }, bob.cookie),
        // Refused before the password is looked at.
        await post(app, path, { ...adas, password: "wrong" }, bob.cookie),
      ]
    ) {
      expect(response.status).toBeGreaterThanOrEqual(400)
      expect(response.headers.get("location")).toBeNull()
      const { html } = await shown(response)
      expect(html).not.toContain("My assistant")
      expect(html).not.toContain(new URL(REDIRECT).host)
    }
    expect((await shown(await open(app, path, bob.cookie))).hooks).toContain("approval-notYours")
    expect(await sql`SELECT 1 FROM api_tokens`).toEqual([])
    // Ada's own page is still good.
    expect((await post(app, path, adas, ada.cookie)).status).toBe(302)
  })
})

Deno.test("a wrong address stops the person at the page that says to create new credentials", async () => {
  await withSchema(async (sql) => {
    const app = await buildApp(sql)
    const ada = await person(sql, "ada@example.com")
    const client = await createClient(app, ada)
    for (const address of [`${REDIRECT}/`, `${REDIRECT}?a=1`, "https://example.net/cb"]) {
      const path = await approvalPath(client.id, { redirect_uri: address })
      const response = await open(app, path, ada.cookie)
      expect(response.status).toBe(400)
      expect((await shown(response)).hooks).toContain("approval-redirectOwn")
    }
  })
})

Deno.test("an unknown Client ID and a deleted one are unknown apps, and neither is fetched", async () => {
  await withSchema(async (sql) => {
    const app = await buildApp(sql)
    const ada = await person(sql, "ada@example.com")
    const gone = await createClient(app, ada)
    expect((await call(app, ada.cookie, "DELETE", `/${gone.id}`)).status).toBe(200)
    for (const id of [uuidV7(), gone.id]) {
      const response = await open(app, await approvalPath(id), ada.cookie)
      expect(response.status).toBe(400)
      expect((await shown(response)).hooks).toContain("approval-unknown")
    }
    expect(app.fetched).toEqual([])
  })
})

Deno.test("a wrong, empty or missing secret gets no token and spends nothing", async () => {
  await withSchema(async (sql) => {
    const app = await buildApp(sql)
    const ada = await person(sql, "ada@example.com")
    const client = await createClient(app, ada)
    const code = await approve(app, client.id, ada)
    const wrong: Record<string, string>[] = [
      { client_id: client.id, client_secret: "wrong" },
      { client_id: client.id, client_secret: "" },
      { client_id: client.id },
    ]
    for (const presented of wrong) {
      expect(await refusal(await redeem(app, code, presented))).toEqual([401, "invalid_client"])
    }
    const redeemed = await redeem(app, code, sentBy(client))
    expect(redeemed.status).toBe(200)
    const { refresh_token } = await redeemed.json()
    for (const presented of wrong) {
      expect(await refusal(await refresh(app, refresh_token, presented)))
        .toEqual([401, "invalid_client"])
    }
    expect((await refresh(app, refresh_token, sentBy(client))).status).toBe(200)
  })
})

Deno.test("a code and a refresh token work only for the credentials they were given to", async () => {
  await withSchema(async (sql) => {
    const app = await buildApp(sql)
    const ada = await person(sql, "ada@example.com")
    const one = await createClient(app, ada)
    const other = await createClient(app, ada, { name: "Other" })
    expect(await refusal(await redeem(app, await approve(app, one.id, ada), sentBy(other))))
      .toEqual([400, "invalid_grant"])

    const redeemed = await redeem(app, await approve(app, one.id, ada), sentBy(one))
    const { refresh_token } = await redeemed.json()
    expect(await refusal(await refresh(app, refresh_token, sentBy(other))))
      .toEqual([400, "invalid_grant"])
  })
})

Deno.test("an app with a published address cannot redeem for credentials, nor the reverse", async () => {
  await withSchema(async (sql) => {
    const app = await buildApp(sql)
    const ada = await person(sql, "ada@example.com")
    const client = await createClient(app, ada)
    const published = { client_id: METADATA_CLIENT }
    expect(await refusal(await redeem(app, await approve(app, client.id, ada), published)))
      .toEqual([401, "invalid_client"])
    expect(
      await refusal(
        await redeem(app, await approve(app, METADATA_CLIENT, ada), {
          ...sentBy(client),
          redirect_uri: METADATA_REDIRECT,
        }),
      ),
    ).toEqual([400, "invalid_grant"])
  })
})

Deno.test("PKCE stays required of an app with a secret", async () => {
  await withSchema(async (sql) => {
    const app = await buildApp(sql)
    const ada = await person(sql, "ada@example.com")
    const client = await createClient(app, ada)
    const bare = new URLSearchParams({
      response_type: "code",
      client_id: client.id,
      redirect_uri: REDIRECT,
    })
    const opened = await open(app, `/authorize?${bare}`, ada.cookie)
    expect(new URL(opened.headers.get("location")!).searchParams.get("error"))
      .toBe("invalid_request")
    const code = await approve(app, client.id, ada)
    const redeemed = await redeem(app, code, { ...sentBy(client), code_verifier: "a".repeat(43) })
    expect(await refusal(redeemed)).toEqual([400, "invalid_grant"])
  })
})

Deno.test("the refresh token stays the same and ends with the approval, which leaves the credentials", async () => {
  await withSchema(async (sql) => {
    const app = await buildApp(sql)
    const ada = await person(sql, "ada@example.com")
    const client = await createClient(app, ada)
    const first = await (await redeem(app, await approve(app, client.id, ada), sentBy(client)))
      .json()
    const second = await (await refresh(app, first.refresh_token, sentBy(client))).json()
    expect(second.refresh_token).toBe(first.refresh_token)
    expect(await mcpStatus(app, second.access_token)).toBe(200)

    const [{ id }] = await sql<{ id: string }[]>`SELECT id FROM api_tokens`
    await app.db.apiTokens.revoke({ userId: ada.userId, tokenId: id }, "owner")
    expect(await mcpStatus(app, second.access_token)).toBe(401)
    expect(await refusal(await refresh(app, first.refresh_token, sentBy(client))))
      .toEqual([400, "invalid_grant"])

    const again = await redeem(app, await approve(app, client.id, ada), sentBy(client))
    expect(again.status).toBe(200)
  })
})

Deno.test("deleting the credentials ends every approval of them: no access, no refresh, no waiting code", async () => {
  await withSchema(async (sql) => {
    const app = await buildApp(sql)
    const ada = await person(sql, "ada@example.com")
    const client = await createClient(app, ada)
    const kept = await createClient(app, ada, { name: "Kept" })
    const tokensOf = async (from: typeof client) =>
      await (await redeem(app, await approve(app, from.id, ada), sentBy(from))).json()
    const tokens = await tokensOf(client)
    const others = await tokensOf(kept)
    const waiting = await approve(app, client.id, ada)

    expect((await call(app, ada.cookie, "DELETE", `/${client.id}`)).status).toBe(200)

    expect(await mcpStatus(app, tokens.access_token)).toBe(401)
    expect(await refusal(await refresh(app, tokens.refresh_token, sentBy(client))))
      .toEqual([401, "invalid_client"])
    expect(await refusal(await redeem(app, waiting, sentBy(client))))
      .toEqual([401, "invalid_client"])
    const live = await sql<{ oauthClientId: string }[]>`
      SELECT oauth_client_id FROM api_tokens WHERE revoked_at IS NULL
    `
    expect(live.map((row) => row.oauthClientId)).toEqual([kept.id])
    const revoked = await auditsOf(sql, ada.userId, APP_REVOKED)
    expect(revoked.length).toBeGreaterThan(0)
    for (const identifier of revoked) expect(identifier).toContain("reason=credentials-deleted")
    expect(await mcpStatus(app, others.access_token)).toBe(200)
  })
})

Deno.test("an approval sent while the credentials are being deleted leaves no access behind", async () => {
  await withSchema(async (sql) => {
    const app = await buildApp(sql)
    const ada = await person(sql, "ada@example.com")
    const client = await createClient(app, ada)
    const path = await approvalPath(client.id)
    const fields = await formOf(app, path, ada)
    // The delete holds the person's lock until the approval waits for it.
    let sent: Promise<Response> | undefined
    await app.db.begin(async (tx) => {
      await tx.lockUser(ada.userId)
      sent = Promise.resolve(post(app, path, fields, ada.cookie))
      for (let tries = 0;; tries++) {
        const [{ waiting }] = await sql<{ waiting: number }[]>`
          SELECT count(*)::int AS waiting FROM pg_stat_activity
          WHERE datname = current_database() AND wait_event_type = 'Lock'
        `
        if (waiting > 0) break
        if (tries > 1000) throw new Error("the approval never waited for the person's lock")
        await new Promise((resolve) => setTimeout(resolve, 10))
      }
      await tx.appCredentials.remove(ada.userId, client.id, "owner")
    })
    const refused = await sent!
    expect(refused.status).toBe(403)
    expect((await shown(refused)).hooks).toContain("approval-unknown")
    expect(await sql`SELECT 1 FROM api_tokens`).toEqual([])
  })
})

Deno.test("while the database fails, an app with credentials gets a server error, never an unknown app", async () => {
  await withSchema(async (sql) => {
    const app = await buildApp(sql)
    const ada = await person(sql, "ada@example.com")
    const client = await createClient(app, ada)
    const code = await approve(app, client.id, ada)
    await sql`ALTER TABLE app_credentials RENAME TO app_credentials_away`
    expect((await redeem(app, code, sentBy(client))).status).toBe(500)
    expect((await open(app, await approvalPath(client.id), ada.cookie)).status).toBe(500)
    await sql`ALTER TABLE app_credentials_away RENAME TO app_credentials`
    expect((await redeem(app, code, sentBy(client))).status).toBe(200)
    expect(JSON.stringify([app.logged, app.reported])).not.toContain(client.secret)
  })
})
