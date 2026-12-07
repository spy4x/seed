import type postgres from "postgres"

/**
 * Lets a repository built on the pool run inside its caller's transaction too, typed as the pool.
 *
 * In `postgres@4.2.0` a transaction handle is not a `Sql`: it lacks what only a pool has
 * (`reserve`, `listen`, `end`, `options`). Its `begin` opens a savepoint instead of a transaction,
 * so a repository's own `begin` nests inside the caller's transaction and rolls back with it. The
 * two `begin` overloads differ only in their return type (the pool's `Leasing` is a promise),
 * which is why a call on `postgres.Sql | postgres.TransactionSql` does not compile.
 *
 * Only for a class that uses nothing a handle lacks: calling a pool-only method on a handle
 * throws a `TypeError` at run time.
 */
export function asPool(sql: postgres.Sql | postgres.TransactionSql): postgres.Sql {
  return sql as postgres.Sql
}
