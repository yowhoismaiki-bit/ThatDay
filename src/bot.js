import fs from 'node:fs';
import { default as makeWASocket, useMultiFileAuthState, DisconnectReason } from '@whiskeysockets/baileys';
import pino from 'pino';
import { config } from './config.js';
import { db, getPlayer, logTransaction } from './database.js';
import { makeRegistrationLink } from './auth.js';
import { migrationCosts, migrationReputation, wallOrder } from './world.js';

let sock;
let pairingRequested = false;
const logger = pino({ level: 'silent' });
const numberFromJid = jid => (jid || '').split('@')[0].split(':')[0].replace(/\D/g, '');
const money = n => `${Number(n).toLocaleString('en-US')} Gold`;

export async function sendWhatsAppText(phone, message) {
  if (!sock) throw new Error('WhatsApp bot is not connected yet.');
  await sock.sendMessage(`${phone.replace(/\D/g, '')}@s.whatsapp.net`, { text: message });
}

function helpText() {
  return `╔═══ ⚔️ FOUNDING TITAN ═══╗
PARADIS • DEMO WORLD

👤 REGISTRATION
.reg / .register — get your secure website link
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
.migrate — view migration requirements
.leaderboard — richest survivors

Cards: COMING SOON
Use .help for this menu.`;
}

