import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { config } from './config.js';
import { db, getPlayer } from './database.js';

export const hashToken = value => crypto.createHash('sha256').update(value).digest('hex');
export function makeRegistrationLink(phone) {
  const token = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT INTO registration_tokens (token_hash, phone, expires_at) VALUES (?, ?, ?)')
    .run(hashToken(token), phone, Date.now() + 15 * 60 * 1000);
  return `${config.publicUrl}/register?token=${token}`;
}
export async function createPlayer({ phone, token, displayName, password }) {
  const row = db.prepare('SELECT * FROM registration_tokens WHERE token_hash = ?').get(hashToken(token || ''));
  if (!row || row.used || row.expires_at < Date.now() || row.phone !== phone) throw new Error('Registration link is invalid or expired. Ask the bot for a new one.');
  if (getPlayer(phone)) throw new Error('This WhatsApp number is already registered.');
  const safeName = String(displayName || '').trim().slice(0, 24);
  if (safeName.length < 2) throw new Error('Name must be between 2 and 24 characters.');
  if (String(password).length < 8) throw new Error('Password must contain at least 8 characters.');
  const passwordHash = await bcrypt.hash(password, 12);
  const { randomSpawn } = await import('./world.js');
  const spawn = randomSpawn();
  const insert = db.prepare(`INSERT INTO players (phone, password_hash, display_name, wall, district, danger)
    VALUES (?, ?, ?, ?, ?, ?)`);
  const result = insert.run(phone, passwordHash, safeName, spawn.wall, spawn.district, spawn.danger);
  const personnelId = `PD-${String(result.lastInsertRowid).padStart(6, '0')}`;
  db.prepare('UPDATE players SET personnel_id = ? WHERE id = ?').run(personnelId, result.lastInsertRowid);
  db.prepare('UPDATE registration_tokens SET used = 1 WHERE token_hash = ?').run(hashToken(token));
  return getPlayer(phone);
}
export async function checkPassword(phone, password) {
  const player = getPlayer(phone);
  if (!player) return null;
  return await bcrypt.compare(password, player.password_hash) ? player : null;
}
export function makeSession(player) {
  return jwt.sign({ phone: player.phone, id: player.id }, config.jwtSecret, { expiresIn: '7d' });
}
export function readSession(token) {
  try { return jwt.verify(token, config.jwtSecret); } catch { return null; }
}
