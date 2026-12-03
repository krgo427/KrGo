import pkg from 'pg';
const { Pool } = pkg;
import dotenv from 'dotenv';

dotenv.config();

/**
 * Legacy pg.Pool exported for leadsRouter.js until /api/leads migrates to Drizzle in a later slice.
 * Schema initialization (`initDb`) was intentionally removed so server startup and /ready stay strictly read-only.
 */
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl:
    process.env.DB_SSL_MODE === 'disable'
      ? false
      : { rejectUnauthorized: process.env.DB_SSL_MODE === 'verify-full' },
});

export default pool;
