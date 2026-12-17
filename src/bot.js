
import fs from 'node:fs';
import {
  default as makeWASocket,
  useMultiFileAuthState,
  DisconnectReason
} from '@whiskeysockets/baileys';
import pino from 'pino';

import { config } from './config.js';
import { db, getPlayer, logTransaction } from './database.js';
import { makeRegistrationLink, isOwner } from './auth.js';
import { migrationCosts, wallOrder } from './world.js';

let sock;
let pairingRequested = false;
let reconnectTimer;

const logger = pino({ level: 'silent' });

const numberFromJid = jid =>
  (jid || '').split('@')[0].split(':')[0].replace(/\D/g, '');

const money = n =>
  `${Number(n || 0).toLocaleString('en-US')} Gold`;

export async function sendWhatsAppText(phone, message) {
  if (!sock) throw new Error('WhatsApp bot is not connected yet.');

  await sock.sendMessage(
    `${phone.replace(/\D/g, '')}@s.whatsapp.net`,
    { text: message }
  );
}

function helpText() {
  return `╔═══ ⚔️ FOUNDING TITAN ═══╗
PARADIS • DEMO WORLD

👤 REGISTRATION
.reg / .register — enlist in PARADIS
.profile — personnel file
.wall — current territory

💰 ECONOMY
.daily • .work • .balance
.deposit <amount> • .withdraw <amount>
.pay <number> <amount>

🎰 CASINO (DEMO GOLD ONLY)
.slots <bet> • .coinflip <bet>
.dice <bet>

🌍 WORLD
.migrate — migration requirements
.leaderboard — richest survivors

Cards: COMING SOON
Use .help for this menu.`;
}

