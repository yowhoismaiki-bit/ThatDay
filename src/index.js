
import express from 'express';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import multer from 'multer';
import { fileURLToPath } from 'node:url';

import { config } from './config.js';
import { db, getPlayer, logTransaction } from './database.js';

import {
  createPlayer,
  checkPassword,
  makeSession,
  readSession,
  isOwner
} from './auth.js';

import {
  createOtp,
  resetPassword
} from './otp.js';

import { sendWhatsAppText, startBot } from './bot.js';

import {
  migrationCosts,
  wallOrder,
  wallProfiles
} from './world.js';

const app = express();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const publicDirectory = path.resolve(__dirname, '../public');
const uploadDirectory = path.resolve(path.dirname(config.databaseFile), 'uploads');
fs.mkdirSync(uploadDirectory, { recursive: true });

const allowedImageTypes = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp'
};
const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, callback) => callback(null, uploadDirectory),
    filename: (_req, file, callback) => callback(null, `${crypto.randomUUID()}${allowedImageTypes[file.mimetype] || '.img'}`)
  }),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => {
    if (!allowedImageTypes[file.mimetype]) return callback(new Error('Use a JPG, PNG or WEBP image.'));
    callback(null, true);
  }
});

app.set('trust proxy', 1);

app.use(express.json({ limit: '20kb' }));
app.use(cookieParser());

// ========================================
// CORS — NETLIFY FRONTEND
// ========================================

const allowedOrigins = [
  process.env.FRONTEND_URL,
  process.env.NETLIFY_URL,
  'http://localhost:3000',
  'http://127.0.0.1:3000'
]
  .filter(Boolean)
  .map(value => value.replace(/\/$/, ''));

app.use((req, res, next) => {
  const origin = req.headers.origin;

  if (origin && allowedOrigins.includes(origin.replace(/\/$/, ''))) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization'
    );
    res.setHeader(
      'Access-Control-Allow-Methods',
      'GET, POST, PUT, PATCH, DELETE, OPTIONS'
    );
    res.setHeader('Vary', 'Origin');
  }

  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }

  next();
});

// ========================================
// STATIC FRONTEND — RENDER FALLBACK
// ========================================

app.use('/uploads', express.static(uploadDirectory, {
  maxAge: '7d',
  immutable: true
}));

app.use(express.static(publicDirectory, {
  maxAge: '1h',
  setHeaders(res, filePath) {
    if (/\.html$/i.test(filePath)) {
      res.setHeader('Cache-Control', 'no-cache');
    }
  }
}));

// ========================================
// RATE LIMITING
// ========================================

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 12,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    error: 'Too many attempts. Please wait and try again.'
  }
});

const otpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 3,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    error: 'Too many OTP requests. Please wait.'
  }
});

// ========================================
// GENERAL HELPERS
// ========================================

const normalisePhone = value =>
  String(value || '').replace(/\D/g, '');

const validPhone = phone =>
  /^\d{8,15}$/.test(phone);

function cookieOptions() {
  const production = process.env.NODE_ENV === 'production';

  return {
    httpOnly: true,
    secure: production,
    sameSite: production ? 'none' : 'lax',
    path: '/',
    maxAge: 7 * 24 * 60 * 60 * 1000
  };
}

function currentPlayer(req) {
  const session = readSession(req.cookies.ft_session || '');

  if (!session || !session.phone) return null;

  return getPlayer(session.phone);
}

function requireLogin(req, res, next) {
  const player = currentPlayer(req);

  if (!player) {
    return res.status(401).json({
      error: 'Please log in again.'
    });
  }

  req.player = player;
  next();
}

function publicPlayer(player) {
  if (!player) return null;

  const founder = isOwner(player.phone);

  return {
    id: player.personnel_id,
    personnelId: player.personnel_id,
    personnel_id: player.personnel_id,
    name: player.display_name,
    displayName: player.display_name,
    display_name: player.display_name,
    createdAt: player.created_at,
    created_at: player.created_at,

    wall: player.wall,
    district: player.district,
    danger: player.danger,

    gold: player.gold,
    bank: player.bank,

    level: player.level,
    xp: player.xp,
    survival: player.survival,
    reputation: player.reputation,

    avatar: player.avatar_path || null,
    avatarPath: player.avatar_path || null,
    cover: player.cover_path || null,
    coverPath: player.cover_path || null,
    bio: player.bio || '',

    regiment: player.regiment || null,
    regimentRank: player.regiment_rank || 'Recruit',

    titanKills: player.titan_kills || 0,

    debt: founder ? 0 : (player.debt || 0),

    isOwner: founder
  };
}

