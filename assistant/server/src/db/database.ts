import { DatabaseSync } from 'node:sqlite';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createStartupBackup } from '../services/backupService.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dbPath = path.join(__dirname, '../../data/trainer.db');

let db: DatabaseSync;

/** Инициализация SQLite (встроенный node:sqlite, без native-сборки) */
export function initDatabase(): DatabaseSync {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });

  const isNew = !fs.existsSync(dbPath);
  db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA foreign_keys = ON');

  db.exec(`
    CREATE TABLE IF NOT EXISTS athletes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      last_name TEXT NOT NULL,
      first_name TEXT NOT NULL,
      UNIQUE(last_name, first_name)
    );

    CREATE TABLE IF NOT EXISTS recurring_trainings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      location TEXT NOT NULL DEFAULT 'putilkovo',
      day_of_week INTEGER NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS recurring_training_athletes (
      recurring_id INTEGER NOT NULL,
      athlete_id INTEGER NOT NULL,
      PRIMARY KEY (recurring_id, athlete_id),
      FOREIGN KEY (recurring_id) REFERENCES recurring_trainings(id) ON DELETE CASCADE,
      FOREIGN KEY (athlete_id) REFERENCES athletes(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS training_slots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      location TEXT NOT NULL DEFAULT 'putilkovo',
      date TEXT NOT NULL,
      day_of_week INTEGER NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      is_always INTEGER DEFAULT 0,
      note TEXT DEFAULT '',
      recurring_id INTEGER,
      FOREIGN KEY (recurring_id) REFERENCES recurring_trainings(id) ON DELETE SET NULL,
      UNIQUE(location, date, start_time)
    );

    CREATE TABLE IF NOT EXISTS slot_athletes (
      slot_id INTEGER NOT NULL,
      athlete_id INTEGER NOT NULL,
      PRIMARY KEY (slot_id, athlete_id),
      FOREIGN KEY (slot_id) REFERENCES training_slots(id) ON DELETE CASCADE,
      FOREIGN KEY (athlete_id) REFERENCES athletes(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS group_training_overrides (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      location TEXT NOT NULL,
      date TEXT NOT NULL,
      template_type TEXT NOT NULL,
      day_of_week INTEGER NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      is_cancelled INTEGER DEFAULT 0,
      UNIQUE(location, date, template_type)
    );

    CREATE TABLE IF NOT EXISTS history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      location TEXT NOT NULL DEFAULT 'putilkovo',
      date TEXT NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      type TEXT NOT NULL,
      athletes TEXT NOT NULL DEFAULT '—',
      comment TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS change_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      location TEXT NOT NULL DEFAULT 'putilkovo',
      action TEXT NOT NULL,
      athlete TEXT DEFAULT '',
      old_value TEXT DEFAULT '',
      new_value TEXT DEFAULT '',
      details TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS undo_stack (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      location TEXT NOT NULL,
      payload TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS app_state (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  migrateDatabase(db);

  if (!isNew) {
    createStartupBackup();
  }

  return db;
}

/** Миграции схемы для существующих баз данных */
function migrateDatabase(db: DatabaseSync): void {
  addColumnIfMissing(db, 'training_slots', 'location', "TEXT NOT NULL DEFAULT 'putilkovo'");
  addColumnIfMissing(db, 'training_slots', 'note', "TEXT DEFAULT ''");
  addColumnIfMissing(db, 'recurring_trainings', 'location', "TEXT NOT NULL DEFAULT 'putilkovo'");
  addColumnIfMissing(db, 'history', 'location', "TEXT NOT NULL DEFAULT 'putilkovo'");
  addColumnIfMissing(db, 'change_log', 'location', "TEXT NOT NULL DEFAULT 'putilkovo'");
  addColumnIfMissing(db, 'change_log', 'athlete', "TEXT DEFAULT ''");
  addColumnIfMissing(db, 'change_log', 'old_value', "TEXT DEFAULT ''");
  addColumnIfMissing(db, 'change_log', 'new_value', "TEXT DEFAULT ''");

  const columns = db.prepare('PRAGMA table_info(training_slots)').all() as Array<{ name: string }>;
  const hasNote = columns.some((c) => c.name === 'note');
  if (hasNote) {
    db.exec(`UPDATE training_slots SET note = 'ВСЕГДА' WHERE is_always = 1 AND (note IS NULL OR note = '')`);
  }
}

function addColumnIfMissing(db: DatabaseSync, table: string, column: string, definition: string): void {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!columns.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

export function getDb(): DatabaseSync {
  if (!db) {
    return initDatabase();
  }
  return db;
}

export function getDbPath(): string {
  return dbPath;
}