async function handleMessage(message) {
  if (message.key.fromMe) return;

  const jid = message.key.remoteJid;

  if (!jid || jid === 'status@broadcast') return;

  const text =
    message.message?.conversation ||
    message.message?.extendedTextMessage?.text ||
    '';

  if (!text.startsWith('.')) return;

  const [rawCommand, ...args] =
    text.trim().slice(1).split(/\s+/);

  const command = (rawCommand || '').toLowerCase();

  const isGroup = jid.endsWith('@g.us');

  const senderJid = isGroup
    ? (message.key.participant || message.participant || '')
    : jid;

  const phone = numberFromJid(senderJid);

  if (!phone) return;

  const reply = async body =>
    sock.sendMessage(jid, { text: body }, { quoted: message });

  let player = getPlayer(phone);

  // GROUP REGISTRATION
  if (isGroup) {
    if (command !== 'reg' && command !== 'register') return;

    if (player) {
      return reply(
        `⚔️ ${player.display_name}, you already have a PARADIS personnel file.\n\n` +
        `Website: ${config.publicUrl}\n` +
        `Use .profile in a private chat with FOUNDING TITAN.`
      );
    }

    try {
      const privateLink = makeRegistrationLink(phone);

      await sendWhatsAppText(
        phone,
        `⚔️ PARADIS PERSONNEL REGISTRATION\n\n` +
        `Your private registration invitation is ready.\n\n` +
        `Complete your personnel file here:\n${privateLink}\n\n` +
        `This link expires in 15 minutes. Do not share it.`
      );

      return reply(
        `⚔️ PARADIS ENLISTMENT\n\n` +
        `I've sent your private registration invitation to your WhatsApp chat.\n\n` +
        `Public website: ${config.publicUrl}\n` +
        `Registration: ${config.publicUrl}/register`
      );

    } catch (error) {
      console.error('Group registration delivery failed:', error.message);

      return reply(
        `⚔️ PARADIS ENLISTMENT\n\n` +
        `Open a private chat with FOUNDING TITAN and send .reg.\n\n` +
        `Public registration website:\n${config.publicUrl}/register`
      );
    }
  }

  // HELP
  if (command === 'menu' || command === 'help') {
    return reply(helpText());
  }

  // PING
  if (command === 'ping') {
    return reply('🏓 Pong! FOUNDING TITAN is online.');
  }

  // REGISTRATION
  if (command === 'register' || command === 'reg') {
    if (player) {
      return reply(
        `⚔️ You already have a personnel file, ${player.display_name}.\n\n` +
        `Visit ${config.publicUrl} to access FOUNDING TITAN.\n` +
        `Use .profile to view your personnel file.`
      );
    }

    try {
      const link = makeRegistrationLink(phone);

      return reply(
        `⚔️ PARADIS PERSONNEL ENLISTMENT\n\n` +
        `Your registration invitation is ready.\n\n` +
        `Complete your personnel file here:\n${link}\n\n` +
        `You can also visit the public registration website:\n` +
        `${config.publicUrl}/register\n\n` +
        `Your personal invitation expires in 15 minutes.`
      );

    } catch (error) {
      console.error('Registration error:', error);

      return reply(
        `Registration is temporarily unavailable.\n` +
        `Visit ${config.publicUrl}/register to try again.`
      );
    }
  }

  // PROFILE
  if (command === 'profile' || command === 'me') {
    if (!player) {
      return reply(
        `You are not registered yet.\n` +
        `Visit ${config.publicUrl}/register or send .reg.`
      );
    }

    return reply(
      `╔══ PERSONNEL FILE ══╗\n` +
      `Name: ${player.display_name}\n` +
      `Status: ${isOwner(phone) ? 'FOUNDER' : 'SURVIVOR'}\n` +
      `ID: ${player.personnel_id}\n` +
      `Territory: ${player.district}\n` +
      `Wall: ${player.wall}\n` +
      `Gold: ${money(player.gold)}\n` +
      `Bank: ${money(player.bank)}\n` +
      `Level: ${player.level}\n` +
      `XP: ${player.xp}\n` +
      `Survival: ${player.survival}/100\n` +
      `Reputation: ${player.reputation}\n` +
      `Titan Kills: ${player.titan_kills || 0}\n` +
      `╚══════════════════╝`
    );
  }

  // WALL
  if (command === 'wall') {
    if (!player) return reply('Register first with .reg.');

    return reply(
      `🏰 ${player.district}\n` +
      `Territory: ${player.wall}\n` +
      `Use .migrate to see your next destination.`
    );
  }

  // MIGRATION
  if (command === 'migrate') {
    if (!player) return reply('Register first with .reg.');

    const index = wallOrder.indexOf(player.wall);

    if (index < 0) {
      return reply('Your current territory is invalid. Contact administration.');
    }

    if (index >= wallOrder.length - 1) {
      return reply(
        '🏰 You already live within Wall Sina. There is no safer wall in this demo.'
      );
    }

    const nextWall = wallOrder[index + 1];
    const founder = isOwner(phone);
    const cost = founder ? 0 : migrationCosts[nextWall];

    if (player.gold < cost) {
      return reply(
        `🚚 MIGRATION OFFICE\n\n` +
        `Destination: ${nextWall}\n` +
        `Migration fee: ${money(cost)}\n` +
        `Your wallet: ${money(player.gold)}\n\n` +
        `You need more Gold to migrate.`
      );
    }

    const district =
      nextWall === 'Wall Rose'
        ? 'Trost District'
        : 'Stohess District';

    const migrateTransaction = db.transaction(() => {
      const current = getPlayer(phone);

      if (!current || current.gold < cost) {
        throw new Error('Insufficient Gold for migration.');
      }

      db.prepare(`
        UPDATE players
        SET gold = gold - ?,
            wall = ?,
            district = ?,
            updated_at = CURRENT_TIMESTAMP
        WHERE phone = ?
      `).run(cost, nextWall, district, phone);

      if (cost > 0) {
        logTransaction(
          phone,
          'migration',
          -cost,
          `Migrated to ${nextWall}`
        );
      }
    });

    try {
      migrateTransaction();
    } catch (error) {
      return reply(error.message);
    }

    return reply(
      `🎖️ MIGRATION APPROVED!\n\n` +
      `Destination: ${district}, ${nextWall}\n` +
      `Paid: ${money(cost)}\n\n` +
      `${founder ? 'FOUNDER PRIVILEGE: FREE MIGRATION.\n\n' : ''}` +
      `Your new life begins.`
    );
  }

  // BALANCE
  if (command === 'balance' || command === 'bal') {
    if (!player) return reply('Register first with .reg.');

    return reply(
      `👛 Wallet: ${money(player.gold)}\n` +
      `🏦 Bank: ${money(player.bank)}`
    );
  }

  // DAILY
  if (command === 'daily') {
    if (!player) return reply('Register first with .reg.');

    const now = Date.now();

    if (
      player.last_daily &&
      now - Date.parse(player.last_daily) < 86400000
    ) {
      return reply('Your daily reward is not ready yet.');
    }

    db.prepare(
      'UPDATE players SET gold = gold + 500, last_daily = ? WHERE phone = ?'
    ).run(new Date(now).toISOString(), phone);

    logTransaction(phone, 'daily', 500, 'Daily survival ration');

    return reply('🎖️ Daily ration claimed: +500 Gold.');
  }

  // WORK
  if (command === 'work') {
    if (!player) return reply('Register first with .reg.');

    const now = Date.now();

    if (
      player.last_work &&
      now - Date.parse(player.last_work) < 30 * 60 * 1000
    ) {
      return reply('You are exhausted. Try working again in 30 minutes.');
    }

    const earned = 180 + Math.floor(Math.random() * 321);

    db.prepare(
      'UPDATE players SET gold = gold + ?, xp = xp + 10, reputation = reputation + 1, last_work = ?, survival = MIN(100, survival + 1) WHERE phone = ?'
    ).run(earned, new Date(now).toISOString(), phone);

    logTransaction(phone, 'work', earned, 'Demo work shift');

    return reply(
      `🛠️ You completed a shift and earned ${money(earned)}. +10 XP.`
    );
  }

  // DEPOSIT AND WITHDRAW
  if (command === 'deposit' || command === 'withdraw') {
    if (!player) return reply('Register first with .reg.');

    const amount = Math.floor(Number(args[0]));

    if (!Number.isSafeInteger(amount) || amount < 1) {
      return reply(`Usage: .${command} <amount>`);
    }

    if (command === 'deposit') {
      if (player.gold < amount) {
        return reply('Not enough Gold in your wallet.');
      }

      db.prepare(
        'UPDATE players SET gold = gold - ?, bank = bank + ? WHERE phone = ?'
      ).run(amount, amount, phone);

    } else {
      if (player.bank < amount) {
        return reply('Not enough Gold in your bank.');
      }

      db.prepare(
        'UPDATE players SET bank = bank - ?, gold = gold + ? WHERE phone = ?'
      ).run(amount, amount, phone);
    }

    logTransaction(phone, command, amount);

    return reply(`🏦 ${command} successful: ${money(amount)}.`);
  }

  // PLAYER TRANSFERS
  if (command === 'pay') {
    if (!player) return reply('Register first with .reg.');

    const target = (args[0] || '').replace(/\D/g, '');
    const amount = Math.floor(Number(args[1]));

    if (
      !target ||
      !Number.isSafeInteger(amount) ||
      amount < 1
    ) {
      return reply('Usage: .pay <countrycode+number> <amount>');
    }

    if (target === phone) {
      return reply('You cannot pay yourself.');
    }

    const recipient = getPlayer(target);

    if (!recipient) {
      return reply('That number does not have a personnel file yet.');
    }

    const transfer = db.transaction(() => {
      const senderNow = getPlayer(phone);

      if (senderNow.gold < amount) {
        throw new Error('Not enough Gold.');
      }

      db.prepare(
        'UPDATE players SET gold = gold - ? WHERE phone = ?'
      ).run(amount, phone);

      db.prepare(
        'UPDATE players SET gold = gold + ? WHERE phone = ?'
      ).run(amount, target);

      logTransaction(phone, 'sent', amount, `To ${target}`);
      logTransaction(target, 'received', amount, `From ${phone}`);
    });

    try {
      transfer();
    } catch (error) {
      return reply(error.message);
    }

    return reply(
      `💸 Sent ${money(amount)} to ${recipient.display_name}.`
    );
  }

  // CASINO
  if (['slots', 'coinflip', 'dice'].includes(command)) {
    if (!player) return reply('Register first with .reg.');

    const bet = Math.floor(Number(args[0]));

    if (
      !Number.isSafeInteger(bet) ||
      bet < 10 ||
      bet > 5000
    ) {
      return reply(
        `Usage: .${command} <bet>\nMinimum 10 • Maximum 5,000 Gold`
      );
    }

    if (player.gold < bet) {
      return reply('You do not have enough Gold for that bet.');
    }

    let win = false;
    let multiplier = 0;
    let resultText = '';

    if (command === 'coinflip') {
      win = Math.random() < 0.48;
      multiplier = 2;
      resultText = win
        ? 'The coin landed in your favour!'
        : 'The coin landed against you.';
    }

    if (command === 'dice') {
      const roll = 1 + Math.floor(Math.random() * 6);
      win = roll >= 5;
      multiplier = 2;
      resultText = `You rolled ${roll}.`;
    }

    if (command === 'slots') {
      const roll = Math.random();
      win = roll < 0.08;
      multiplier = 5;
      resultText = win
        ? '🎰 JACKPOT!'
        : 'The reels did not match.';
    }

    const delta = win
      ? bet * (multiplier - 1)
      : -bet;

    db.prepare(
      'UPDATE players SET gold = gold + ? WHERE phone = ?'
    ).run(delta, phone);

    logTransaction(
      phone,
      `casino_${command}`,
      delta,
      `Bet ${bet}`
    );

    return reply(
      `${resultText}\n` +
      `${win ? '🎉 You won' : '💀 You lost'} ${money(Math.abs(delta))}.\n` +
      `Wallet: ${money(getPlayer(phone).gold)}\n\n` +
      `Demo Gold only. Play responsibly.`
    );
  }

  // LEADERBOARD
  if (command === 'leaderboard' || command === 'lb') {
    const top = db.prepare(
      'SELECT display_name, wall, gold FROM players ORDER BY gold DESC LIMIT 10'
    ).all();

    if (!top.length) {
      return reply('No survivors have registered yet.');
    }

    return reply(
      '🏆 PARADIS WEALTH RANKINGS\n' +
      top.map((p, i) =>
        `${i + 1}. ${p.display_name} — ${money(p.gold)} (${p.wall})`
      ).join('\n')
    );
  }

  // CARDS
  if (
    command === 'cards' ||
    command === 'card' ||
    command === 'claim'
  ) {
    return reply(
      '🃏 CARD SYSTEM\nComing soon. Cards are disabled in this demo.'
    );
  }

  return reply(
    `Unknown command: .${command}\nSend .menu to see available commands.`
  );
}