function sendPage(res, filename) {
  return res.sendFile(path.join(publicDirectory, filename));
}

// ========================================
// HEALTH CHECK
// ========================================

app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    name: config.botName,
    demo: config.demoMode
  });
});

// ========================================
// REGISTRATION INVITATION
// ========================================

app.get('/api/registration/:token', (req, res) => {
  try {
    const tokenHash = crypto
      .createHash('sha256')
      .update(req.params.token)
      .digest('hex');

    const row = db.prepare(`
      SELECT phone, expires_at, used
      FROM registration_tokens
      WHERE token_hash = ?
    `).get(tokenHash);

    if (!row || row.used || row.expires_at < Date.now()) {
      return res.status(400).json({
        error: 'This registration invitation has expired.'
      });
    }

    return res.json({
      phone: row.phone
    });

  } catch (error) {
    console.error('Invitation check failed:', error);

    return res.status(500).json({
      error: 'Could not check registration invitation.'
    });
  }
});

// ========================================
// CREATE ACCOUNT — NO SIGNUP OTP
// ========================================

app.post('/api/register', authLimiter, async (req, res) => {
  try {
    const phone = normalisePhone(req.body.phone);

    if (!validPhone(phone)) {
      return res.status(400).json({
        error: 'Enter a valid phone number with country code.'
      });
    }

    const player = await createPlayer({
      phone,
      token: req.body.token,
      displayName: req.body.displayName,
      password: req.body.password
    });

    res.cookie(
      'ft_session',
      makeSession(player),
      cookieOptions()
    );

    return res.json({
      ok: true,
      player: publicPlayer(player)
    });

  } catch (error) {
    console.error('Registration error:', error.message);

    return res.status(400).json({
      error: error.message || 'Could not register.'
    });
  }
});

// ========================================
// LOGIN
// ========================================

app.post('/api/login', authLimiter, async (req, res) => {
  try {
    const phone = normalisePhone(req.body.phone);

    if (!validPhone(phone)) {
      return res.status(400).json({
        error: 'Enter your WhatsApp number with country code.'
      });
    }

    const player = await checkPassword(
      phone,
      req.body.password || ''
    );

    if (!player) {
      return res.status(401).json({
        error: 'Incorrect number or password.'
      });
    }

    res.cookie(
      'ft_session',
      makeSession(player),
      cookieOptions()
    );

    return res.json({
      ok: true,
      player: publicPlayer(player)
    });

  } catch (error) {
    console.error('Login error:', error);

    return res.status(500).json({
      error: 'Login failed. Please try again.'
    });
  }
});

// ========================================
// LOGOUT
// ========================================

app.post('/api/logout', (_req, res) => {
  const options = cookieOptions();
  delete options.maxAge;

  res.clearCookie('ft_session', options);

  res.json({
    ok: true
  });
});

// ========================================
// CURRENT PLAYER
// ========================================

app.get('/api/me', requireLogin, (req, res) => {
  res.json({
    player: publicPlayer(req.player),
    demo: config.demoMode
  });
});

// ========================================
// PASSWORD RECOVERY
// ========================================

app.post('/api/forgot-password', otpLimiter, async (req, res) => {
  const phone = normalisePhone(req.body.phone);

  if (!validPhone(phone)) {
    return res.status(400).json({
      error: 'Enter your WhatsApp number with country code.'
    });
  }

  try {
    const otp = await createOtp(phone);

    if (otp) {
      await sendWhatsAppText(
        phone,
        `🔐 FOUNDING TITAN — PASSWORD RECOVERY\n\n` +
        `Your one-time code is: ${otp}\n\n` +
        `It expires in 5 minutes. Never share this code.`
      );
    }

    return res.json({
      ok: true,
      message: 'If that number has an account, a recovery code has been sent.'
    });

  } catch (error) {
    console.error('Password recovery error:', error.message);

    return res.status(503).json({
      error: 'Recovery service is temporarily unavailable. Try again later.'
    });
  }
});

