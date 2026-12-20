/// <reference lib="deno.ns" />
/**
 * `deno task load:group`: builds, removes or explains the large load-test group of one tier
 * (spy4x/seed#440). docs/large-group.md#the-tiers says what a tier holds; docs/load-tests.md says
 * how to run it against the local stack or the public demo.
 *
 * - It reads the database's name, user and password from one env file, `infra/envs/.env` unless
 *   `--env-file` names another, and refuses one that describes neither a development stack nor the
 *   public demo (`connectionTarget`).
 * - It connects to 127.0.0.1 only, on the port the stack publishes or the one `--port` names (an
 *   SSH tunnel to the demo server). The task's network grant allows no other host.
 *
 * @module
 */
import postgres from "postgres"
import { readEnvFile } from "../../infra/scripts/env-file.ts"
import { buildGroup, removeGroup } from "./group-db.ts"
import { explainGroup } from "./group-explain.ts"
import { connectionTarget, parseGroupArgs, planTier } from "./group-plan.ts"

const command = (() => {
  try {
    return parseGroupArgs(Deno.args)
  } catch (error) {
    console.error((error as Error).message)
    Deno.exit(2)
  }
})()

const target = await (async () => {
  try {
    return connectionTarget(await readEnvFile(command.envFile), command.port)
  } catch (error) {
    console.error((error as Error).message)
    Deno.exit(2)
  }
})()
const sql = postgres({
  host: `127.0.0.1`,
  port: target.port,
  database: target.database,
  username: target.user,
  password: target.password,
  max: 1,
  transform: postgres.camel,
  onnotice: () => {},
})
const log = (line: string) => console.log(line)

try {
  if (command.action === `build`) {
    const result = await buildGroup(sql, planTier(command.tier), command.members, log)
    console.log(`Group ${result.groupId} "${result.name}"`)
  } else if (command.action === `remove`) {
    let groups = 0
    for (const tier of command.tiers) {
      const removed = await removeGroup(sql, planTier(tier))
      groups += removed.groups
      console.log(
        `${tier}: removed ${removed.groups} group, ${removed.people} generated people, ` +
          `${removed.notifications} notifications`,
      )
    }
    // Up to a million deleted rows stay in the indexes until autovacuum gets to them, and every
    // search of every group pays for them meanwhile (docs/large-group.md): clean them now.
    if (groups > 0) {
      await sql`VACUUM (ANALYZE) notes, note_tags, tags, group_change_tombstones, group_members,
        audit_events, notifications, users, auth_users`
      console.log(`Vacuumed the tables the groups used`)
    }
  } else {
    console.log(await explainGroup(sql, planTier(command.tier)))
  }
} finally {
  await sql.end({ timeout: 5 })
}
