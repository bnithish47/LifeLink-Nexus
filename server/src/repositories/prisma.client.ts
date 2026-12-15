import { PrismaClient } from '@prisma/client';
import { logger } from '../utils/logger.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Single source of truth for the database path
const DB_PATH = path.resolve(__dirname, '../../../database/lifelink.db');

declare global {
  // eslint-disable-next-line no-var
  var prismaGlobal: PrismaClient | undefined;
}

// Allow tests to override the database via an absolute-path DATABASE_URL.
// The env.config.ts default ('file:../../database/lifelink.db') is a relative
// path that was never actually used (the old code always used DB_PATH), so we
// only honour DATABASE_URL when it points to an absolute path.
const rawDbUrl = process.env.DATABASE_URL;
let datasourceUrl: string | undefined;
if (rawDbUrl?.startsWith('file:')) {
  const filePath = rawDbUrl.slice(5); // strip 'file:' prefix
  if (path.isAbsolute(filePath)) {
    datasourceUrl = `file:${filePath}`;
  }
}
// Fallback: always use the project database
if (!datasourceUrl) {
  datasourceUrl = `file:${DB_PATH}`;
}

export const prisma = globalThis.prismaGlobal ?? new PrismaClient({
  log: process.env.NODE_ENV === 'development' ? ['query', 'error', 'warn'] : ['error'],
  datasources: { db: { url: datasourceUrl } },
});

if (process.env.NODE_ENV !== 'production') {
  globalThis.prismaGlobal = prisma;
}

prisma.$connect()
  .then(() => logger.info('✅ Prisma ORM successfully connected to database'))
  .catch((err) => logger.error('❌ Failed to connect Prisma ORM to database', { error: String(err) }));
