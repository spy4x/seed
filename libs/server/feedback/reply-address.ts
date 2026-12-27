import type postgres from "postgres"

/**
 * The address a reply to the feedback `f` goes to, as a subquery: the sender's first proven one, as
 * the account mails choose it, or NULL. An address nobody proved may be a stranger's.
 */
export function replyAddress(sql: postgres.Sql | postgres.TransactionSql) {
  return sql`(
    SELECT k.proven_email FROM auth_keys k
    WHERE k.user_id = f.user_id AND k.proven_email IS NOT NULL
    ORDER BY k.id
    LIMIT 1
  )`
}