// ========================================
// RESET PASSWORD
// ========================================

app.post('/api/reset-password', authLimiter, async (req, res) => {
  const phone = normalisePhone(req.body.phone);

  try {
    if (!validPhone(phone)) {
      return res.status(400).json({
        error: 'Enter a valid WhatsApp number.'
      });
    }

    await resetPassword(
      phone,
      req.body.otp,
      req.body.newPassword
    );

    return res.json({
      ok: true,
      message: 'Password updated. You can now log in.'
    });

  } catch (error) {
    return res.status(400).json({
      error: error.message || 'Password reset failed.'
    });
  }
});

// ========================================
// WORLD INFORMATION
// ========================================

app.get('/api/world', requireLogin, (req, res) => {
  const player = getPlayer(req.player.phone);

  const index = wallOrder.indexOf(player.wall);

  const nextWall =
    index >= 0 && index < wallOrder.length - 1
      ? wallOrder[index + 1]
      : null;

  const founder = isOwner(player.phone);

  const cost = nextWall
    ? (founder ? 0 : migrationCosts[nextWall])
    : null;

  res.json({
    player: publicPlayer(player),

    walls: wallProfiles,

    nextWall,

    migrationCost: cost,

    migrationAvailable: Boolean(
      nextWall &&
      (founder || player.gold >= cost)
    ),

    demo: config.demoMode
  });
});

// ========================================
// MIGRATION — MONEY ONLY
// ========================================

app.post('/api/migrate', requireLogin, (req, res) => {
  try {
    const phone = req.player.phone;

    const migrate = db.transaction(() => {
      const player = getPlayer(phone);

      if (!player) {
        throw new Error('Personnel file not found.');
      }

      const index = wallOrder.indexOf(player.wall);

      if (index < 0) {
        throw new Error('Your current territory is invalid.');
      }

      if (index >= wallOrder.length - 1) {
        throw new Error('You already live in Wall Sina.');
      }

      const nextWall = wallOrder[index + 1];
      const founder = isOwner(phone);

      const cost = founder
        ? 0
        : migrationCosts[nextWall];

      if (!Number.isFinite(cost) || cost < 0) {
        throw new Error('Migration fee is not configured.');
      }

      if (player.gold < cost) {
        throw new Error(
          `Migration requires ${cost.toLocaleString()} Gold.`
        );
      }

      const district = nextWall === 'Wall Rose'
        ? 'Trost District'
        : 'Stohess District';

      const danger =
        wallProfiles[nextWall]?.titanRisk || 'Moderate';

      db.prepare(`
        UPDATE players
        SET
          gold = gold - ?,
          wall = ?,
          district = ?,
          danger = ?,
          updated_at = CURRENT_TIMESTAMP
        WHERE phone = ?
      `).run(
        cost,
        nextWall,
        district,
        danger,
        phone
      );

      if (cost > 0) {
        logTransaction(
          phone,
          'migration',
          -cost,
          `Migrated to ${nextWall}`
        );
      }

      return {
        nextWall,
        district,
        cost,
        founder
      };
    });

    const result = migrate();

    return res.json({
      ok: true,
      message: 'Migration approved.',
      destination: result.nextWall,
      district: result.district,
      cost: result.cost,
      founderPrivilege: result.founder,
      player: publicPlayer(getPlayer(phone))
    });

  } catch (error) {
    return res.status(400).json({
      error: error.message || 'Migration failed.'
    });
  }
});

// ========================================
// PERSONNEL PROFILE, FILES AND ACCOUNT DATA
// ========================================

