/**
 * Test helpers for working with the real database with cleanup.
 * Imports the same Prisma singleton used by services.
 */

import { prisma } from '../src/repositories/prisma.client.js';

export { prisma };

/**
 * Clean all test data in reverse FK order (including test users).
 */
export async function cleanupTestData() {
  await prisma.notification.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.responseEvent.deleteMany();
  await prisma.dispatchAssignment.deleteMany();
  await prisma.aIRecommendation.deleteMany();
  await prisma.emergencyIncident.deleteMany();
  await prisma.emergencyResource.deleteMany();
  await prisma.hospital.deleteMany();
  // Clean up test users (those with test emails)
  await prisma.user.deleteMany({ where: { email: { contains: '@lifelink.test' } } });
}

/**
 * Create a test user for auth tests.
 * Uses a unique email to avoid conflicts.
 */
export async function createTestUser(
  overrides: Partial<{ email: string; name: string; role: string; passwordHash: string }> = {},
) {
  const email = overrides.email || `test-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@lifelink.test`;
  return prisma.user.create({
    data: {
      email,
      name: overrides.name || 'Test User',
      role: overrides.role || 'DISPATCHER',
      passwordHash: overrides.passwordHash || 'hashedpassword123',
      organization: 'Test Org',
    },
  });
}
