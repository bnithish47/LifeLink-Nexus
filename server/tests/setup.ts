/**
 * Global test setup: create and seed the test database before tests run.
 */
import { execSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const TEST_DB_PATH = path.resolve(__dirname, '../../database/lifelink-test.db');
const SERVER_DIR = path.resolve(__dirname, '..');

export default async function setup() {
  // Remove stale test database
  if (fs.existsSync(TEST_DB_PATH)) {
    fs.unlinkSync(TEST_DB_PATH);
  }

  const env = {
    ...process.env,
    DATABASE_URL: `file:${TEST_DB_PATH}`,
  };

  try {
    // Push schema to create tables
    execSync('npx prisma db push --schema=../database/prisma/schema.prisma --accept-data-loss', {
      cwd: SERVER_DIR,
      env,
      stdio: 'pipe',
    });

    // Seed the test database with hospitals, resources, and users
    execSync('npx tsx ../database/prisma/seed.ts', {
      cwd: SERVER_DIR,
      env,
      stdio: 'pipe',
    });

    console.log('✅ Test database seeded successfully');
  } catch (error) {
    console.error('❌ Test database setup failed:', error);
    throw error;
  }
}
