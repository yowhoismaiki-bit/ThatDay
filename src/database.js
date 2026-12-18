
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { config } from './config.js';

fs.mkdirSync(path.dirname(config.databaseFile), { recursive: true });

export const db = new Database(config.databaseFile);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS players (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  phone TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  display_name TEXT NOT NULL,
  personnel_id TEXT UNIQUE,

  wall TEXT NOT NULL,
  district TEXT NOT NULL,
  danger TEXT NOT NULL DEFAULT 'High',

  gold INTEGER NOT NULL DEFAULT 1000,
  bank INTEGER NOT NULL DEFAULT 0,

  level INTEGER NOT NULL DEFAULT 1,
  xp INTEGER NOT NULL DEFAULT 0,
  survival INTEGER NOT NULL DEFAULT 50,
  reputation INTEGER NOT NULL DEFAULT 0,

  avatar_path TEXT,
  cover_path TEXT,
  bio TEXT,

  regiment TEXT,
  regiment_rank TEXT NOT NULL DEFAULT 'Recruit',

  debt INTEGER NOT NULL DEFAULT 0,
  rent_due INTEGER NOT NULL DEFAULT 0,
  protection_due INTEGER NOT NULL DEFAULT 0,
  rent_exempt_until_level INTEGER NOT NULL DEFAULT 5,
  next_payment_at TEXT,

  titan_kills INTEGER NOT NULL DEFAULT 0,

  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT,
  name_changed_at TEXT,

  last_daily TEXT,
  last_work TEXT
);

CREATE TABLE IF NOT EXISTS registration_tokens (
  token_hash TEXT PRIMARY KEY,
  phone TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  used INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS password_otps (
  phone TEXT PRIMARY KEY,
  otp_hash TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS registration_otps (
  phone TEXT PRIMARY KEY,
  otp_hash TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  verified INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  phone TEXT NOT NULL,
  kind TEXT NOT NULL,
  amount INTEGER NOT NULL,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS regiment_missions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  regiment TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  reward INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'available',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS player_missions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  phone TEXT NOT NULL,
  mission_id INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  completed_at TEXT,
  FOREIGN KEY (mission_id) REFERENCES regiment_missions(id)
);

CREATE TABLE IF NOT EXISTS player_settings (
  phone TEXT PRIMARY KEY,
  notifications_enabled INTEGER NOT NULL DEFAULT 1,
  profile_visibility TEXT NOT NULL DEFAULT 'public',
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS inventory_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  phone TEXT NOT NULL,
  item_key TEXT NOT NULL,
  item_name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'General',
  quantity INTEGER NOT NULL DEFAULT 1,
  image_path TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(phone, item_key)
);

`);

// Safely add new columns to databases created with older versions.
const migrations = {
  avatar_path: 'TEXT',
  cover_path: 'TEXT',
  bio: 'TEXT',
  regiment: 'TEXT',
  regiment_rank: "TEXT NOT NULL DEFAULT 'Recruit'",
  debt: 'INTEGER NOT NULL DEFAULT 0',
  rent_due: 'INTEGER NOT NULL DEFAULT 0',
  protection_due: 'INTEGER NOT NULL DEFAULT 0',
  rent_exempt_until_level: 'INTEGER NOT NULL DEFAULT 5',
  next_payment_at: 'TEXT',
  titan_kills: 'INTEGER NOT NULL DEFAULT 0',
  updated_at: 'TEXT',
  name_changed_at: 'TEXT'
};

const existingColumns = new Set(
  db.prepare('PRAGMA table_info(players)').all().map(column => column.name)
);

for (const [column, definition] of Object.entries(migrations)) {
  if (!existingColumns.has(column)) {
    db.exec(`ALTER TABLE players ADD COLUMN ${column} ${definition}`);
  }
}

export function getPlayer(phone) {
  return db.prepare(
    'SELECT * FROM players WHERE phone = ?'
  ).get(phone);
}

export function logTransaction(phone, kind, amount, note = '') {
  db.prepare(`
    INSERT INTO transactions (phone, kind, amount, note)
    VALUES (?, ?, ?, ?)
  `).run(phone, kind, amount, note);
}

db.exec(`
CREATE INDEX IF NOT EXISTS idx_players_wall ON players(wall);
CREATE INDEX IF NOT EXISTS idx_players_regiment ON players(regiment);
CREATE INDEX IF NOT EXISTS idx_transactions_phone ON transactions(phone);
CREATE INDEX IF NOT EXISTS idx_player_missions_phone ON player_missions(phone);
CREATE INDEX IF NOT EXISTS idx_inventory_phone ON inventory_items(phone);
`);