async function handleMessage(message) {
  const jid = message.key.remoteJid;
  if (!jid || jid === 'status@broadcast') return;
  const text = message.message?.conversation || message.message?.extendedTextMessage?.text || '';
  if (!text.startsWith('.')) return;
  const [rawCommand, ...args] = text.trim().slice(1).split(/\s+/);
  const command = (rawCommand || '').toLowerCase();
  const isGroup = jid.endsWith('@g.us');
  const senderJid = isGroup ? (message.key.participant || message.participant || '') : jid;
  const phone = numberFromJid(senderJid);
  if (!phone) return;
  const reply = async body => sock.sendMessage(jid, { text: body }, { quoted: message });
  let player = getPlayer(phone);

  // Registration is the only command handled in groups. Personal invitation tokens are never posted publicly.
  if (isGroup) {
    if (command !== 'reg' && command !== 'register') return;
    if (player) return reply(`⚔️ ${player.display_name}, you already have a PARADIS personnel file.
Website: ${config.publicUrl}
Use .profile in a private chat with FOUNDING TITAN.`);
    const privateLink = makeRegistrationLink(phone);
    try {
      await sock.sendMessage(`${phone}@s.whatsapp.net`, { text: `⚔️ PARADIS PERSONNEL REGISTRATION\n\nYour private registration invitation is ready. Complete it here:\n${privateLink}\n\nThis link expires in 15 minutes. Do not share it.` });
      return reply(`⚔️ PARADIS ENLISTMENT\n\nRegistration website: ${config.publicUrl}\n\nI've sent your personal, number-linked invitation privately. Check your WhatsApp chat with FOUNDING TITAN. Your password and invitation are private.`);
    } catch {
      return reply(`⚔️ PARADIS ENLISTMENT\n\nRegistration website: ${config.publicUrl}\nTo receive your private invitation, open a private chat with FOUNDING TITAN and send .reg. Do not post your password here.`);
    }
  }

  if (command === 'menu' || command === 'help') return reply(helpText());
  if (command === 'ping') return reply('🏓 Pong! FOUNDING TITAN is online.');
  if (command === 'register' || command === 'reg') {
    if (player) return reply(`You already have a personnel file, ${player.display_name}.\nUse .profile to view it.`);
    const link = makeRegistrationLink(phone);
    return reply(`⚔️ PARADIS PERSONNEL REGISTRATION\n\nComplete your registration on the secure website. Your WhatsApp number is already linked to this invitation.\n\n${link}\n\nThis link expires in 15 minutes. Never share it with anyone.`);
  }
  if (command === 'profile' || command === 'me') {
    if (!player) return reply('You are not registered yet. Send .register to receive your website link.');
    return reply(`╔══ PERSONNEL FILE ══╗\nName: ${player.display_name}\nID: ${player.personnel_id}\nTerritory: ${player.district}\nWall: ${player.wall}\nGold: ${money(player.gold)}\nBank: ${money(player.bank)}\nLevel: ${player.level}\nXP: ${player.xp}\nSurvival: ${player.survival}/100\nReputation: ${player.reputation}\n╚══════════════════╝`);
  }
  if (command === 'wall') {
    if (!player) return reply('Register first with .register.');
    return reply(`🏰 ${player.district}\nTerritory: ${player.wall}\nUse .migrate to see your next destination.`);
  }
  if (command === 'migrate') {
    if (!player) return reply('Register first with .register.');
    const index = wallOrder.indexOf(player.wall);
    if (index >= wallOrder.length - 1) return reply('You already live within Wall Sina. There is no safer wall in this demo.');
    const nextWall = wallOrder[index + 1];
    const cost = migrationCosts[nextWall];
    const repRequired = migrationReputation[nextWall];
    if (player.gold < cost || player.survival < 60 || player.reputation < repRequired) return reply(`🚚 MIGRATION OFFICE\nNext destination: ${nextWall}\nFee: ${money(cost)}\nYour wallet: ${money(player.gold)}\nSurvival required: 60/100 (you have ${player.survival}).\nReputation required: ${repRequired} (you have ${player.reputation}).\nImprove your record before applying.`);
    const district = nextWall === 'Wall Rose' ? 'Trost District' : 'Stohess District';
    db.prepare('UPDATE players SET gold = gold - ?, wall = ?, district = ?, reputation = reputation + 10 WHERE phone = ?').run(cost, nextWall, district, phone);
    logTransaction(phone, 'migration', -cost, `Migrated to ${nextWall}`);
    return reply(`🎖️ MIGRATION APPROVED!\nYou have moved to ${district}, ${nextWall}.\nPaid: ${money(cost)}.\nYour new life begins.`);
  }
  if (command === 'balance' || command === 'bal') {
    if (!player) return reply('Register first with .register.');
    return reply(`👛 Wallet: ${money(player.gold)}\n🏦 Bank: ${money(player.bank)}`);
  }
  if (command === 'daily') {
    if (!player) return reply('Register first with .register.');
    const now = Date.now();
    if (player.last_daily && now - Date.parse(player.last_daily) < 86400000) return reply('Your daily reward is not ready yet.');
    db.prepare('UPDATE players SET gold = gold + 500, last_daily = ? WHERE phone = ?').run(new Date(now).toISOString(), phone);
    logTransaction(phone, 'daily', 500, 'Daily survival ration');
    return reply('🎖️ Daily ration claimed: +500 Gold.');
  }
  if (command === 'work') {
    if (!player) return reply('Register first with .register.');
    const now = Date.now();
    if (player.last_work && now - Date.parse(player.last_work) < 30 * 60 * 1000) return reply('You are exhausted. Try working again in 30 minutes.');
    const earned = 180 + Math.floor(Math.random() * 321);
    db.prepare('UPDATE players SET gold = gold + ?, xp = xp + 10, reputation = reputation + 1, last_work = ?, survival = MIN(100, survival + 1) WHERE phone = ?').run(earned, new Date(now).toISOString(), phone);
    logTransaction(phone, 'work', earned, 'Demo work shift');
    return reply(`🛠️ You completed a shift and earned ${money(earned)}. +10 XP.`);
  }
  if (command === 'deposit' || command === 'withdraw') {
    if (!player) return reply('Register first with .register.');
    const amount = Math.floor(Number(args[0]));
    if (!Number.isSafeInteger(amount) || amount < 1) return reply(`Usage: .${command} <amount>`);
    if (command === 'deposit') {
      if (player.gold < amount) return reply('Not enough Gold in your wallet.');
      db.prepare('UPDATE players SET gold = gold - ?, bank = bank + ? WHERE phone = ?').run(amount, amount, phone);
    } else {
      if (player.bank < amount) return reply('Not enough Gold in your bank.');
      db.prepare('UPDATE players SET bank = bank - ?, gold = gold + ? WHERE phone = ?').run(amount, amount, phone);
    }
    logTransaction(phone, command, amount);
    return reply(`🏦 ${command} successful: ${money(amount)}.`);
  }
  if (command === 'pay') {
    if (!player) return reply('Register first with .register.');
    const target = (args[0] || '').replace(/\D/g, '');
    const amount = Math.floor(Number(args[1]));
    if (!target || !Number.isSafeInteger(amount) || amount < 1) return reply('Usage: .pay <countrycode+number> <amount>');
    if (target === phone) return reply('You cannot pay yourself.');
    const recipient = getPlayer(target);
    if (!recipient) return reply('That number does not have a personnel file yet.');
    const transfer = db.transaction(() => {
      const senderNow = getPlayer(phone);
      if (senderNow.gold < amount) throw new Error('Not enough Gold.');
      db.prepare('UPDATE players SET gold = gold - ? WHERE phone = ?').run(amount, phone);
      db.prepare('UPDATE players SET gold = gold + ? WHERE phone = ?').run(amount, target);
      logTransaction(phone, 'sent', amount, `To ${target}`);
      logTransaction(target, 'received', amount, `From ${phone}`);
    });
    try { transfer(); } catch (error) { return reply(error.message); }
    return reply(`💸 Sent ${money(amount)} to ${recipient.display_name}.`);
  }
  if (['slots', 'coinflip', 'dice'].includes(command)) {
    if (!player) return reply('Register first with .register.');
    const bet = Math.floor(Number(args[0]));
    if (!Number.isSafeInteger(bet) || bet < 10 || bet > 5000) return reply(`Usage: .${command} <bet>\nMinimum 10 • Maximum 5,000 Gold`);
    if (player.gold < bet) return reply('You do not have enough Gold for that bet.');
    let win = false, multiplier = 0, resultText = '';
    if (command === 'coinflip') { win = Math.random() < 0.48; multiplier = 2; resultText = win ? 'The coin landed in your favour!' : 'The coin landed against you.'; }
    if (command === 'dice') { const roll = 1 + Math.floor(Math.random() * 6); win = roll >= 5; multiplier = 2; resultText = `You rolled ${roll}.`; }
    if (command === 'slots') { const roll = Math.random(); win = roll < 0.08; multiplier = 5; resultText = win ? '🎰 JACKPOT!' : 'The reels did not match.'; }
    const delta = win ? bet * (multiplier - 1) : -bet;
    db.prepare('UPDATE players SET gold = gold + ? WHERE phone = ?').run(delta, phone);
    logTransaction(phone, `casino_${command}`, delta, `Bet ${bet}`);
    return reply(`${resultText}\n${win ? '🎉 You won' : '💀 You lost'} ${money(Math.abs(delta))}.\nWallet: ${money(getPlayer(phone).gold)}\n\nDemo Gold only. Play responsibly.`);
  }
  if (command === 'leaderboard' || command === 'lb') {
    const top = db.prepare('SELECT display_name, wall, gold FROM players ORDER BY gold DESC LIMIT 10').all();
    if (!top.length) return reply('No survivors have registered yet.');
    return reply('🏆 PARADIS WEALTH RANKINGS\n' + top.map((p, i) => `${i + 1}. ${p.display_name} — ${money(p.gold)} (${p.wall})`).join('\n'));
  }
  if (command === 'cards' || command === 'card' || command === 'claim') return reply('🃏 CARD SYSTEM\nComing soon. Cards are disabled in this demo.');
  return reply(`Unknown command: .${command}\nSend .menu to see available commands.`);
}

