# Founder pairing portal and low-bandwidth updates

## Founder-only WhatsApp pairing

- Sign in using the account whose phone matches `OWNER_NUMBER`.
- Open `/pair` on the website.
- Set `PAIRING_NUMBER` in Render to the MAIN BOT WhatsApp number, digits only with country code.
- Generate the code on demand. The pairing portal and its API check the authenticated account against `OWNER_NUMBER`.
- The code is held in server memory only and is not cached by the browser or static hosting.
- The bot does not generate a pairing code automatically at startup anymore.

## Founder class

The API exposes `playerClass: "FOUNDING"` only when the authenticated player's phone matches `OWNER_NUMBER`. The dashboard and WhatsApp `.profile` show FOUNDING for that account. It cannot be selected from the profile.

## Low-bandwidth work

- Large JPG backgrounds converted to WebP.
- Images use lazy loading and asynchronous decoding.
- Static assets receive cache headers.
- Express response compression is enabled for text/API responses.
- Netlify proxies `/api/*`, `/uploads/*`, and `/pair` to the configured Render backend.
- The frontend uses same-origin API requests to avoid third-party-cookie issues.

## Render environment

- `OWNER_NUMBER`: founder's phone number, digits only.
- `PAIRING_NUMBER`: main bot WhatsApp number, digits only.
- `FRONTEND_URL=https://paradis11.netlify.app`.
- `BOT_PUBLIC_URL=https://paradis11.netlify.app` for player-facing bot links.
- `DATABASE_FILE=./data/founding-titan.db` and `AUTH_DIR=./auth_info` for temporary free-instance testing.
- `DEMO_MODE=false`.

Free Render storage is ephemeral. Database, uploaded images, and WhatsApp auth can be lost on restarts/redeploys; use persistent storage or external managed storage before relying on permanent player data.
