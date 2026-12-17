import express from 'express';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';

import { config } from './config.js';
import { db, getPlayer } from './database.js';

import {
  createPlayer,
  checkPassword,
  makeSession,
  readSession
} from './auth.js';

import {
  createOtp,
  resetPassword,
  createRegistrationOtp,
  verifyRegistrationOtp
} from './otp.js';

import { sendWhatsAppText, startBot } from './bot.js';
import { migrationCosts, migrationReputation, wallOrder } from './world.js';

const app = express();

app.set('trust proxy', 1);
app.use(express.json({ limit: '20kb' }));
app.use(cookieParser());
app.use(express.static('public'));

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 12,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many attempts. Please wait and try again.' }
});

const otpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 3,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many OTP requests. Please wait.' }
});

const normalisePhone = value => String(value || '').replace(/\D/g, '');
const validPhone = phone => /^\d{8,15}$/.test(phone);

function currentPlayer(req) {
  const session = readSession(req.cookies.ft_session || '');
  return session ? getPlayer(session.phone) : null;
}

function requireLogin(req, res, next) {
  const player = currentPlayer(req);

  if (!player) {
    return res.status(401).json({ error: 'Please log in again.' });
  }

  req.player = player;
  next();
}

function publicPlayer(p) {
  return {
    id: p.personnel_id,
    name: p.display_name,
    wall: p.wall,
    district: p.district,
    gold: p.gold,
    bank: p.bank,
    level: p.level,
    xp: p.xp,
    survival: p.survival,
    reputation: p.reputation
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

// CHECK EXISTING REGISTRATION INVITATION
app.get('/api/registration/:token', async (req, res) => {
  const crypto = await import('node:crypto');

  const tokenHash = crypto
    .createHash('sha256')
    .update(req.params.token)
    .digest('hex');

  const row = db.prepare(
    'SELECT phone, expires_at, used FROM registration_tokens WHERE token_hash = ?'
  ).get(tokenHash);

  if (!row || row.used || row.expires_at < Date.now()) {
    return res.status(400).json({
      error: 'This registration invitation has expired. Send .register to the bot again.'
    });
  }

  res.json({ phone: row.phone });
});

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

    res.cookie('ft_session', makeSession(player), {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000
    });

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
  const phone = normalisePhone(req.body.phone);

  if (!validPhone(phone)) {
    return res.status(400).json({
      error: 'Enter your WhatsApp number with country code.'
    });
  }

  const player = await checkPassword(phone, req.body.password || '');

  if (!player) {
    return res.status(401).json({
      error: 'Incorrect number or password.'
    });
  }

  res.cookie('ft_session', makeSession(player), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000
  });

  res.json({
    ok: true,
    player: publicPlayer(player)
  });
});

// LOGOUT
app.post('/api/logout', (_req, res) => {
  res.clearCookie('ft_session');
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
        `🔐 FOUNDING TITAN password reset\n\nYour one-time code is: ${otp}\n\nIt expires in 5 minutes. Never share this code with anyone. If you did not request this, ignore this message.`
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

    await resetPassword(phone, req.body.otp, req.body.newPassword);

    res.json({
      ok: true,
      message: 'Password updated. You can now log in.'
    });

  } catch (error) {
    res.status(400).json({
      error: error.message
    });
  }
});

// WORLD INFORMATION
app.get('/api/world', requireLogin, (req, res) => {
  const p = req.player;
  const index = wallOrder.indexOf(p.wall);
  const nextWall = wallOrder[index + 1] || null;

  res.json({
    player: publicPlayer(p),
    nextWall,
    migrationCost: nextWall ? migrationCosts[nextWall] : null,
    reputationRequired: nextWall ? migrationReputation[nextWall] : null,
    migrationAvailable: Boolean(
      nextWall &&
      p.gold >= migrationCosts[nextWall] &&
      p.survival >= 60 &&
      p.reputation >= migrationReputation[nextWall]
    ),
    demo: true
  });
});

// MIGRATE TO ANOTHER WALL
app.post('/api/migrate', requireLogin, (req, res) => {
  const p = getPlayer(req.player.phone);
  const index = wallOrder.indexOf(p.wall);
  const nextWall = wallOrder[index + 1];

  if (!nextWall) {
    return res.status(400).json({
      error: 'You already live in Wall Sina.'
    });
  }

  const cost = migrationCosts[nextWall];
  const repRequired = migrationReputation[nextWall];

  if (
    p.gold < cost ||
    p.survival < 60 ||
    p.reputation < repRequired
  ) {
    return res.status(400).json({
      error: `Migration requires ${cost.toLocaleString()} Gold, 60 survival and ${repRequired} reputation.`
    });
  }

  const district = nextWall === 'Wall Rose'
    ? 'Trost District'
    : 'Stohess District';

  db.prepare(
    'UPDATE players SET gold = gold - ?, wall = ?, district = ?, reputation = reputation + 10 WHERE phone = ?'
  ).run(cost, nextWall, district, p.phone);

  db.prepare(
    'INSERT INTO transactions (phone, kind, amount, note) VALUES (?, ?, ?, ?)'
  ).run(p.phone, 'migration', -cost, `Migrated to ${nextWall}`);

  res.json({
    ok: true,
    player: publicPlayer(getPlayer(p.phone))
  });
});

// WEBSITE PAGES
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
  console.log(`FOUNDING TITAN web server listening on ${config.port}`);
});

startBot().catch(error => {
  console.error('WhatsApp bot failed to start:', error);
});
