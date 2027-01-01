import { PostgresEnvName } from "@spy4x/server/db"
import { type EnvReader, processEnv, readEnvRecord } from "@spy4x/platform/server/process"

/**
 * The Postgres variables `createSqlFromEnv` reads, from `env`. The one list every API and worker
 * connection takes, so a variable the library's parser starts reading reaches all of them.
 */
export function postgresEnv(env: EnvReader = processEnv): Record<string, string | undefined> {
  return readEnvRecord(Object.values(PostgresEnvName), env)
}