export async function startBot() {
  fs.mkdirSync(config.authDir, { recursive: true });
  const { state, saveCreds } = await useMultiFileAuthState(config.authDir);
  sock = makeWASocket({ auth: state, logger, printQRInTerminal: false, browser: ['FOUNDING TITAN', 'Chrome', '1.0.0'], syncFullHistory: false });
  sock.ev.on('creds.update', saveCreds);
  sock.ev.on('connection.update', async update => {
    const { connection, lastDisconnect } = update;
    if (connection === 'connecting' && !state.creds.registered && config.pairingNumber && !pairingRequested) {
      pairingRequested = true;
      try {
        const code = await sock.requestPairingCode(config.pairingNumber);
        console.log(`\nFOUNDING TITAN PAIRING CODE: ${code}\nWhatsApp > Linked devices > Link with phone number instead\n`);
      } catch (error) {
        pairingRequested = false;
        console.error('Could not create pairing code:', error.message);
      }
    }
    if (connection === 'open') console.log('FOUNDING TITAN connected to WhatsApp.');
    if (connection === 'close') {
      const status = lastDisconnect?.error?.output?.statusCode;
      console.log('WhatsApp connection closed:', status);
      if (status !== DisconnectReason.loggedOut) setTimeout(startBot, 5000);
      else console.error('WhatsApp logged out. Clear the auth directory and pair again.');
    }
  });
  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;
    for (const message of messages) {
      try { await handleMessage(message); }
      catch (error) { console.error('Command error:', error); }
    }
  });
  return sock;
}
