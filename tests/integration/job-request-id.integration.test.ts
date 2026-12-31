/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { AppDbBase } from "../../apps/api/services/db-base.ts"
import { createApiApp } from "../../apps/api/app.ts"
import { createSignIn } from "../../apps/api/services/sign-in.ts"
import { createAuthRoute } from "../../apps/api/routes/auth.ts"
import { createDataExportRoute } from "../../apps/api/routes/data-export.ts"
import { requestTrace } from "../../apps/api/services/request-trace.ts"
import { createMutationGuards } from "../../apps/api/middlewares/mutation-guards.ts"
import { createAuthRateLimits } from "../../apps/api/middlewares/auth-rate-limits.ts"
import { BOT_CHECK_OFF } from "../../apps/api/_testing/bot-check.ts"
import { MailTransport } from "@server/mail/mail.ts"
import {
  fakeTotpFailures,
  generousLimits,
  testSignInDevice,
} from "../../apps/api/_testing/auth-routes.ts"
import { DATA_EXPORT_BUILD_JOB, requestDataExport } from "@server/auth/data-export.ts"
import { traceJobsFrom } from "@server/jobs/jobs.ts"
import { COOKIE_SECRET, PASSWORD, PEPPER, signUpVisitor, withSchema } from "./demo.ts"

/**
 * A real API request that queues a job other than a mail: the job's row names the request, the
 * one the response's `X-Request-Id` header carries. Needs "DB_HOST", "DB_USER", "DB_PASS" and
 * "DB_NAME" (`test:integration:throwaway`).
 */

const WEB_APP = "http://app.example.com"
const SAME_ORIGIN = { origin: WEB_APP, "sec-fetch-site": "same-origin" }

Deno.test("a data export asked for in a request queues a job that records the request's id", async () => {
  await withSchema(async (sql) => {
    await signUpVisitor(sql, "visitor@example.net")
    const signIn = createSignIn({
      db: new AppDbBase({ sql }),
      pepper: PEPPER,
      cookieSecret: COOKIE_SECRET,
      secureCookie: false,
      sessionMinutes: 60,
      totpIssuer: "example.test",
    })
    const mutationGuards = createMutationGuards(WEB_APP)
    const app = await createApiApp({
      write: () => {},
      parseAuth: signIn.auth.parseAuth,
      isProxyPeer: () => Promise.resolve(false),
    })
    app.route(
      "/auth",
      createAuthRoute({
        signIn,
        emit: () => {},
        mutationGuards,
        rateLimits: createAuthRateLimits(generousLimits),
        totpFailures: fakeTotpFailures([]),
        passwordFailures: fakeTotpFailures([]),
        signInDevice: testSignInDevice,
        emailCodeFailures: fakeTotpFailures([]),
        requestEmailCode: () => Promise.resolve(),
        botCheck: BOT_CHECK_OFF,
        mail: { transport: MailTransport.Console },
      }),
    )
    app.route(
      "/account/data-export",
      createDataExportRoute({
        auth: signIn.auth,
        mutationGuards,
        limit: (_c, next) => next(),
        latest: () => Promise.resolve(null),
        request: (userId) => requestDataExport(sql, userId),
        readyFile: () => Promise.resolve(null),
        signDownload: () => Promise.resolve(``),
        filesOn: true,
      }),
    )
    const signedIn = await app.request(`${WEB_APP}/api/auth/password/check`, {
      method: "POST",
      headers: { ...SAME_ORIGIN, "content-type": "application/json" },
      body: JSON.stringify({ login: "visitor@example.net", password: PASSWORD }),
    })
    expect(signedIn.status).toBe(200)
    const cookie = signedIn.headers.getSetCookie().map((set) => set.split(";")[0]).join("; ")

    // What `apps/api/index.ts` installs once at start-up.
    traceJobsFrom(() => requestTrace()?.requestId)
    try {
      const response = await app.request(`${WEB_APP}/api/account/data-export`, {
        method: "POST",
        headers: { ...SAME_ORIGIN, cookie },
      })
      expect(response.status).toBe(201)
      const requestId = response.headers.get(`x-request-id`)
      expect(requestId).not.toBeNull()
      expect(
        await sql`
          SELECT request_id, client_ip FROM outbox_events WHERE event_kind = ${DATA_EXPORT_BUILD_JOB}
        `,
      ).toEqual([{ requestId, clientIp: null }])
    } finally {
      traceJobsFrom(() => undefined)
    }
  })
})
