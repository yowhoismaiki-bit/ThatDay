
import express from 'express';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import crypto from 'node:crypto';
import path from 'node:path';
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
    name: player.display_name,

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
    cover: player.cover_path || null,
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
