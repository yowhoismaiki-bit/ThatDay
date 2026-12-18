# FOUNDING TITAN — Netlify + Render deployment

## Deployment layout

- Netlify publishes the `public` directory as the player-facing website.
- Render runs the Express API and WhatsApp bot.
- `public/_redirects` proxies `/api/*`, `/uploads/*`, and `/pair` to the Render service so the browser uses the Netlify origin for requests and session cookies.

## Netlify settings

- Base directory: leave blank
- Build command: leave blank
- Publish directory: `public`

The `public/_redirects` file must be included in the published directory.

## Render environment

Set these values in the Render service environment:

- `NODE_ENV=production`
- `OWNER_NUMBER=6283891139988` (founder phone, digits only)
- `PAIRING_NUMBER=<main WhatsApp bot number, digits only>`
- `JWT_SECRET=<strong unique secret>`
- `FRONTEND_URL=https://paradis11.netlify.app`
- `BOT_PUBLIC_URL=https://paradis11.netlify.app`
- `DATABASE_FILE=./data/founding-titan.db`
- `AUTH_DIR=./auth_info`
- `DEMO_MODE=false`

`BOT_PUBLIC_URL` is used in player-facing WhatsApp messages, so it should point to the Netlify website. The Render backend URL is used by the Netlify proxy in `public/_redirects`.

## Free Render storage warning

The current free configuration uses local paths (`./data` and `./auth_info`) so the service can start without a paid persistent disk. Free-instance storage is ephemeral: SQLite player data, uploaded profile images, and WhatsApp authentication can be lost when the instance restarts, redeploys, or is replaced. Do not treat this as permanent production storage. Before relying on player accounts, move the database, uploads, and WhatsApp auth to persistent or external managed storage.

## Deployment order

1. Push the entire updated project to the GitHub branch used by both services.
2. Wait for Render to finish installing dependencies and deploying the backend.
3. Confirm `https://paradis-26uu.onrender.com/health` responds successfully.
4. Deploy Netlify with publish directory `public`.
5. Test registration, login, founder pairing portal, profile updates, image uploads, wallet ledger, settings, and leaderboards.
