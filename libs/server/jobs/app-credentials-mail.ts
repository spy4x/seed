import type postgres from "postgres"
import type { EmailTrace } from "@spy4x/email/message"
import { appCredentialsMail } from "../mail/app-credentials-mail.ts"
import { readMailReader } from "../mail/reader.ts"
import type { ApiTokenCreatedMailDeps } from "./api-token-mail.ts"
import { enqueueJob, type JobHandler } from "./jobs.ts"

/** The job that tells a person app credentials were created. Its aggregate id is the Client ID. */
export const APP_CREDENTIALS_MAIL_JOB = "app-credentials.created-mail"

/** Queues the mail about credentials `id` in the caller's transaction, the create's own. */
export async function enqueueAppCredentialsMail(
  tx: postgres.Sql,
  id: string,
  trace?: EmailTrace,
): Promise<void> {
  await enqueueJob(tx, APP_CREDENTIALS_MAIL_JOB, id, { inMs: 0 }, trace)
}

/**
 * Mails the owner of the credentials the job names, at their first proven address. Credentials
 * deleted since send nothing, and an address nobody proved gets nothing, as for the other account
 * mails. A failed send throws, so the job is retried.
 */
export function appCredentialsMailJob(deps: ApiTokenCreatedMailDeps): JobHandler {
  const { sql } = deps
  return async (event) => {
    if (!deps.sender) return
    const [credentials] = await sql<{
      name: string
      redirectUri: string
      createdAt: Date
      userId: number
      email: string | null
    }[]>`
      SELECT app_credentials.name, app_credentials.redirect_uri AS "redirectUri",
        app_credentials.created_at AS "createdAt", app_credentials.user_id AS "userId", (
          SELECT auth_keys.proven_email FROM auth_keys
          WHERE auth_keys.user_id = app_credentials.user_id AND auth_keys.proven_email IS NOT NULL
          ORDER BY auth_keys.id
          LIMIT 1
        ) AS email
      FROM app_credentials
      WHERE app_credentials.id = ${event.aggregateId}
    `
    if (!credentials) return
    const { name, redirectUri, createdAt, userId, email } = credentials
    if (!email) {
      deps.log("warn: an app credentials mail was not sent: the account has no proven address")
      return
    }
    const result = await deps.sender.send(appCredentialsMail(deps.brand, {
      to: email,
      name,
      redirectHost: new URL(redirectUri).host,
      at: createdAt,
      reader: await readMailReader(sql, userId),
    }))
    if (!result.ok) {
      deps.log("error: an app credentials mail was not sent and will be retried")
      throw new Error("App credentials mail not sent")
    }
  }
}
