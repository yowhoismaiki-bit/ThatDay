# FOUNDING TITAN — PARADIS Demo

A Node.js + Baileys WhatsApp bot and linked registration/player website. The website and bot run in one Render web service and use the same SQLite database.

## Features in this demo
- WhatsApp pairing-code connection.
- `.reg` / `.register` in a private chat creates a private, number-bound registration invitation.
- `.reg` / `.register` in a group posts the public website address and privately sends the player's personal invitation. The private token is never posted in the group.
- Website registration with WhatsApp number, display name and password.
- Random AOT-inspired starting wall/district.
- Website login, personnel dashboard and migration application.
- Daily, work, wallet, bank, transfers, slots, coinflip and dice commands.
- Forgot-password OTP sent privately by the connected main bot WhatsApp number.
- Cards are disabled and marked coming soon.
- User-provided visual references are included in `public/assets/`.

## Local run
Requires Node.js 20+.

```bash
npm install
cp .env.example .env
npm start
```

Set `BOT_PUBLIC_URL`, `JWT_SECRET`, `PAIRING_NUMBER`, `OWNER_NUMBER`, `DATABASE_FILE`, and `AUTH_DIR` in `.env`. `PAIRING_NUMBER` is the separate WhatsApp number used by the bot; `OWNER_NUMBER` is the founder/admin number.

## Render deployment
1. Push this folder to a private GitHub repository.
2. In Render, choose **New → Blueprint** and connect the repository.
3. Review `render.yaml`. This demo uses a paid Starter web service with a persistent disk because the WhatsApp auth session and SQLite database must survive restarts. Render free web services sleep and do not provide the persistent storage this combined bot needs.
4. Set `BOT_PUBLIC_URL` to the actual Render URL, for example `https://your-service.onrender.com`.
5. Set `PAIRING_NUMBER` to the separate WhatsApp number for FOUNDING TITAN, digits only.
6. Set `OWNER_NUMBER` to the founder number, digits only. Keep the generated `JWT_SECRET` secret.
7. Deploy, open the Render logs, and enter the printed pairing code in WhatsApp → Linked devices → Link with phone number instead.

## Important
- The group `.reg` command posts only the public website URL. It sends the personal one-time invitation to the requesting member's private chat to prevent other group members from stealing their registration token.
- A user may need to open a private chat with the bot first if WhatsApp does not allow the bot to initiate a conversation. If that happens, they can send `.reg` privately.
- The connected bot number must stay online for WhatsApp OTP delivery.
- This is a demo, not production-ready. Back up the persistent disk. Do not share `auth_info`, database files, passwords, OTPs or invitation tokens.
- Casino currency is fictional demo Gold only; no real-money deposits, withdrawals or gambling.
- The Attack on Titan setting and user-provided reference imagery are used for an unofficial fan-made demo; this project is not affiliated with the rights holders.
