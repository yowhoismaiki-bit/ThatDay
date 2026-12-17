
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

import { config } from './config.js';
import { db, getPlayer } from './database.js';
import { randomSpawn } from './world.js';

export const hashToken = value =>
  crypto.createHash('sha256').update(value).digest('hex');

// CREATE REGISTRATION INVITATION
export function makeRegistrationLink(phone) {
  const token = crypto.randomBytes(32).toString('hex');

  db.prepare(`
    INSERT INTO registration_tokens (token_hash, phone, expires_at)
    VALUES (?, ?, ?)
  `).run(
    hashToken(token),
    phone,
    Date.now() + 15 * 60 * 1000
  );

  return `${config.publicUrl}/register?token=${token}`;
}

// CHECK WHETHER A NUMBER BELONGS TO THE FOUNDER
export function isOwner(phone) {
  const normalizedPhone = String(phone || '').replace(/\D/g, '');
  const ownerNumber = String(config.ownerNumber || '').replace(/\D/g, '');

  return Boolean(ownerNumber && normalizedPhone === ownerNumber);
}

// CREATE PLAYER ACCOUNT
export async function createPlayer({
  phone,
  token,
  displayName,
  password
}) {
  phone = String(phone || '').replace(/\D/g, '');

  if (!/^\d{8,15}$/.test(phone)) {
    throw new Error('Enter a valid phone number with country code.');
  }

  if (getPlayer(phone)) {
    throw new Error('This WhatsApp number is already registered.');
  }

  // Invitation tokens are optional.
  let invitation = null;

  if (token) {
    invitation = db.prepare(`
      SELECT * FROM registration_tokens
      WHERE token_hash = ?
    `).get(hashToken(token));

    if (
      !invitation ||
      invitation.used ||
      invitation.expires_at < Date.now() ||
      invitation.phone !== phone
    ) {
      throw new Error('Registration link is invalid or expired.');
    }
  }

  const safeName = String(displayName || '').trim().slice(0, 24);

  if (safeName.length < 2) {
    throw new Error('Name must be between 2 and 24 characters.');
  }

  if (String(password || '').length < 8) {
    throw new Error('Password must contain at least 8 characters.');
  }

  const passwordHash = await bcrypt.hash(password, 12);

  // Founder gets a special Wall Sina starting location.
  const spawn = randomSpawn(phone);

  const createAccount = db.transaction(() => {
    if (getPlayer(phone)) {
      throw new Error('This WhatsApp number is already registered.');
    }

    if (invitation) {
      const result = db.prepare(`
        UPDATE registration_tokens
        SET used = 1
        WHERE token_hash = ?
        AND used = 0
        AND expires_at >= ?
      `).run(hashToken(token), Date.now());

      if (result.changes !== 1) {
        throw new Error('Registration invitation is invalid or expired.');
      }
    }

    const result = db.prepare(`
      INSERT INTO players (
        phone,
        password_hash,
        display_name,
        wall,
        district,
        danger
      )
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      phone,
      passwordHash,
      safeName,
      spawn.wall,
      spawn.district,
      spawn.danger
    );

    const personnelId =
      `PD-${String(result.lastInsertRowid).padStart(6, '0')}`;

    db.prepare(`
      UPDATE players
      SET personnel_id = ?
      WHERE id = ?
    `).run(personnelId, result.lastInsertRowid);
  });

  createAccount();

  return getPlayer(phone);
}

// CHECK LOGIN PASSWORD
export async function checkPassword(phone, password) {
  phone = String(phone || '').replace(/\D/g, '');

  const player = getPlayer(phone);

  if (!player) return null;

  const valid = await bcrypt.compare(
    String(password || ''),
    player.password_hash
  );

  return valid ? player : null;
}

// CREATE LOGIN SESSION
export function makeSession(player) {
  return jwt.sign(
    {
      phone: player.phone,
      id: player.id
    },
    config.jwtSecret,
    { expiresIn: '7d' }
  );
}

// READ LOGIN SESSION
export function readSession(token) {
  try {
    return jwt.verify(token, config.jwtSecret);
  } catch {
    return null;
  }
}