app.put('/api/profile', requireLogin, (req, res) => {
  const displayName = String(req.body.displayName || '').trim();
  if (displayName.length < 2 || displayName.length > 24) {
    return res.status(400).json({ error: 'Display name must contain 2–24 characters.' });
  }
  if (!/^[\p{L}\p{N} _.'-]+$/u.test(displayName)) {
    return res.status(400).json({ error: 'Display name contains unsupported characters.' });
  }

  const player = getPlayer(req.player.phone);
  const nameChangedAt = player.name_changed_at ? new Date(`${player.name_changed_at.replace(' ', 'T')}Z`).getTime() : 0;
  const cooldown = 7 * 24 * 60 * 60 * 1000;
  if (player.display_name !== displayName && nameChangedAt && Date.now() - nameChangedAt < cooldown) {
    const remainingDays = Math.ceil((cooldown - (Date.now() - nameChangedAt)) / (24 * 60 * 60 * 1000));
    return res.status(429).json({ error: `Name changes are limited to once every 7 days. Try again in ${remainingDays} day(s).` });
  }

  db.prepare(`UPDATE players SET display_name = ?, name_changed_at = CASE WHEN display_name != ? THEN CURRENT_TIMESTAMP ELSE name_changed_at END, updated_at = CURRENT_TIMESTAMP WHERE phone = ?`)
    .run(displayName, displayName, req.player.phone);

  res.json({ ok: true, message: 'Personnel profile updated.', player: publicPlayer(getPlayer(req.player.phone)) });
});

function removePreviousUpload(previousPath) {
  if (!previousPath || !previousPath.startsWith('/uploads/')) return;
  const filename = path.basename(previousPath);
  const fullPath = path.join(uploadDirectory, filename);
  if (fullPath.startsWith(uploadDirectory + path.sep)) fs.promises.unlink(fullPath).catch(() => {});
}

function handleProfileImage(column) {
  return [upload.single('image'), async (req, res, next) => {
    try {
      if (!req.file) return res.status(400).json({ error: 'Choose an image first.' });
      const signature = Buffer.alloc(12);
      const handle = await fs.promises.open(req.file.path, 'r');
      await handle.read(signature, 0, 12, 0);
      await handle.close();
      const bytes = [...signature];
      const validSignature = req.file.mimetype === 'image/jpeg'
        ? bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
        : req.file.mimetype === 'image/png'
          ? bytes.slice(0, 8).join(',') === '137,80,78,71,13,10,26,10'
          : req.file.mimetype === 'image/webp'
            ? signature.toString('ascii', 0, 4) === 'RIFF' && signature.toString('ascii', 8, 12) === 'WEBP'
            : false;

      if (!validSignature) {
        await fs.promises.unlink(req.file.path).catch(() => {});
        return res.status(400).json({ error: 'The uploaded file is not a valid JPG, PNG or WEBP image.' });
      }

      const player = getPlayer(req.player.phone);
      const relativePath = `/uploads/${req.file.filename}`;
      const previousPath = player[column];
      db.prepare(`UPDATE players SET ${column} = ?, updated_at = CURRENT_TIMESTAMP WHERE phone = ?`)
        .run(relativePath, req.player.phone);
      removePreviousUpload(previousPath);
      return res.json({ ok: true, image: relativePath, player: publicPlayer(getPlayer(req.player.phone)) });
    } catch (error) {
      if (req.file?.path) await fs.promises.unlink(req.file.path).catch(() => {});
      next(error);
    }
  }];
}

app.post('/api/profile/avatar', requireLogin, ...handleProfileImage('avatar_path'));
app.post('/api/profile/cover', requireLogin, ...handleProfileImage('cover_path'));

app.get('/api/transactions', requireLogin, (req, res) => {
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
  const rows = db.prepare(`SELECT id, kind, amount, note, created_at AS createdAt FROM transactions WHERE phone = ? ORDER BY id DESC LIMIT ?`).all(req.player.phone, limit);
  res.json({ transactions: rows });
});

app.get('/api/inventory', requireLogin, (req, res) => {
  const items = db.prepare(`SELECT id, item_key AS itemKey, item_name AS name, category, quantity, image_path AS image FROM inventory_items WHERE phone = ? ORDER BY id DESC`).all(req.player.phone);
  res.json({ items });
});

app.get('/api/leaderboards', requireLogin, (req, res) => {
  const ownerPhone = config.ownerNumber;
  const wealth = db.prepare(`SELECT p.personnel_id AS personnelId, p.display_name AS displayName, (p.gold + p.bank) AS score FROM players p LEFT JOIN player_settings ps ON ps.phone = p.phone WHERE p.phone != ? AND COALESCE(ps.profile_visibility, 'public') = 'public' ORDER BY score DESC, p.id ASC LIMIT 10`).all(ownerPhone);
  const titanKills = db.prepare(`SELECT p.personnel_id AS personnelId, p.display_name AS displayName, p.titan_kills AS score FROM players p LEFT JOIN player_settings ps ON ps.phone = p.phone WHERE p.phone != ? AND COALESCE(ps.profile_visibility, 'public') = 'public' ORDER BY p.titan_kills DESC, p.id ASC LIMIT 10`).all(ownerPhone);
  const survival = db.prepare(`SELECT p.personnel_id AS personnelId, p.display_name AS displayName, p.survival AS score FROM players p LEFT JOIN player_settings ps ON ps.phone = p.phone WHERE p.phone != ? AND COALESCE(ps.profile_visibility, 'public') = 'public' ORDER BY p.survival DESC, p.id ASC LIMIT 10`).all(ownerPhone);
  const regiments = db.prepare(`SELECT regiment AS name, COUNT(*) AS members FROM players WHERE regiment IS NOT NULL AND regiment != '' GROUP BY regiment ORDER BY members DESC`).all();
  res.json({ wealth, titanKills, survival, regiments });
});

app.get('/api/settings', requireLogin, (req, res) => {
  db.prepare(`INSERT OR IGNORE INTO player_settings (phone) VALUES (?)`).run(req.player.phone);
  const settings = db.prepare(`SELECT notifications_enabled AS notificationsEnabled, profile_visibility AS profileVisibility FROM player_settings WHERE phone = ?`).get(req.player.phone);
  res.json({ settings });
});

app.put('/api/settings', requireLogin, (req, res) => {
  const notificationsEnabled = req.body.notificationsEnabled === false ? 0 : 1;
  const profileVisibility = ['public', 'private'].includes(req.body.profileVisibility) ? req.body.profileVisibility : 'public';
  db.prepare(`INSERT INTO player_settings (phone, notifications_enabled, profile_visibility, updated_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP) ON CONFLICT(phone) DO UPDATE SET notifications_enabled = excluded.notifications_enabled, profile_visibility = excluded.profile_visibility, updated_at = CURRENT_TIMESTAMP`)
    .run(req.player.phone, notificationsEnabled, profileVisibility);
  res.json({ ok: true, settings: { notificationsEnabled: Boolean(notificationsEnabled), profileVisibility } });
});

app.post('/api/change-password', requireLogin, authLimiter, async (req, res, next) => {
  try {
    const currentPassword = String(req.body.currentPassword || '');
    const newPassword = String(req.body.newPassword || '');
    if (newPassword.length < 8 || newPassword.length > 128) return res.status(400).json({ error: 'New password must contain 8–128 characters.' });
    const player = getPlayer(req.player.phone);
    const valid = await bcrypt.compare(currentPassword, player.password_hash);
    if (!valid) return res.status(400).json({ error: 'Current password is incorrect.' });
    const hash = await bcrypt.hash(newPassword, 12);
    db.prepare(`UPDATE players SET password_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE phone = ?`).run(hash, req.player.phone);
    return res.json({ ok: true, message: 'Password changed successfully.' });
  } catch (error) {
    return next(error);
  }
});

app.use((error, req, res, next) => {
  if (error instanceof multer.MulterError || /image|file/i.test(error.message || '')) {
    return res.status(400).json({ error: error.message || 'Upload failed.' });
  }
  console.error('Unhandled server error:', error);
  return res.status(500).json({ error: 'Internal server error.' });
});

// ========================================
// WEBSITE PAGES
// ========================================

app.get('/register', (_req, res) => {
  sendPage(res, 'register.html');
});

app.get('/login', (_req, res) => {
  sendPage(res, 'index.html');
});

app.get('/dashboard', (_req, res) => {
  sendPage(res, 'dashboard.html');
});

// Unknown API routes should return JSON.
app.use('/api', (_req, res) => {
  res.status(404).json({
    error: 'API endpoint not found.'
  });
});

// Frontend fallback.
app.get('*', (_req, res) => {
  sendPage(res, 'index.html');
});

// ========================================
// START SERVER
// ========================================

app.listen(config.port, '0.0.0.0', () => {
  console.log(
    `FOUNDING TITAN API listening on port ${config.port}`
  );
});

startBot().catch(error => {
  console.error('WhatsApp bot failed to start:', error);
});
