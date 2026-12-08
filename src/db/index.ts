import Database from 'better-sqlite3'
import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

import { config } from '../config.js'
import { SCHEMA } from './schema.js'

export type DB = Database.Database

let instance: DB | null = null

export function openDb(path: string = config.dbPath): DB {
  const target = path === ':memory:' ? path : resolve(path)
  if (target !== ':memory:') {
    mkdirSync(dirname(target), { recursive: true })
  }
  const db = new Database(target)
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  db.pragma('busy_timeout = 5000')
  db.exec(SCHEMA)
  return db
}

export function getDb(): DB {
  if (!instance) instance = openDb()
  return instance
}

/** Used by tests to swap in a fresh in-memory database. */
export function setDb(next: DB | null): void {
  instance = next
}
