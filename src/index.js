
import express from 'express';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';

import { config } from './config.js';
import { db, getPlayer } from './database.js';

import {
  createPlayer,
  checkPassword,
  makeSession,
  readSession,
  isOwner
} from './auth.js';

import {
  createOtp,
  resetPassword,
  createRegistrationOtp,
  verifyRegistrationOtp
} from './otp.js';

import { sendWhatsAppText, startBot } from './bot.js';
import {
  migrationCosts,
  migrationReputation,
  wallOrder,
  wallProfiles
} from './world.js';

const app = express();

app.set('trust proxy', 1);

app.use(express.json({ limit: '20kb' }));
app.use(cookieParser());

// NETLIFY FRONTEND CONNECTION
const allowedOrigins = [
  process.env.FRONTEND_URL,
  process.env.NETLIFY_URL,
  'http://localhost:3000',
  'http://127.0.0.1:3000'
]
  .filter(Boolean)
  .map(url => url.replace(/\/$/, ''));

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

// Render can still serve the frontend during development.
app.use(express.static('public', {
  maxAge: '30d',
  immutable: true,
  setHeaders(res, filePath) {
    if (/\.html$/i.test(filePath)) {
      res.setHeader('Cache-Control', 'no-cache');
    } else if (/\.(css|js)$/i.test(filePath)) {
      res.setHeader('Cache-Control', 'public, max-age=3600');
    }
  }
}));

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
  return session ? getPlayer(session.phone) : null;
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

    debt: isOwner(player.phone) ? 0 : (player.debt || 0),

    isOwner: isOwner(player.phone)
  };
}

// HEALTH CHECK
app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    name: config.botName,
    demo: config.demoMode
  });
});

// CHECK REGISTRATION INVITATION
app.get('/api/registration/:token', (req, res) => {
  const crypto = requireCrypto();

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

  res.json({ phone: row.phone });
});

function requireCrypto() {
  return cryptoModule;
}

import cryptoModule from 'node:crypto';

// SEND REGISTRATION VERIFICATION CODE
app.post('/api/send-registration-otp', otpLimiter, async (req, res) => {
  try {
    const phone = normalisePhone(req.body.phone);

    if (!validPhone(phone)) {
      return res.status(400).json({
        error: 'Enter a valid WhatsApp number with country code.'
      });
    }

    const otp = await createRegistrationOtp(phone);

    await sendWhatsAppText(
      phone,
      `🛡️ FOUNDING TITAN — PARADIS REGISTRATION\n\nYour verification code is: ${otp}\n\nThis code expires in 5 minutes. Do not share it with anyone.`
    );

    res.json({
      ok: true,
      message: 'Verification code sent to your WhatsApp.'
    });

  } catch (error) {
    console.error('Registration OTP error:', error.message);

    res.status(400).json({
      error: error.message || 'Could not send verification code.'
    });
  }
});

// VERIFY REGISTRATION CODE
app.post('/api/verify-registration-otp', authLimiter, async (req, res) => {
  try {
    const phone = normalisePhone(req.body.phone);

    if (!validPhone(phone)) {
      return res.status(400).json({
        error: 'Enter a valid WhatsApp number.'
      });
    }

    await verifyRegistrationOtp(phone, req.body.otp);

    res.json({
      ok: true,
      message: 'WhatsApp number verified.'
    });

  } catch (error) {
    res.status(400).json({
      error: error.message || 'Verification failed.'
    });
  }
});

// CREATE ACCOUNT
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

    res.cookie('ft_session', makeSession(player), cookieOptions());

    res.json({
      ok: true,
      player: publicPlayer(player)
    });

  } catch (error) {
    res.status(400).json({
      error: error.message || 'Could not register.'
    });
  }
});

// LOGIN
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

    res.cookie('ft_session', makeSession(player), cookieOptions());

    res.json({
      ok: true,
      player: publicPlayer(player)
    });

  } catch (error) {
    res.status(500).json({
      error: 'Login failed. Please try again.'
    });
  }
});

// LOGOUT
app.post('/api/logout', (_req, res) => {
  res.clearCookie('ft_session', {
    ...cookieOptions(),
    maxAge: undefined
  });

  res.json({ ok: true });
});

