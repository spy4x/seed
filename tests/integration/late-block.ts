import type postgres from "postgres"
import { AppDbBase } from "../../apps/api/services/db-base.ts"

/**
 * Makes `db`'s first `admin.isBlocked` answer as before and then block that user over `sql`: an
 * operator's block that commits right after a sign-in's early check, before its transaction.
 * Later checks, inside `db.begin()` too, read the database as it is.
 */
export function blockAfterFirstCheck(db: AppDbBase, sql: postgres.Sql): void {
  const admin = Object.getOwnPropertyDescriptor(AppDbBase.prototype, "admin")!.get!
  let blocked = false
  Object.defineProperty(db, "admin", {
    get(this: AppDbBase) {
      const real: AppDbBase["admin"] = admin.call(this)
      return {
        ...real,
        isBlocked: async (userId: number) => {
          const answer = await real.isBlocked(userId)
          if (!blocked) {
            blocked = true
            await sql`UPDATE users SET blocked_at = now() WHERE id = ${userId}`
          }
          return answer
        },
      }
    },
  })
}