// START WHATSAPP BOT
export async function startBot() {
  if (sock) return sock;

  fs.mkdirSync(config.authDir, { recursive: true });

  const { state, saveCreds } =
    await useMultiFileAuthState(config.authDir);

  sock = makeWASocket({
    auth: state,
    logger,
    printQRInTerminal: false,
    browser: ['FOUNDING TITAN', 'Chrome', '1.0.0'],
    syncFullHistory: false
  });

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', async update => {
    const { connection, lastDisconnect } = update;

    if (
      connection === 'connecting' &&
      !state.creds.registered &&
      config.pairingNumber &&
      !pairingRequested
    ) {
      pairingRequested = true;

      try {
        const code = await sock.requestPairingCode(
          config.pairingNumber
        );

        console.log(
          `\nFOUNDING TITAN PAIRING CODE: ${code}\n` +
          `WhatsApp > Linked devices > Link with phone number instead\n`
        );

      } catch (error) {
        pairingRequested = false;
        console.error('Could not create pairing code:', error.message);
      }
    }

    if (connection === 'open') {
      console.log('FOUNDING TITAN connected to WhatsApp.');
    }

    if (connection === 'close') {
      const status = lastDisconnect?.error?.output?.statusCode;

      console.log('WhatsApp connection closed:', status);

      sock = null;

      if (status !== DisconnectReason.loggedOut && !reconnectTimer) {
        reconnectTimer = setTimeout(() => {
          reconnectTimer = null;
          startBot().catch(error => {
            console.error('Bot reconnect failed:', error);
          });
        }, 5000);
      } else if (status === DisconnectReason.loggedOut) {
        console.error(
          'WhatsApp logged out. Clear the auth directory and pair again.'
        );
      }
    }
  });

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;

    for (const message of messages) {
      try {
        await handleMessage(message);
      } catch (error) {
        console.error('Command error:', error);
      }
    }
  });

  return sock;
}
