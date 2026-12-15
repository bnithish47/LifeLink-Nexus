/**
 * LifeLink Nexus — Development Incident Reset Script
 * 
 * SAFETY: This script ONLY runs in development mode.
 * It deletes all incident-related data while preserving:
 * - Users
 * - Hospitals
 * - Emergency Resources (reset to AVAILABLE)
 * 
 * Usage: npx tsx scripts/reset-incidents-dev.ts
 */

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

// Safety check: refuse to run in production
const NODE_ENV = process.env.NODE_ENV || 'development';
if (NODE_ENV === 'production') {
  console.error('❌ SAFETY: This script refuses to run in production.');
  console.error('   Set NODE_ENV=development to use this script.');
  process.exit(1);
}

// Confirm with explicit flag
const confirmFlag = process.argv[2];
if (confirmFlag !== '--confirm') {
  console.error('❌ SAFETY: This script requires explicit confirmation.');
  console.error('   Usage: npx tsx scripts/reset-incidents-dev.ts --confirm');
  process.exit(1);
}

async function main() {
  console.log('🔒 LifeLink Nexus — Development Incident Reset');
  console.log('═══════════════════════════════════════════════════════════════');
  console.log(`Environment: ${NODE_ENV}`);
  console.log('');

  // ── BEFORE COUNTS ────────────────────────────────────────────────

  console.log('📊 BEFORE RESET:');
  const beforeCounts = {
    incidents: await prisma.emergencyIncident.count(),
    dispatchAssignments: await prisma.dispatchAssignment.count(),
    aiRecommendations: await prisma.aIRecommendation.count(),
    responseEvents: await prisma.responseEvent.count(),
    notifications: await prisma.notification.count(),
    auditLogs: await prisma.auditLog.count(),
    users: await prisma.user.count(),
    hospitals: await prisma.hospital.count(),
    resources: await prisma.emergencyResource.count(),
  };

  const resourceStatuses = await prisma.emergencyResource.groupBy({
    by: ['status'],
    _count: true,
  });

  console.log(`  Incidents:              ${beforeCounts.incidents}`);
  console.log(`  DispatchAssignments:    ${beforeCounts.dispatchAssignments}`);
  console.log(`  AIRecommendations:      ${beforeCounts.aiRecommendations}`);
  console.log(`  ResponseEvents:         ${beforeCounts.responseEvents}`);
  console.log(`  Notifications:          ${beforeCounts.notifications}`);
  console.log(`  AuditLogs:             ${beforeCounts.auditLogs}`);
  console.log(`  Users (preserved):      ${beforeCounts.users}`);
  console.log(`  Hospitals (preserved):  ${beforeCounts.hospitals}`);
  console.log(`  Resources (preserved):  ${beforeCounts.resources}`);
  console.log(`  Resource statuses:      ${resourceStatuses.map(r => `${r.status}:${r._count}`).join(', ')}`);
  console.log('');

  // ── DELETE IN DEPENDENCY ORDER ───────────────────────────────────

  console.log('🗑️  Deleting incident-related data...');

  // 1. Delete Notifications that reference incidents
  const deletedNotifications = await prisma.notification.deleteMany({
    where: {
      incidentId: { not: null },
    },
  });
  console.log(`  ✓ Deleted ${deletedNotifications.count} notifications (incident-linked)`);

  // Also delete notifications with incident tracking numbers
  const deletedNotificationsByTracking = await prisma.notification.deleteMany({
    where: {
      trackingNumber: { not: null },
    },
  });
  console.log(`  ✓ Deleted ${deletedNotificationsByTracking.count} notifications (tracking-number-linked)`);

  // 2. Delete AuditLogs that reference incidents
  const deletedAuditLogs = await prisma.auditLog.deleteMany({
    where: {
      entityType: 'EmergencyIncident',
    },
  });
  console.log(`  ✓ Deleted ${deletedAuditLogs.count} audit logs (incident-related)`);

  // Also delete audit logs for dispatch assignments and other incident-related entities
  const deletedAuditLogsAssignments = await prisma.auditLog.deleteMany({
    where: {
      entityType: { in: ['DispatchAssignment', 'AIRecommendation', 'ResponseEvent'] },
    },
  });
  console.log(`  ✓ Deleted ${deletedAuditLogsAssignments.count} audit logs (assignment/ai/event-related)`);

  // 3. Delete ResponseEvents (cascade deletes with incidents, but be explicit)
  const deletedResponseEvents = await prisma.responseEvent.deleteMany({});
  console.log(`  ✓ Deleted ${deletedResponseEvents.count} response events`);

  // 4. Delete AIRecommendations (cascade deletes with incidents, but be explicit)
  const deletedAIRecommendations = await prisma.aIRecommendation.deleteMany({});
  console.log(`  ✓ Deleted ${deletedAIRecommendations.count} AI recommendations`);

  // 5. Delete DispatchAssignments (cascade deletes with incidents, but be explicit)
  const deletedDispatchAssignments = await prisma.dispatchAssignment.deleteMany({});
  console.log(`  ✓ Deleted ${deletedDispatchAssignments.count} dispatch assignments`);

  // 6. Delete EmergencyIncidents
  const deletedIncidents = await prisma.emergencyIncident.deleteMany({});
  console.log(`  ✓ Deleted ${deletedIncidents.count} incidents`);

  // ── RESET RESOURCE AVAILABILITY ──────────────────────────────────

  console.log('');
  console.log('🔄 Resetting resource availability...');

  const resetResources = await prisma.emergencyResource.updateMany({
    where: {
      status: { not: 'AVAILABLE' },
    },
    data: {
      status: 'AVAILABLE',
    },
  });
  console.log(`  ✓ Reset ${resetResources.count} resources to AVAILABLE`);

  // ── AFTER COUNTS ─────────────────────────────────────────────────

  console.log('');
  console.log('📊 AFTER RESET:');
  const afterCounts = {
    incidents: await prisma.emergencyIncident.count(),
    dispatchAssignments: await prisma.dispatchAssignment.count(),
    aiRecommendations: await prisma.aIRecommendation.count(),
    responseEvents: await prisma.responseEvent.count(),
    notifications: await prisma.notification.count(),
    auditLogs: await prisma.auditLog.count(),
    users: await prisma.user.count(),
    hospitals: await prisma.hospital.count(),
    resources: await prisma.emergencyResource.count(),
  };

  const afterResourceStatuses = await prisma.emergencyResource.groupBy({
    by: ['status'],
    _count: true,
  });

  console.log(`  Incidents:              ${afterCounts.incidents} (should be 0)`);
  console.log(`  DispatchAssignments:    ${afterCounts.dispatchAssignments} (should be 0)`);
  console.log(`  AIRecommendations:      ${afterCounts.aiRecommendations} (should be 0)`);
  console.log(`  ResponseEvents:         ${afterCounts.responseEvents} (should be 0)`);
  console.log(`  Notifications:          ${afterCounts.notifications}`);
  console.log(`  AuditLogs:             ${afterCounts.auditLogs}`);
  console.log(`  Users (preserved):      ${afterCounts.users}`);
  console.log(`  Hospitals (preserved):  ${afterCounts.hospitals}`);
  console.log(`  Resources (preserved):  ${afterCounts.resources}`);
  console.log(`  Resource statuses:      ${afterResourceStatuses.map(r => `${r.status}:${r._count}`).join(', ')}`);
  console.log('');

  // ── VERIFY ───────────────────────────────────────────────────────

  console.log('✅ VERIFICATION:');

  const checks = [
    { name: 'Incidents = 0', pass: afterCounts.incidents === 0 },
    { name: 'DispatchAssignments = 0', pass: afterCounts.dispatchAssignments === 0 },
    { name: 'AIRecommendations = 0', pass: afterCounts.aiRecommendations === 0 },
    { name: 'ResponseEvents = 0', pass: afterCounts.responseEvents === 0 },
    { name: 'Users preserved', pass: afterCounts.users === beforeCounts.users },
    { name: 'Hospitals preserved', pass: afterCounts.hospitals === beforeCounts.hospitals },
    { name: 'Resources preserved', pass: afterCounts.resources === beforeCounts.resources },
    { name: 'All resources AVAILABLE', pass: afterResourceStatuses.every(r => r.status === 'AVAILABLE') },
  ];

  let allPassed = true;
  for (const check of checks) {
    const icon = check.pass ? '✅' : '❌';
    console.log(`  ${icon} ${check.name}`);
    if (!check.pass) allPassed = false;
  }

  console.log('');
  if (allPassed) {
    console.log('🎉 Reset completed successfully!');
  } else {
    console.error('⚠️  Some checks failed. Please review the output above.');
  }

  console.log('');
  console.log('═══════════════════════════════════════════════════════════════');
}

main()
  .catch((e) => {
    console.error('❌ Error during reset:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
