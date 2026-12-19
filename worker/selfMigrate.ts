// TEMPORARY: applies migrations 0002 + 0003 to the live D1 database on first request, because
// nobody with Wrangler/dashboard access can run them. Remove this file (and its call in index.ts)
// once the deployed app has served one request.
import type { Db } from "./auth";

let done: Promise<void> | undefined;

const hasUsers = async (db: Db) => !!(await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='users'").first());

async function migrate(db: Db) {
  if (await hasUsers(db)) return;
  try {
    // One batch = one transaction. If another isolate already ran it, ALTER fails and nothing (no DELETE) is applied.
    await db.batch([
      db.prepare("DELETE FROM sessions"),
      db.prepare("DELETE FROM projects"),
      db.prepare("CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE COLLATE NOCASE, passwordHash TEXT NOT NULL, salt TEXT NOT NULL, createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)"),
      db.prepare("CREATE TABLE auth_sessions (tokenHash TEXT PRIMARY KEY, userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expiresAt INTEGER NOT NULL)"),
      db.prepare("ALTER TABLE projects ADD COLUMN userId TEXT REFERENCES users(id)"),
      db.prepare("CREATE INDEX projects_user ON projects(userId, updatedAt)"),
    ]);
  } catch (error) {
    if (!(await hasUsers(db))) throw error;
  }
  // Tell Wrangler these migrations are applied, if it tracks this database.
  if (await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='d1_migrations'").first()) {
    await db.prepare("INSERT OR IGNORE INTO d1_migrations(name) VALUES ('0002_accounts.sql'), ('0003_usernames.sql')").run();
  }
}

export function ensureSchema(db: Db) {
  return (done ??= migrate(db).catch((error) => { done = undefined; throw error; }));
}
