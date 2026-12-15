import { defineConfig } from 'vitest/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import fs from 'node:fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load env before anything else
dotenv.config({ path: path.resolve(__dirname, '../.env') });

// Use a separate test database to avoid destroying dev data
const TEST_DB_PATH = path.resolve(__dirname, '../database/lifelink-test.db');

// Remove stale test database
if (fs.existsSync(TEST_DB_PATH)) {
  fs.unlinkSync(TEST_DB_PATH);
}

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    testTimeout: 30000,
    hookTimeout: 30000,
    pool: 'forks',
    globalSetup: './tests/setup.ts',
    // Set DATABASE_URL for tests — absolute path so Prisma resolves correctly
    env: {
      DATABASE_URL: `file:${TEST_DB_PATH}`,
    },
  },
});
