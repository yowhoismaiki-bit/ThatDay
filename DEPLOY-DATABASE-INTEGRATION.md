# FOUNDING TITAN — Database Integration Deployment

## What changed

- Netlify now proxies `/api/*` and `/uploads/*` to the Render service in `public/_redirects`.
- Login, registration and dashboard requests use same-origin URLs. This avoids relying on third-party cookies between the Netlify and Render domains.
- Render remains the source of truth and continues to use SQLite at `/var/data/founding-titan.db`.
- Added persistent profile image uploads under `/var/data/uploads` (the upload paths are stored in SQLite).
- Added server-side profile name changes with a 7-day cooldown.
- Added avatar and cover uploads with 5 MB limit and JPG/PNG/WEBP signature checks.
- Added authenticated APIs for transactions, inventory reads, leaderboards, settings and password changes.
- Added settings and inventory tables plus safe player-column migrations. Existing player rows are preserved.
- Added `multer` to dependencies for multipart image uploads.

## Netlify settings

- Base directory: leave blank
- Build command: leave blank
- Publish directory: `public`

The `public/_redirects` file must be included in the published directory.

## Render environment

Keep the existing persistent disk mounted at `/var/data` and keep:

- `DATABASE_FILE=/var/data/founding-titan.db`
- `AUTH_DIR=/var/data/auth_info`
- `OWNER_NUMBER=6283891139988`
- `JWT_SECRET` set to a strong secret
- `FRONTEND_URL=https://YOUR-ACTUAL-NETLIFY-SITE.netlify.app` (replace with the real site domain, no trailing slash)
- `BOT_PUBLIC_URL=https://paradis-26uu.onrender.com`

Do not delete or recreate the Render persistent disk. The schema changes are additive and are designed to preserve existing player records.

## Deployment order

1. Push the entire updated project to the GitHub branch used by Render and Netlify.
2. Wait for Render to finish installing dependencies and deploying the backend.
3. Confirm `https://paradis-26uu.onrender.com/health` responds successfully.
4. Deploy Netlify with publish directory `public`.
5. Sign in and test profile save, avatar upload, cover upload, wallet ledger, settings and leaderboard pages.

If Netlify uses a custom domain, set `FRONTEND_URL` to that exact domain.
