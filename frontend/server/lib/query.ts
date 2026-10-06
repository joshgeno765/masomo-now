import { and, or, sql, type SQL } from 'drizzle-orm'
import type { SQLiteColumn } from 'drizzle-orm/sqlite-core'

// Substring match with LIKE wildcards in the search term escaped (matches Prisma's `contains`)
export function contains(column: SQLiteColumn, term: string): SQL {
  const pattern = `%${term.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`
  return sql`${column} LIKE ${pattern} ESCAPE '\\'`
}

export function searchAny(columns: SQLiteColumn[], term: string): SQL | undefined {
  return or(...columns.map((col) => contains(col, term)))
}

export function allOf(conditions: (SQL | undefined)[]): SQL | undefined {
  const present = conditions.filter((cond): cond is SQL => cond !== undefined)
  return present.length ? and(...present) : undefined
}