// CURRENT PLAYER
app.get('/api/me', requireLogin, (req, res) => {
  res.json({
    player: publicPlayer(req.player),
    demo: config.demoMode
  });
});

// REQUEST PASSWORD RESET CODE
app.post('/api/forgot-password', otpLimiter, async (req, res) => {
  const phone = normalisePhone(req.body.phone);

  if (!validPhone(phone)) {
    return res.status(400).json({
      error: 'Enter your WhatsApp number with country code.'
    });
  }

  const otp = await createOtp(phone);

  if (otp) {
    try {
      await sendWhatsAppText(
        phone,
        `🔐 FOUNDING TITAN password reset\n\nYour one-time code is: ${otp}\n\nIt expires in 5 minutes. Never share this code with anyone.`
      );

    } catch (error) {
      console.error('OTP delivery failed:', error.message);

      return res.status(503).json({
        error: 'The bot is not connected right now. Try again later.'
      });
    }
  }

  res.json({
    ok: true,
    message: 'If that number has an account, a one-time code has been sent to it on WhatsApp.'
  });
});

// RESET PASSWORD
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

    res.json({
      ok: true,
      message: 'Password updated. You can now log in.'
    });

  } catch (error) {
    res.status(400).json({
      error: error.message || 'Password reset failed.'
    });
  }
});

// WORLD INFORMATION
app.get('/api/world', requireLogin, (req, res) => {
  const player = req.player;
  const index = wallOrder.indexOf(player.wall);
  const nextWall = wallOrder[index + 1] || null;

  const owner = isOwner(player.phone);
  const cost = nextWall ? migrationCosts[nextWall] : null;

  res.json({
    player: publicPlayer(player),
    walls: wallProfiles,
    nextWall,
    migrationCost: nextWall ? (owner ? 0 : cost) : null,
    reputationRequired: nextWall
      ? migrationReputation[nextWall]
      : null,
    migrationAvailable: Boolean(
      nextWall && (owner || player.gold >= cost)
    ),
    demo: config.demoMode
  });
});

// MIGRATE TO THE NEXT WALL — MONEY ONLY
app.post('/api/migrate', requireLogin, (req, res) => {
  const player = getPlayer(req.player.phone);
  const index = wallOrder.indexOf(player.wall);
  const nextWall = wallOrder[index + 1];

  if (!nextWall) {
    return res.status(400).json({
      error: 'You already live in Wall Sina.'
    });
  }

  const owner = isOwner(player.phone);
  const cost = owner ? 0 : migrationCosts[nextWall];

  if (player.gold < cost) {
    return res.status(400).json({
      error: `Migration requires ${cost.toLocaleString()} Gold.`
    });
  }

  const district = nextWall === 'Wall Rose'
    ? 'Trost District'
    : 'Stohess District';

  const migrate = db.transaction(() => {
    db.prepare(`
      UPDATE players
      SET
        gold = gold - ?,
        wall = ?,
        district = ?,
        danger = ?
      WHERE phone = ?
    `).run(
      cost,
      nextWall,
      district,
      wallProfiles[nextWall]?.titanRisk || 'Moderate',
      player.phone
    );

    if (cost > 0) {
      db.prepare(`
        INSERT INTO transactions (phone, kind, amount, note)
        VALUES (?, ?, ?, ?)
      `).run(
        player.phone,
        'migration',
        -cost,
        `Migrated to ${nextWall}`
      );
    }
  });

  migrate();

  res.json({
    ok: true,
    player: publicPlayer(getPlayer(player.phone))
  });
});

// WEBSITE PAGES — FALLBACK FOR RENDER
app.get('/register', (_req, res) => {
  res.sendFile(new URL('../public/register.html', import.meta.url).pathname);
});

app.get('/login', (_req, res) => {
  res.sendFile(new URL('../public/index.html', import.meta.url).pathname);
});

app.get('/dashboard', (_req, res) => {
  res.sendFile(new URL('../public/dashboard.html', import.meta.url).pathname);
});

app.get('*', (_req, res) => {
  res.sendFile(new URL('../public/index.html', import.meta.url).pathname);
});

// START SERVER
app.listen(config.port, '0.0.0.0', () => {
  console.log(`FOUNDING TITAN API listening on ${config.port}`);
});

startBot().catch(error => {
  console.error('WhatsApp bot failed to start:', error);
});
