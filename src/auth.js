
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

import { config } from './config.js';
import { db, getPlayer } from './database.js';
import { randomSpawn } from './world.js';

// ========================================
// HELPERS
// ========================================

const normalisePhone = value =>
  String(value || '').replace(/\D/g, '');

export const hashToken = value =>
  crypto.createHash('sha256').update(value).digest('hex');

// ========================================
// FOUNDER CHECK
// ========================================

export function isOwner(phone) {
  const normalizedPhone = normalisePhone(phone);
  const ownerNumber = normalisePhone(config.ownerNumber);

  return Boolean(
    ownerNumber &&
    normalizedPhone === ownerNumber
  );
}

// ========================================
// REGISTRATION WEBSITE URL
// ========================================

function frontendUrl() {
  return (
    process.env.FRONTEND_URL ||
    process.env.NETLIFY_URL ||
    config.publicUrl
  ).replace(/\/$/, '');
}

// ========================================
// CREATE REGISTRATION INVITATION
// ========================================

export function makeRegistrationLink(phone) {
  phone = normalisePhone(phone);

  if (!/^\d{8,15}$/.test(phone)) {
    throw new Error('Invalid registration phone number.');
  }

  const token = crypto.randomBytes(32).toString('hex');

  db.prepare(`
    INSERT INTO registration_tokens (
      token_hash,
      phone,
      expires_at
    )
    VALUES (?, ?, ?)
  `).run(
    hashToken(token),
    phone,
    Date.now() + 15 * 60 * 1000
  );

  return `${frontendUrl()}/register?token=${token}`;
}

// ========================================
// CREATE PLAYER ACCOUNT
// ========================================

export async function createPlayer({
  phone,
  token,
  displayName,
  password
}) {
  phone = normalisePhone(phone);

  if (!/^\d{8,15}$/.test(phone)) {
    throw new Error(
      'Enter a valid phone number with country code.'
    );
  }

  if (getPlayer(phone)) {
    throw new Error(
      'This WhatsApp number is already registered.'
    );
  }

  const safeName = String(displayName || '')
    .trim()
    .slice(0, 24);

  if (safeName.length < 2) {
    throw new Error(
      'Name must be between 2 and 24 characters.'
    );
  }

  password = String(password || '');

  if (password.length < 8) {
    throw new Error(
      'Password must contain at least 8 characters.'
    );
  }

  if (password.length > 128) {
    throw new Error('Password is too long.');
  }

  // Invitations are optional.
  let invitationHash = null;

  if (token) {
    invitationHash = hashToken(String(token));

    const invitation = db.prepare(`
      SELECT phone, expires_at, used
      FROM registration_tokens
      WHERE token_hash = ?
    `).get(invitationHash);

    if (
      !invitation ||
      invitation.used ||
      invitation.expires_at < Date.now() ||
      invitation.phone !== phone
    ) {
      throw new Error(
        'Registration link is invalid or expired.'
      );
    }
  }

  const passwordHash = await bcrypt.hash(password, 12);

  // Founder always receives the special Wall Sina spawn.
  const spawn = randomSpawn(phone);

  const createAccount = db.transaction(() => {
    if (getPlayer(phone)) {
      throw new Error(
        'This WhatsApp number is already registered.'
      );
    }

    if (invitationHash) {
      const result = db.prepare(`
        UPDATE registration_tokens
        SET used = 1
        WHERE token_hash = ?
          AND used = 0
          AND expires_at >= ?
          AND phone = ?
      `).run(
        invitationHash,
        Date.now(),
        phone
      );

      if (result.changes !== 1) {
        throw new Error(
          'Registration invitation is invalid or expired.'
        );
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
    `).run(
      personnelId,
      result.lastInsertRowid
    );
  });

  createAccount();

  return getPlayer(phone);
}

// ========================================
// CHECK LOGIN PASSWORD
// ========================================

export async function checkPassword(phone, password) {
  phone = normalisePhone(phone);

  const player = getPlayer(phone);

  if (!player) return null;

  const valid = await bcrypt.compare(
    String(password || ''),
    player.password_hash
  );

  return valid ? getPlayer(phone) : null;
}

// ========================================
// CREATE LOGIN SESSION
// ========================================

export function makeSession(player) {
  return jwt.sign(
    {
      phone: player.phone,
      id: player.id
    },
    config.jwtSecret,
    {
      expiresIn: '7d'
    }
  );
}

// ========================================
// READ LOGIN SESSION
// ========================================

export function readSession(token) {
  try {
    return jwt.verify(
      token,
      config.jwtSecret
    );
  } catch {
    return null;
  }
}
