
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { db, getPlayer } from './database.js';

// PASSWORD RECOVERY OTP
export async function createOtp(phone) {
  if (!getPlayer(phone)) return null;

  const otp = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  const otpHash = await bcrypt.hash(otp, 10);

  db.prepare(`INSERT INTO password_otps (phone, otp_hash, expires_at, attempts)
    VALUES (?, ?, ?, 0)
    ON CONFLICT(phone) DO UPDATE SET
    otp_hash=excluded.otp_hash,
    expires_at=excluded.expires_at,
    attempts=0`)
    .run(phone, otpHash, Date.now() + 5 * 60 * 1000);

  return otp;
}

export async function resetPassword(phone, otp, newPassword) {
  if (String(newPassword).length < 8) {
    throw new Error('Password must contain at least 8 characters.');
  }

  const row = db.prepare('SELECT * FROM password_otps WHERE phone = ?').get(phone);

  if (!row || row.expires_at < Date.now() || row.attempts >= 5) {
    throw new Error('OTP expired. Request another code.');
  }

  const matches = await bcrypt.compare(String(otp), row.otp_hash);

  if (!matches) {
    db.prepare('UPDATE password_otps SET attempts = attempts + 1 WHERE phone = ?').run(phone);
    throw new Error('Incorrect OTP.');
  }

  const hash = await bcrypt.hash(newPassword, 12);

  db.prepare('UPDATE players SET password_hash = ? WHERE phone = ?').run(hash, phone);
  db.prepare('DELETE FROM password_otps WHERE phone = ?').run(phone);
}

// NEW ACCOUNT REGISTRATION OTP
export async function createRegistrationOtp(phone) {
  if (getPlayer(phone)) {
    throw new Error('This WhatsApp number is already registered.');
  }

  const otp = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  const otpHash = await bcrypt.hash(otp, 10);

  db.prepare(`INSERT INTO registration_otps
    (phone, otp_hash, expires_at, attempts, verified)
    VALUES (?, ?, ?, 0, 0)
    ON CONFLICT(phone) DO UPDATE SET
    otp_hash=excluded.otp_hash,
    expires_at=excluded.expires_at,
    attempts=0,
    verified=0`)
    .run(phone, otpHash, Date.now() + 5 * 60 * 1000);

  return otp;
}

export async function verifyRegistrationOtp(phone, otp) {
  const row = db.prepare(
    'SELECT * FROM registration_otps WHERE phone = ?'
  ).get(phone);

  if (!row || row.expires_at < Date.now() || row.attempts >= 5) {
    throw new Error('OTP expired. Request a new code.');
  }

  const matches = await bcrypt.compare(String(otp), row.otp_hash);

  if (!matches) {
    db.prepare(
      'UPDATE registration_otps SET attempts = attempts + 1 WHERE phone = ?'
    ).run(phone);

    throw new Error('Incorrect verification code.');
  }

  db.prepare(
    'UPDATE registration_otps SET verified = 1 WHERE phone = ?'
  ).run(phone);

  return true;
}
