/**
 * Thin helpers over D1. D1 has no synchronous API like better-sqlite3, so every
 * query returns a promise and the callers await it.
 */

function statement(db: D1Database, sql: string, params: unknown[]): D1PreparedStatement {
  const prepared = db.prepare(sql)
  return params.length > 0 ? prepared.bind(...params) : prepared
}

export async function all<T>(
  db: D1Database,
  sql: string,
  ...params: unknown[]
): Promise<T[]> {
  const result = await statement(db, sql, params).all<T>()
  return result.results ?? []
}

export async function first<T>(
  db: D1Database,
  sql: string,
  ...params: unknown[]
): Promise<T | null> {
  return (await statement(db, sql, params).first<T>()) ?? null
}

/** Returns the number of changed rows. */
export async function run(db: D1Database, sql: string, ...params: unknown[]): Promise<number> {
  const result = await statement(db, sql, params).run()
  return result.meta?.changes ?? 0
}
