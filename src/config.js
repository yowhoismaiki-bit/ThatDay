import 'dotenv/config';

export const config = {
  port: Number(process.env.PORT || 3000),
  botName: process.env.BOT_NAME || 'FOUNDING TITAN',
  owner: process.env.BOT_OWNER || 'Founder',
  ownerNumber: (process.env.OWNER_NUMBER || '').replace(/\D/g, ''),
  publicUrl: (process.env.BOT_PUBLIC_URL || 'http://localhost:3000').replace(/\/$/, ''),
  jwtSecret: process.env.JWT_SECRET || 'development-only-change-this-secret',
  databaseFile: process.env.DATABASE_FILE || './data/founding-titan.db',
  authDir: process.env.AUTH_DIR || './auth_info',
  pairingNumber: (process.env.PAIRING_NUMBER || '').replace(/\D/g, ''),
  demoMode: process.env.DEMO_MODE !== 'false'
};

if (config.jwtSecret === 'development-only-change-this-secret' && process.env.NODE_ENV === 'production') {
  throw new Error('Set a strong JWT_SECRET before deploying to production.');
}
