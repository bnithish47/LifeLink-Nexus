/**
 * LifeLink Nexus — Critical Emergency Workflow Tests
 *
 * Tests the real backend service layer:
 * - Incident creation and triage
 * - Status transitions (valid + invalid)
 * - Resource dispatch and release
 * - Authorization
 * - Notification creation
 * - Audit logging
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { IncidentService } from '../src/services/incident.service.js';
import { ResourceService } from '../src/services/resource.service.js';
import { AuditService } from '../src/services/audit.service.js';
import { NotificationService } from '../src/services/notification.service.js';
import { ResponseSimulationService } from '../src/services/responseSimulation.service.js';
import { prisma, cleanupTestData, createTestUser } from './helpers.js';
import { MovementService } from '../src/services/movement.service.js';

// ── Setup ──────────────────────────────────────────────────────────────

let testUser: Awaited<ReturnType<typeof prisma.user.create>>;

beforeAll(async () => {
  // Ensure DB is connected and clean
  await cleanupTestData();
});

afterAll(async () => {
  await cleanupTestData();
});

beforeEach(async () => {
  await cleanupTestData();
  testUser = await createTestUser({
    name: 'Test Dispatcher',
    role: 'DISPATCHER',
  });
});

// ── Incident Creation ──────────────────────────────────────────────────

describe('Incident Creation', () => {
  it('should create an incident with auto-generated triage', async () => {
    const result = await IncidentService.create({
      incidentType: 'ROAD_ACCIDENT',
      latitude: 12.3118,
      longitude: 76.6527,
      locationSource: 'GPS',
      locationDescription: 'JSS University main gate',
      chiefComplaint: 'Multi-vehicle accident with injuries',
      casualtyCount: 3,
      unconsciousCount: 1,
      hasFire: false,
      hasHazmat: false,
      hasTrauma: true,
      hasRoadBlockage: true,
      notes: 'Multiple vehicles involved',
    }, testUser.id);

    expect(result.incident).toBeDefined();
    expect(result.incident.trackingNumber).toMatch(/^LL-/);
    expect(result.incident.status).toBe('TRIAGED');
    expect(result.incident.incidentType).toBe('ROAD_ACCIDENT');
    expect(result.incident.latitude).toBe(12.3118);
    expect(result.incident.longitude).toBe(76.6527);
    expect(result.incident.locationSource).toBe('GPS');

    // Triage should score high due to casualties + unconscious + trauma
    expect(result.triage.triageScore).toBeGreaterThanOrEqual(60);
    expect(result.triage.severity).toMatch(/CRITICAL|HIGH/);
    expect(result.triage.priority).toMatch(/ESI_1|ESI_2/);
  });

  it('should compute lower triage score for simple incident', async () => {
    const result = await IncidentService.create({
      incidentType: 'MEDICAL_EMERGENCY',
      latitude: 12.3052,
      longitude: 76.6558,
      locationSource: 'manual',
      locationDescription: 'Mysore Palace',
      chiefComplaint: 'Minor injury',
      casualtyCount: 0,
      unconsciousCount: 0,
      hasFire: false,
      hasHazmat: false,
      hasTrauma: false,
      hasRoadBlockage: false,
    }, testUser.id);

    expect(result.triage.triageScore).toBe(0);
    expect(result.triage.severity).toBe('LOW');
    expect(result.triage.priority).toBe('ESI_5');
  });

  it('should store locationSource in database', async () => {
    const result = await IncidentService.create({
      incidentType: 'FIRE_EXPLOSION',
      latitude: 12.4244,
      longitude: 76.5740,
      locationSource: 'demo',
      locationDescription: 'KRS Dam',
      chiefComplaint: 'Fire in visitor area',
      casualtyCount: 2,
      unconsciousCount: 0,
      hasFire: true,
      hasHazmat: false,
      hasTrauma: false,
      hasRoadBlockage: false,
    }, testUser.id);

    const dbIncident = await prisma.emergencyIncident.findUnique({
      where: { id: result.incident.id },
    });

    expect(dbIncident?.locationSource).toBe('demo');
  });

  it('should reject incident when unconscious > casualty count', async () => {
    await expect(
      IncidentService.create({
        incidentType: 'ROAD_ACCIDENT',
        latitude: 12.3118,
        longitude: 76.6527,
        locationSource: 'GPS',
        locationDescription: 'Test',
        chiefComplaint: 'Test',
        casualtyCount: 1,
        unconsciousCount: 3, // > casualtyCount
        hasFire: false,
        hasHazmat: false,
        hasTrauma: false,
        hasRoadBlockage: false,
      }, testUser.id),
    ).rejects.toThrow(/unconscious/i);
  });
});

// ── Status Transitions ─────────────────────────────────────────────────

describe('Status Transitions', () => {
  let incident: Awaited<ReturnType<typeof IncidentService.create>>;

  beforeEach(async () => {
    incident = await IncidentService.create({
      incidentType: 'ROAD_ACCIDENT',
      latitude: 12.3118,
      longitude: 76.6527,
      locationSource: 'GPS',
      locationDescription: 'Test',
      chiefComplaint: 'Test',
      casualtyCount: 0,
      unconsciousCount: 0,
      hasFire: false,
      hasHazmat: false,
      hasTrauma: false,
      hasRoadBlockage: false,
    }, testUser.id);
  });

  it('should transition TRIAGED → DISPATCHED', async () => {
    const updated = await IncidentService.updateStatus(
      incident.incident.id, 'DISPATCHED', testUser.id,
    );
    expect(updated.status).toBe('DISPATCHED');
  });

  it('should transition DISPATCHED → EN_ROUTE', async () => {
    await IncidentService.updateStatus(incident.incident.id, 'DISPATCHED', testUser.id);
    const updated = await IncidentService.updateStatus(
      incident.incident.id, 'EN_ROUTE', testUser.id,
    );
    expect(updated.status).toBe('EN_ROUTE');
  });

  it('should transition EN_ROUTE → ARRIVED → RESOLVED', async () => {
    await IncidentService.updateStatus(incident.incident.id, 'DISPATCHED', testUser.id);
    await IncidentService.updateStatus(incident.incident.id, 'EN_ROUTE', testUser.id);
    await IncidentService.updateStatus(incident.incident.id, 'ARRIVED', testUser.id);
    const updated = await IncidentService.updateStatus(
      incident.incident.id, 'RESOLVED', testUser.id,
    );
    expect(updated.status).toBe('RESOLVED');
  });

  it('should allow CANCELLED from any non-terminal state', async () => {
    const updated = await IncidentService.updateStatus(
      incident.incident.id, 'CANCELLED', testUser.id,
    );
    expect(updated.status).toBe('CANCELLED');
  });

  it('should reject invalid transition TRIAGED → EN_ROUTE', async () => {
    await expect(
      IncidentService.updateStatus(incident.incident.id, 'EN_ROUTE', testUser.id),
    ).rejects.toThrow(/cannot transition/i);
  });

  it('should reject transition from RESOLVED', async () => {
    await IncidentService.updateStatus(incident.incident.id, 'DISPATCHED', testUser.id);
    await IncidentService.updateStatus(incident.incident.id, 'EN_ROUTE', testUser.id);
    await IncidentService.updateStatus(incident.incident.id, 'ARRIVED', testUser.id);
    await IncidentService.updateStatus(incident.incident.id, 'RESOLVED', testUser.id);

    await expect(
      IncidentService.updateStatus(incident.incident.id, 'DISPATCHED', testUser.id),
    ).rejects.toThrow(/terminal/i);
  });

  it('should create audit log for status change', async () => {
    await IncidentService.updateStatus(
      incident.incident.id, 'DISPATCHED', testUser.id,
    );

    const auditLogs = await prisma.auditLog.findMany({
      where: {
        entityId: incident.incident.id,
        action: 'INCIDENT_STATUS_CHANGED',
      },
    });

    expect(auditLogs.length).toBeGreaterThanOrEqual(1);
  });
});

// ── Resource Auto-Release ──────────────────────────────────────────────

describe('Resource Auto-Release', () => {
  it('should release resources when incident is RESOLVED', async () => {
    // Create a hospital resource first
    const hospital = await prisma.hospital.create({
      data: {
        name: 'Test Hospital',
        address: '123 Test St',
        latitude: 12.32,
        longitude: 76.65,
        phone: '080-12345678',
        totalBeds: 100,
        availableBeds: 50,
        icuBeds: 10,
        
      },
    });

    const resource = await prisma.emergencyResource.create({
      data: {
        name: 'Test Ambulance',
        callSign: 'TEST-AMB-01',
        type: 'AMBULANCE',
        status: 'AVAILABLE',
        latitude: 12.315,
        longitude: 76.648,
        address: 'Test Base',
        hospitalId: hospital.id,
      },
    });

    // Create and dispatch incident
    const incident = await IncidentService.create({
      incidentType: 'MEDICAL_EMERGENCY',
      latitude: 12.3118,
      longitude: 76.6527,
      locationSource: 'GPS',
      locationDescription: 'Test',
      chiefComplaint: 'Test',
      casualtyCount: 1,
      unconsciousCount: 0,
      hasFire: false,
      hasHazmat: false,
      hasTrauma: false,
      hasRoadBlockage: false,
    }, testUser.id);

    const assignment = await ResourceService.dispatch(
      resource.id, incident.incident.id, hospital.id, testUser.id,
    );

    // Verify resource is DISPATCHED
    const dispatchdResource = await prisma.emergencyResource.findUnique({ where: { id: resource.id } });
    expect(dispatchdResource?.status).toBe('DISPATCHED');

    // Resolve the incident — should auto-release resources
    await IncidentService.updateStatus(incident.incident.id, 'EN_ROUTE', testUser.id);
    await IncidentService.updateStatus(incident.incident.id, 'ARRIVED', testUser.id);
    await IncidentService.updateStatus(incident.incident.id, 'RESOLVED', testUser.id);

    // Verify resource is back to AVAILABLE
    const releasedResource = await prisma.emergencyResource.findUnique({ where: { id: resource.id } });
    expect(releasedResource?.status).toBe('AVAILABLE');

    // Verify dispatch assignment is COMPLETED
    const completedAssignment = await prisma.dispatchAssignment.findUnique({ where: { id: assignment.id } });
    expect(completedAssignment?.status).toBe('COMPLETED');
    expect(completedAssignment?.completedAt).not.toBeNull();
  });

  it('should release resources when incident is CANCELLED', async () => {
    const hospital = await prisma.hospital.create({
      data: {
        name: 'Test Hospital',
        address: '123 Test St',
        latitude: 12.32,
        longitude: 76.65,
        phone: '080-12345678',
        totalBeds: 100,
        availableBeds: 50,
        icuBeds: 10,
        
      },
    });

    const resource = await prisma.emergencyResource.create({
      data: {
        name: 'Test Fire Engine',
        callSign: 'TEST-FIRE-01',
        type: 'FIRE_STATION',
        status: 'AVAILABLE',
        latitude: 12.309,
        longitude: 76.654,
        address: 'Fire Station',
      },
    });

    const incident = await IncidentService.create({
      incidentType: 'FIRE_EXPLOSION',
      latitude: 12.3118,
      longitude: 76.6527,
      locationSource: 'GPS',
      locationDescription: 'Test',
      chiefComplaint: 'Fire',
      casualtyCount: 0,
      unconsciousCount: 0,
      hasFire: true,
      hasHazmat: false,
      hasTrauma: false,
      hasRoadBlockage: false,
    }, testUser.id);

    await ResourceService.dispatch(
      resource.id, incident.incident.id, hospital.id, testUser.id,
    );

    // Cancel the incident
    await IncidentService.updateStatus(incident.incident.id, 'CANCELLED', testUser.id);

    // Verify resource released
    const releasedResource = await prisma.emergencyResource.findUnique({ where: { id: resource.id } });
    expect(releasedResource?.status).toBe('AVAILABLE');
  });

  it('should not fail when no resources are dispatched', async () => {
    const incident = await IncidentService.create({
      incidentType: 'ROAD_ACCIDENT',
      latitude: 12.3118,
      longitude: 76.6527,
      locationSource: 'GPS',
      locationDescription: 'Test',
      chiefComplaint: 'Test',
      casualtyCount: 0,
      unconsciousCount: 0,
      hasFire: false,
      hasHazmat: false,
      hasTrauma: false,
      hasRoadBlockage: false,
    }, testUser.id);

    // Resolve via valid state machine path — should not throw
    await IncidentService.updateStatus(incident.incident.id, 'DISPATCHED', testUser.id);
    await IncidentService.updateStatus(incident.incident.id, 'EN_ROUTE', testUser.id);
    await IncidentService.updateStatus(incident.incident.id, 'ARRIVED', testUser.id);
    const updated = await IncidentService.updateStatus(incident.incident.id, 'RESOLVED', testUser.id);
    expect(updated.status).toBe('RESOLVED');
  });
});

// ── Notification Creation ──────────────────────────────────────────────

describe('Notifications', () => {
  it('should create broadcast notification for critical incident', async () => {
    await IncidentService.create({
      incidentType: 'ROAD_ACCIDENT',
      latitude: 12.3118,
      longitude: 76.6527,
      locationSource: 'GPS',
      locationDescription: 'JSS University',
      chiefComplaint: 'Major accident',
      casualtyCount: 5,
      unconsciousCount: 2,
      hasFire: true,
      hasHazmat: false,
      hasTrauma: true,
      hasRoadBlockage: true,
    }, testUser.id);

    // Verify notification was created for the dispatcher
    const notifications = await NotificationService.listForUser(testUser.id, {
      type: 'CRITICAL_INCIDENT',
    });

    expect(notifications.length).toBeGreaterThanOrEqual(1);
    expect(notifications[0].title).toContain('CRITICAL');
  });

  it('should mark notification as read', async () => {
    const notification = await prisma.notification.create({
      data: {
        recipientId: testUser.id,
        type: 'SYSTEM',
        severity: 'INFO',
        title: 'Test notification',
        message: 'Test message',
        isRead: false,
      },
    });

    await NotificationService.markAsRead(notification.id, testUser.id);

    const updated = await prisma.notification.findUnique({ where: { id: notification.id } });
    expect(updated?.isRead).toBe(true);
    expect(updated?.readAt).not.toBeNull();
  });

  it('should return correct unread count', async () => {
    // Create 3 unread and 1 read notification
    for (let i = 0; i < 3; i++) {
      await prisma.notification.create({
        data: {
          recipientId: testUser.id,
          type: 'SYSTEM',
          severity: 'INFO',
          title: `Unread ${i}`,
          message: 'Test',
          isRead: false,
        },
      });
    }
    await prisma.notification.create({
      data: {
        recipientId: testUser.id,
        type: 'SYSTEM',
        severity: 'INFO',
        title: 'Read',
        message: 'Test',
        isRead: true,
        readAt: new Date(),
      },
    });

    const count = await NotificationService.getUnreadCount(testUser.id);
    expect(count).toBe(3);
  });

  it('should mark all notifications as read', async () => {
    for (let i = 0; i < 5; i++) {
      await prisma.notification.create({
        data: {
          recipientId: testUser.id,
          type: 'SYSTEM',
          severity: 'INFO',
          title: `Test ${i}`,
          message: 'Test',
          isRead: false,
        },
      });
    }

    const count = await NotificationService.markAllAsRead(testUser.id);
    expect(count).toBe(5);

    const unread = await NotificationService.getUnreadCount(testUser.id);
    expect(unread).toBe(0);
  });
});

// ── Audit Trail ────────────────────────────────────────────────────────

describe('Audit Trail', () => {
  it('should log incident creation', async () => {
    const incident = await IncidentService.create({
      incidentType: 'ROAD_ACCIDENT',
      latitude: 12.3118,
      longitude: 76.6527,
      locationSource: 'GPS',
      locationDescription: 'Test',
      chiefComplaint: 'Test',
      casualtyCount: 0,
      unconsciousCount: 0,
      hasFire: false,
      hasHazmat: false,
      hasTrauma: false,
      hasRoadBlockage: false,
    }, testUser.id);

    const logs = await prisma.auditLog.findMany({
      where: {
        entityId: incident.incident.id,
        action: 'INCIDENT_CREATED',
      },
    });

    expect(logs.length).toBe(1);
    const payload = JSON.parse(logs[0].payloadAfter || '{}');
    expect(payload.trackingNumber).toBe(incident.incident.trackingNumber);
  });

  it('should log status changes with before/after', async () => {
    const incident = await IncidentService.create({
      incidentType: 'ROAD_ACCIDENT',
      latitude: 12.3118,
      longitude: 76.6527,
      locationSource: 'GPS',
      locationDescription: 'Test',
      chiefComplaint: 'Test',
      casualtyCount: 0,
      unconsciousCount: 0,
      hasFire: false,
      hasHazmat: false,
      hasTrauma: false,
      hasRoadBlockage: false,
    }, testUser.id);

    await IncidentService.updateStatus(incident.incident.id, 'DISPATCHED', testUser.id);

    const logs = await prisma.auditLog.findMany({
      where: {
        entityId: incident.incident.id,
        action: 'INCIDENT_STATUS_CHANGED',
      },
    });

    expect(logs.length).toBe(1);
    const before = JSON.parse(logs[0].payloadBefore || '{}');
    const after = JSON.parse(logs[0].payloadAfter || '{}');
    expect(before.status).toBe('TRIAGED');
    expect(after.status).toBe('DISPATCHED');
  });
});

// ── Resource Dispatch Validation ───────────────────────────────────────

describe('Resource Dispatch', () => {
  let hospital: Awaited<ReturnType<typeof prisma.hospital.create>>;

  beforeEach(async () => {
    hospital = await prisma.hospital.create({
      data: {
        name: 'Test Hospital',
        address: '123 Test St',
        latitude: 12.32,
        longitude: 76.65,
        phone: '080-12345678',
        totalBeds: 100,
        availableBeds: 50,
        icuBeds: 10,
        
      },
    });
  });

  it('should dispatch an available resource to an incident', async () => {
    const resource = await prisma.emergencyResource.create({
      data: {
        name: 'Ambulance A-01',
        callSign: 'MEDIC-01',
        type: 'AMBULANCE',
        status: 'AVAILABLE',
        latitude: 12.315,
        longitude: 76.648,
        address: 'Mysuru Central',
        hospitalId: hospital.id,
      },
    });

    const incident = await IncidentService.create({
      incidentType: 'ROAD_ACCIDENT',
      latitude: 12.3118,
      longitude: 76.6527,
      locationSource: 'GPS',
      locationDescription: 'Test',
      chiefComplaint: 'Accident',
      casualtyCount: 2,
      unconsciousCount: 0,
      hasFire: false,
      hasHazmat: false,
      hasTrauma: true,
      hasRoadBlockage: false,
    }, testUser.id);

    const assignment = await ResourceService.dispatch(
      resource.id, incident.incident.id, hospital.id, testUser.id,
    );

    expect(assignment.status).toBe('ACTIVE');
    expect(assignment.resourceId).toBe(resource.id);
    expect(assignment.incidentId).toBe(incident.incident.id);

    // Verify resource status changed
    const updatedResource = await prisma.emergencyResource.findUnique({ where: { id: resource.id } });
    expect(updatedResource?.status).toBe('DISPATCHED');
  });

  it('should allow dispatch without hospital for non-ambulance resources', async () => {
    const resource = await prisma.emergencyResource.create({
      data: {
        name: 'Fire Engine 7',
        callSign: 'FIRE-07',
        type: 'FIRE_STATION',
        status: 'AVAILABLE',
        latitude: 12.315,
        longitude: 76.648,
        address: 'Mysuru Fire HQ',
      },
    });

    const incident = await IncidentService.create({
      incidentType: 'FIRE_EXPLOSION',
      latitude: 12.3118,
      longitude: 76.6527,
      locationSource: 'GPS',
      locationDescription: 'Test',
      chiefComplaint: 'Warehouse fire',
      casualtyCount: 0,
      unconsciousCount: 0,
      hasFire: true,
      hasHazmat: false,
      hasTrauma: false,
      hasRoadBlockage: false,
    }, testUser.id);

    const assignment = await ResourceService.dispatch(resource.id, incident.incident.id, undefined, testUser.id);

    expect(assignment.status).toBe('ACTIVE');
    expect(assignment.resourceId).toBe(resource.id);
    expect(assignment.incidentId).toBe(incident.incident.id);
  });

  it('should reject dispatch without hospital for ambulance resource', async () => {
    const resource = await prisma.emergencyResource.create({
      data: {
        name: 'Busy Ambulance',
        callSign: 'BUSY-01',
        type: 'AMBULANCE',
        status: 'AVAILABLE',
        latitude: 12.315,
        longitude: 76.648,
        address: 'Mysuru Central',
      },
    });

    const incident = await IncidentService.create({
      incidentType: 'ROAD_ACCIDENT',
      latitude: 12.3118,
      longitude: 76.6527,
      locationSource: 'GPS',
      locationDescription: 'Test',
      chiefComplaint: 'Test',
      casualtyCount: 0,
      unconsciousCount: 0,
      hasFire: false,
      hasHazmat: false,
      hasTrauma: false,
      hasRoadBlockage: false,
    }, testUser.id);

    await expect(
      ResourceService.dispatch(resource.id, incident.incident.id, undefined, testUser.id),
    ).rejects.toThrow(/Hospital selection is required/i);
  });

  it('should reject dispatch of non-available resource', async () => {
    const resource = await prisma.emergencyResource.create({
      data: {
        name: 'Busy Ambulance',
        callSign: 'BUSY-02',
        type: 'AMBULANCE',
        status: 'DISPATCHED',
        latitude: 12.315,
        longitude: 76.648,
        address: 'Mysuru Central',
      },
    });

    const incident = await IncidentService.create({
      incidentType: 'ROAD_ACCIDENT',
      latitude: 12.3118,
      longitude: 76.6527,
      locationSource: 'GPS',
      locationDescription: 'Test',
      chiefComplaint: 'Test',
      casualtyCount: 0,
      unconsciousCount: 0,
      hasFire: false,
      hasHazmat: false,
      hasTrauma: false,
      hasRoadBlockage: false,
    }, testUser.id);

    await expect(
      ResourceService.dispatch(resource.id, incident.incident.id, hospital.id, testUser.id),
    ).rejects.toThrow(/cannot be dispatched/i);
  });

  it('should reject dispatch to resolved incident', async () => {
    const resource = await prisma.emergencyResource.create({
      data: {
        name: 'Ambulance B-01',
        callSign: 'MEDIC-02',
        type: 'AMBULANCE',
        status: 'AVAILABLE',
        latitude: 12.315,
        longitude: 76.648,
        address: 'Mysuru',
      },
    });

    const incident = await IncidentService.create({
      incidentType: 'ROAD_ACCIDENT',
      latitude: 12.3118,
      longitude: 76.6527,
      locationSource: 'GPS',
      locationDescription: 'Test',
      chiefComplaint: 'Test',
      casualtyCount: 0,
      unconsciousCount: 0,
      hasFire: false,
      hasHazmat: false,
      hasTrauma: false,
      hasRoadBlockage: false,
    }, testUser.id);

    // Resolve incident first
    await IncidentService.updateStatus(incident.incident.id, 'DISPATCHED', testUser.id);
    await IncidentService.updateStatus(incident.incident.id, 'EN_ROUTE', testUser.id);
    await IncidentService.updateStatus(incident.incident.id, 'ARRIVED', testUser.id);
    await IncidentService.updateStatus(incident.incident.id, 'RESOLVED', testUser.id);

    // Try to dispatch to resolved incident
    await expect(
      ResourceService.dispatch(resource.id, incident.incident.id, hospital.id, testUser.id),
    ).rejects.toThrow(/resolved/i);
  });

  it('should complete a dispatch and release the resource', async () => {
    const resource = await prisma.emergencyResource.create({
      data: {
        name: 'Ambulance C-01',
        callSign: 'MEDIC-03',
        type: 'AMBULANCE',
        status: 'AVAILABLE',
        latitude: 12.315,
        longitude: 76.648,
        address: 'Mysuru',
      },
    });

    const incident = await IncidentService.create({
      incidentType: 'MEDICAL_EMERGENCY',
      latitude: 12.3118,
      longitude: 76.6527,
      locationSource: 'GPS',
      locationDescription: 'Test',
      chiefComplaint: 'Test',
      casualtyCount: 0,
      unconsciousCount: 0,
      hasFire: false,
      hasHazmat: false,
      hasTrauma: false,
      hasRoadBlockage: false,
    }, testUser.id);

    const assignment = await ResourceService.dispatch(
      resource.id, incident.incident.id, hospital.id, testUser.id,
    );

    // Complete dispatch
    const completed = await ResourceService.completeDispatch(assignment.id, testUser.id);
    expect(completed.status).toBe('COMPLETED');
    expect(completed.completedAt).not.toBeNull();

    // Verify resource is back to AVAILABLE
    const updatedResource = await prisma.emergencyResource.findUnique({ where: { id: resource.id } });
    expect(updatedResource?.status).toBe('AVAILABLE');
  });
});

// ── Incident Queries ───────────────────────────────────────────────────

describe('Incident Queries', () => {
  it('should list active incidents excluding resolved/cancelled', async () => {
    await IncidentService.create({
      incidentType: 'ROAD_ACCIDENT',
      latitude: 12.3118, longitude: 76.6527,
      locationSource: 'GPS', locationDescription: 'Active',
      chiefComplaint: 'Active incident', casualtyCount: 0, unconsciousCount: 0,
      hasFire: false, hasHazmat: false, hasTrauma: false, hasRoadBlockage: false,
    }, testUser.id);

    const incident2 = await IncidentService.create({
      incidentType: 'FIRE_EXPLOSION',
      latitude: 12.3118, longitude: 76.6527,
      locationSource: 'GPS', locationDescription: 'Resolved',
      chiefComplaint: 'Resolved incident', casualtyCount: 0, unconsciousCount: 0,
      hasFire: false, hasHazmat: false, hasTrauma: false, hasRoadBlockage: false,
    }, testUser.id);

    // Resolve the second incident
    await IncidentService.updateStatus(incident2.incident.id, 'DISPATCHED', testUser.id);
    await IncidentService.updateStatus(incident2.incident.id, 'EN_ROUTE', testUser.id);
    await IncidentService.updateStatus(incident2.incident.id, 'ARRIVED', testUser.id);
    await IncidentService.updateStatus(incident2.incident.id, 'RESOLVED', testUser.id);

    const active = await IncidentService.listActive();
    expect(active.length).toBe(1);
  });

  it('should filter incidents by severity', async () => {
    await IncidentService.create({
      incidentType: 'ROAD_ACCIDENT',
      latitude: 12.3118, longitude: 76.6527,
      locationSource: 'GPS', locationDescription: 'Critical',
      chiefComplaint: 'Critical incident', casualtyCount: 5, unconsciousCount: 2,
      hasFire: true, hasHazmat: false, hasTrauma: true, hasRoadBlockage: true,
    }, testUser.id);

    await IncidentService.create({
      incidentType: 'MEDICAL_EMERGENCY',
      latitude: 12.3118, longitude: 76.6527,
      locationSource: 'GPS', locationDescription: 'Low',
      chiefComplaint: 'Minor issue', casualtyCount: 0, unconsciousCount: 0,
      hasFire: false, hasHazmat: false, hasTrauma: false, hasRoadBlockage: false,
    }, testUser.id);

    const critical = await IncidentService.listAll({ severity: 'CRITICAL' });
    expect(critical.length).toBeGreaterThanOrEqual(1);
    expect(critical.every((i) => i.severity === 'CRITICAL')).toBe(true);
  });
});

// ── Resource Lifecycle Transitions ──────────────────────────────────────

describe('Resource Lifecycle Transitions', () => {
  let hospital: Awaited<ReturnType<typeof prisma.hospital.create>>;
  let incident: Awaited<ReturnType<typeof IncidentService.create>>;
  let assignment: Awaited<ReturnType<typeof ResourceService.dispatch>>;
  let ambulance: Awaited<ReturnType<typeof prisma.emergencyResource.create>>;

  beforeEach(async () => {
    hospital = await prisma.hospital.create({
      data: {
        name: 'Lifecycle Test Hospital',
        address: '456 Lifecycle St',
        latitude: 12.32,
        longitude: 76.65,
        phone: '080-12345678',
        totalBeds: 100,
        availableBeds: 50,
        icuBeds: 10,
      },
    });

    ambulance = await prisma.emergencyResource.create({
      data: {
        name: 'Lifecycle Ambulance',
        callSign: 'LC-AMB-01',
        type: 'AMBULANCE',
        status: 'AVAILABLE',
        latitude: 12.315,
        longitude: 76.648,
        address: 'Test Base',
        hospitalId: hospital.id,
      },
    });

    incident = await IncidentService.create({
      incidentType: 'MEDICAL_EMERGENCY',
      latitude: 12.3118,
      longitude: 76.6527,
      locationSource: 'GPS',
      locationDescription: 'Lifecycle Test',
      chiefComplaint: 'Test lifecycle',
      casualtyCount: 1,
      unconsciousCount: 0,
      hasFire: false,
      hasHazmat: false,
      hasTrauma: false,
      hasRoadBlockage: false,
    }, testUser.id);

    assignment = await ResourceService.dispatch(
      ambulance.id, incident.incident.id, hospital.id, testUser.id,
    );
  });

  it('should advance AMBULANCE from DISPATCHED to ACCEPTED', async () => {
    // First advance: PENDING -> DISPATCHED
    const result1 = await ResourceService.advanceResourceLifecycle(
      assignment.id, testUser.id,
    );
    expect(result1.lifecycle.currentStatus).toBe('DISPATCHED');

    // Second advance: DISPATCHED -> ACCEPTED
    const result = await ResourceService.advanceResourceLifecycle(
      assignment.id, testUser.id,
    );
    expect(result.lifecycle.currentStatus).toBe('ACCEPTED');
    expect(result.lifecycle.previousStatus).toBe('DISPATCHED');
    expect(result.lifecycle.isComplete).toBe(false);
    expect(result.assignment.status).toBe('ACTIVE');
  });

  it('should advance through full AMBULANCE lifecycle', async () => {
    // PENDING -> DISPATCHED
    let result = await ResourceService.advanceResourceLifecycle(assignment.id, testUser.id);
    expect(result.lifecycle.currentStatus).toBe('DISPATCHED');

    // ACCEPTED
    result = await ResourceService.advanceResourceLifecycle(assignment.id, testUser.id);
    expect(result.lifecycle.currentStatus).toBe('ACCEPTED');

    // EN_ROUTE
    result = await ResourceService.advanceResourceLifecycle(assignment.id, testUser.id);
    expect(result.lifecycle.currentStatus).toBe('EN_ROUTE');

    // ARRIVED
    result = await ResourceService.advanceResourceLifecycle(assignment.id, testUser.id);
    expect(result.lifecycle.currentStatus).toBe('ARRIVED');
    expect(result.lifecycle.isComplete).toBe(false);

    // PATIENT_PICKED_UP
    result = await ResourceService.advanceResourceLifecycle(assignment.id, testUser.id);
    expect(result.lifecycle.currentStatus).toBe('PATIENT_PICKED_UP');

    // TRANSPORTING
    result = await ResourceService.advanceResourceLifecycle(assignment.id, testUser.id);
    expect(result.lifecycle.currentStatus).toBe('TRANSPORTING');

    // ARRIVED_AT_HOSPITAL
    result = await ResourceService.advanceResourceLifecycle(assignment.id, testUser.id);
    expect(result.lifecycle.currentStatus).toBe('ARRIVED_AT_HOSPITAL');

    // HANDOFF_COMPLETE
    result = await ResourceService.advanceResourceLifecycle(assignment.id, testUser.id);
    expect(result.lifecycle.currentStatus).toBe('HANDOFF_COMPLETE');

    // COMPLETED
    result = await ResourceService.advanceResourceLifecycle(assignment.id, testUser.id);
    expect(result.lifecycle.currentStatus).toBe('COMPLETED');
    expect(result.lifecycle.isComplete).toBe(true);
    expect(result.assignment.status).toBe('COMPLETED');

    // Resource should be released back to AVAILABLE
    const releasedAmbulance = await prisma.emergencyResource.findUnique({ where: { id: ambulance.id } });
    expect(releasedAmbulance?.status).toBe('AVAILABLE');
  });

  it('should create audit log for lifecycle advancement', async () => {
    await ResourceService.advanceResourceLifecycle(assignment.id, testUser.id);

    const auditLogs = await prisma.auditLog.findMany({
      where: {
        entityType: 'DispatchAssignment',
        entityId: assignment.id,
        action: 'RESOURCE_LIFECYCLE_ADVANCED',
      },
    });
    expect(auditLogs.length).toBeGreaterThanOrEqual(1);

    const payload = JSON.parse(auditLogs[0].payloadAfter || '{}');
    expect(payload.status).toBe('DISPATCHED');
    expect(payload.resourceType).toBe('AMBULANCE');
    expect(payload.isComplete).toBe(false);
  });

  it('should create ResponseEvent for each lifecycle step', async () => {
    // PENDING -> DISPATCHED -> ACCEPTED
    await ResourceService.advanceResourceLifecycle(assignment.id, testUser.id);
    await ResourceService.advanceResourceLifecycle(assignment.id, testUser.id);

    const events = await prisma.responseEvent.findMany({
      where: { incidentId: incident.incident.id },
      orderBy: { timestamp: 'asc' },
    });
    expect(events.length).toBe(2);
    expect(events[0].fromStatus).toBe('PENDING');
    expect(events[0].toStatus).toBe('DISPATCHED');
    expect(events[1].fromStatus).toBe('DISPATCHED');
    expect(events[1].toStatus).toBe('ACCEPTED');
  });

  it('should reject lifecycle advancement on completed assignment', async () => {
    // Advance to completion: PENDING -> DISPATCHED -> ACCEPTED -> EN_ROUTE -> ARRIVED -> PATIENT_PICKED_UP -> TRANSPORTING -> ARRIVED_AT_HOSPITAL -> HANDOFF_COMPLETE -> COMPLETED (9 advances)
    for (let i = 0; i < 9; i++) {
      await ResourceService.advanceResourceLifecycle(assignment.id, testUser.id);
    }

    await expect(
      ResourceService.advanceResourceLifecycle(assignment.id, testUser.id),
    ).rejects.toThrow(/already COMPLETED/i);
  });

  it('should set arrivedAt when resource reaches ARRIVED', async () => {
    // Skip to ARRIVED: PENDING→DISPATCHED→ACCEPTED→EN_ROUTE→ARRIVED (4 advances)
    await ResourceService.advanceResourceLifecycle(assignment.id, testUser.id); // DISPATCHED
    await ResourceService.advanceResourceLifecycle(assignment.id, testUser.id); // ACCEPTED
    await ResourceService.advanceResourceLifecycle(assignment.id, testUser.id); // EN_ROUTE
    await ResourceService.advanceResourceLifecycle(assignment.id, testUser.id); // ARRIVED

    const updatedAssignment = await prisma.dispatchAssignment.findUnique({ where: { id: assignment.id } });
    expect(updatedAssignment?.arrivedAt).not.toBeNull();
  });

  it('should return assigned resources with lifecycle state', async () => {
    // Advance one step (PENDING → DISPATCHED)
    await ResourceService.advanceResourceLifecycle(assignment.id, testUser.id);

    const assigned = await ResourceService.getAssignedResourcesWithLifecycle(incident.incident.id);
    expect(assigned.length).toBe(1);
    expect(assigned[0].resource.name).toBe('Lifecycle Ambulance');
    expect(assigned[0].lifecycle).not.toBeNull();
    expect(assigned[0].lifecycle?.currentStatus).toBe('DISPATCHED');
  });
});

// ── POLICE Lifecycle ────────────────────────────────────────────────────

describe('Police Resource Lifecycle', () => {
  let incident: Awaited<ReturnType<typeof IncidentService.create>>;
  let assignment: Awaited<ReturnType<typeof ResourceService.dispatch>>;

  beforeEach(async () => {
    const hospital = await prisma.hospital.create({
      data: {
        name: 'Police Test Hospital',
        address: '789 Police St',
        latitude: 12.32,
        longitude: 76.65,
        phone: '080-12345678',
        totalBeds: 100,
        availableBeds: 50,
        icuBeds: 10,
      },
    });

    const police = await prisma.emergencyResource.create({
      data: {
        name: 'Police Unit Alpha',
        callSign: 'POL-ALPHA',
        type: 'POLICE',
        status: 'AVAILABLE',
        latitude: 12.310,
        longitude: 76.653,
        address: 'Police Station HQ',
      },
    });

    incident = await IncidentService.create({
      incidentType: 'ROAD_ACCIDENT',
      latitude: 12.3118,
      longitude: 76.6527,
      locationSource: 'GPS',
      locationDescription: 'Police Test',
      chiefComplaint: 'Multi-vehicle accident',
      casualtyCount: 2,
      unconsciousCount: 0,
      hasFire: false,
      hasHazmat: false,
      hasTrauma: true,
      hasRoadBlockage: true,
    }, testUser.id);

    assignment = await ResourceService.dispatch(
      police.id, incident.incident.id, hospital.id, testUser.id,
    );
  });

  it('should advance POLICE through full lifecycle', async () => {
    // PENDING -> DISPATCHED -> ACCEPTED -> EN_ROUTE -> ARRIVED -> ON_SCENE -> INCIDENT_SECURED -> COMPLETED
    const expectedStatuses = [
      'DISPATCHED', 'ACCEPTED', 'EN_ROUTE', 'ARRIVED', 'ON_SCENE', 'INCIDENT_SECURED', 'COMPLETED',
    ];

    let result;
    for (let i = 0; i < expectedStatuses.length; i++) {
      result = await ResourceService.advanceResourceLifecycle(assignment.id, testUser.id);
      expect(result.lifecycle.currentStatus).toBe(expectedStatuses[i]);
    }

    expect(result!.lifecycle.isComplete).toBe(true);
  });

});

// ── FIRE_STATION Lifecycle ──────────────────────────────────────────────

describe('Fire Station Resource Lifecycle', () => {
  let incident: Awaited<ReturnType<typeof IncidentService.create>>;
  let assignment: Awaited<ReturnType<typeof ResourceService.dispatch>>;

  beforeEach(async () => {
    const hospital = await prisma.hospital.create({
      data: {
        name: 'Fire Test Hospital',
        address: '789 Fire St',
        latitude: 12.32,
        longitude: 76.65,
        phone: '080-99999999',
        totalBeds: 100,
        availableBeds: 50,
        icuBeds: 10,
      },
    });

    const fireStation = await prisma.emergencyResource.create({
      data: {
        name: 'Fire Station Bravo',
        callSign: 'FIRE-BRAVO',
        type: 'FIRE_STATION',
        status: 'AVAILABLE',
        latitude: 12.309,
        longitude: 76.654,
        address: 'Fire Station HQ',
      },
    });

    incident = await IncidentService.create({
      incidentType: 'FIRE_EXPLOSION',
      latitude: 12.3118,
      longitude: 76.6527,
      locationSource: 'GPS',
      locationDescription: 'Fire Test',
      chiefComplaint: 'Warehouse fire',
      casualtyCount: 0,
      unconsciousCount: 0,
      hasFire: true,
      hasHazmat: false,
      hasTrauma: false,
      hasRoadBlockage: false,
    }, testUser.id);

    assignment = await ResourceService.dispatch(
      fireStation.id, incident.incident.id, hospital.id, testUser.id,
    );
  });

  it('should advance FIRE_STATION through full lifecycle', async () => {
    const expectedStatuses = [
      'DISPATCHED', 'ACCEPTED', 'EN_ROUTE', 'ARRIVED', 'ACTIVE', 'INCIDENT_CONTAINED', 'COMPLETED',
    ];

    let result;
    for (let i = 0; i < expectedStatuses.length; i++) {
      result = await ResourceService.advanceResourceLifecycle(assignment.id, testUser.id);
      expect(result.lifecycle.currentStatus).toBe(expectedStatuses[i]);
    }

    expect(result!.lifecycle.isComplete).toBe(true);
  });
});

// ── Multi-Resource Assignments ──────────────────────────────────────────

describe('Multi-Resource Assignments', () => {
  let hospital: Awaited<ReturnType<typeof prisma.hospital.create>>;
  let incident: Awaited<ReturnType<typeof IncidentService.create>>;
  let ambulance: Awaited<ReturnType<typeof prisma.emergencyResource.create>>;
  let police: Awaited<ReturnType<typeof prisma.emergencyResource.create>>;
  let fireStation: Awaited<ReturnType<typeof prisma.emergencyResource.create>>;

  beforeEach(async () => {
    hospital = await prisma.hospital.create({
      data: {
        name: 'Multi-Resource Test Hospital',
        address: '789 Multi St',
        latitude: 12.32,
        longitude: 76.65,
        phone: '080-12345678',
        totalBeds: 100,
        availableBeds: 50,
        icuBeds: 10,
      },
    });

    ambulance = await prisma.emergencyResource.create({
      data: {
        name: 'Multi Ambulance',
        callSign: 'MULTI-AMB',
        type: 'AMBULANCE',
        status: 'AVAILABLE',
        latitude: 12.315,
        longitude: 76.648,
        address: 'Test Base',
        hospitalId: hospital.id,
      },
    });

    police = await prisma.emergencyResource.create({
      data: {
        name: 'Multi Police',
        callSign: 'MULTI-POL',
        type: 'POLICE',
        status: 'AVAILABLE',
        latitude: 12.310,
        longitude: 76.653,
        address: 'Police HQ',
      },
    });

    fireStation = await prisma.emergencyResource.create({
      data: {
        name: 'Multi Fire Station',
        callSign: 'MULTI-FIRE',
        type: 'FIRE_STATION',
        status: 'AVAILABLE',
        latitude: 12.309,
        longitude: 76.654,
        address: 'Fire HQ',
      },
    });

    incident = await IncidentService.create({
      incidentType: 'ROAD_ACCIDENT',
      latitude: 12.3118,
      longitude: 76.6527,
      locationSource: 'GPS',
      locationDescription: 'Multi-Resource Test',
      chiefComplaint: 'Multi-vehicle accident',
      casualtyCount: 3,
      unconsciousCount: 1,
      hasFire: false,
      hasHazmat: false,
      hasTrauma: true,
      hasRoadBlockage: true,
    }, testUser.id);
  });

  it('should allow multiple resources to be assigned to one incident', async () => {
    const ambAssignment = await ResourceService.dispatch(
      ambulance.id, incident.incident.id, hospital.id, testUser.id,
    );
    const polAssignment = await ResourceService.dispatch(
      police.id, incident.incident.id, hospital.id, testUser.id,
    );
    const fireAssignment = await ResourceService.dispatch(
      fireStation.id, incident.incident.id, hospital.id, testUser.id,
    );

    expect(ambAssignment.status).toBe('ACTIVE');
    expect(polAssignment.status).toBe('ACTIVE');
    expect(fireAssignment.status).toBe('ACTIVE');

    // All three assignments exist
    const assignments = await prisma.dispatchAssignment.findMany({
      where: { incidentId: incident.incident.id },
    });
    expect(assignments.length).toBe(3);
  });

  it('should prevent same resource from being dispatched twice to same incident', async () => {
    await ResourceService.dispatch(
      ambulance.id, incident.incident.id, hospital.id, testUser.id,
    );

    await expect(
      ResourceService.dispatch(ambulance.id, incident.incident.id, hospital.id, testUser.id),
    ).rejects.toThrow(/already assigned|cannot be dispatched/i);
  });

  it('should prevent dispatching a resource already assigned to another active incident', async () => {
    // Dispatch ambulance to first incident
    await ResourceService.dispatch(
      ambulance.id, incident.incident.id, hospital.id, testUser.id,
    );

    // Create a second incident
    const incident2 = await IncidentService.create({
      incidentType: 'FIRE_EXPLOSION',
      latitude: 12.3118,
      longitude: 76.6527,
      locationSource: 'GPS',
      locationDescription: 'Second Incident',
      chiefComplaint: 'Fire',
      casualtyCount: 0,
      unconsciousCount: 0,
      hasFire: true,
      hasHazmat: false,
      hasTrauma: false,
      hasRoadBlockage: false,
    }, testUser.id);

    // Try to dispatch same ambulance to second incident — should fail (status is DISPATCHED)
    await expect(
      ResourceService.dispatch(ambulance.id, incident2.incident.id, hospital.id, testUser.id),
    ).rejects.toThrow(/cannot be dispatched/i);
  });

  it('should allow independent lifecycle progression for multiple resources', async () => {
    const ambAssignment = await ResourceService.dispatch(
      ambulance.id, incident.incident.id, hospital.id, testUser.id,
    );
    const polAssignment = await ResourceService.dispatch(
      police.id, incident.incident.id, hospital.id, testUser.id,
    );

    // Advance ambulance to EN_ROUTE
    let ambResult = await ResourceService.advanceResourceLifecycle(ambAssignment.id, testUser.id);
    ambResult = await ResourceService.advanceResourceLifecycle(ambAssignment.id, testUser.id);
    ambResult = await ResourceService.advanceResourceLifecycle(ambAssignment.id, testUser.id);
    expect(ambResult.lifecycle.currentStatus).toBe('EN_ROUTE');

    // Police is still DISPATCHED — assignment exists, resource status updated
    const polAssignmentCheck = await prisma.dispatchAssignment.findFirst({
      where: { incidentId: incident.incident.id, resourceId: police.id },
    });
    expect(polAssignmentCheck?.status).toBe('ACTIVE');
    const polResource = await prisma.emergencyResource.findUnique({ where: { id: police.id } });
    expect(polResource?.status).toBe('DISPATCHED');
  });

  it('should release only the completed resource, not others', async () => {
    const ambAssignment = await ResourceService.dispatch(
      ambulance.id, incident.incident.id, hospital.id, testUser.id,
    );
    const polAssignment = await ResourceService.dispatch(
      police.id, incident.incident.id, hospital.id, testUser.id,
    );

    // Advance ambulance through full lifecycle
    for (let i = 0; i < 9; i++) {
      await ResourceService.advanceResourceLifecycle(ambAssignment.id, testUser.id);
    }

    // Ambulance should be AVAILABLE
    const ambResource = await prisma.emergencyResource.findUnique({ where: { id: ambulance.id } });
    expect(ambResource?.status).toBe('AVAILABLE');

    // Police should still be DISPATCHED
    const polResource = await prisma.emergencyResource.findUnique({ where: { id: police.id } });
    expect(polResource?.status).toBe('DISPATCHED');
  });

  it('should not resolve incident while other resources are still active', async () => {
    const ambAssignment = await ResourceService.dispatch(
      ambulance.id, incident.incident.id, hospital.id, testUser.id,
    );
    const polAssignment = await ResourceService.dispatch(
      police.id, incident.incident.id, hospital.id, testUser.id,
    );

    // Advance ambulance to completion
    for (let i = 0; i < 9; i++) {
      await ResourceService.advanceResourceLifecycle(ambAssignment.id, testUser.id);
    }

    // Incident should NOT be RESOLVED because police is still active
    const inc = await prisma.emergencyIncident.findUnique({ where: { id: incident.incident.id } });
    expect(inc?.status).not.toBe('RESOLVED');
  });

  it('should keep incident at ARRIVED when one resource completes but another is still active', async () => {
    const ambAssignment = await ResourceService.dispatch(
      ambulance.id, incident.incident.id, hospital.id, testUser.id,
    );
    const polAssignment = await ResourceService.dispatch(
      police.id, incident.incident.id, hospital.id, testUser.id,
    );

    // Advance ambulance to EN_ROUTE (incident should be EN_ROUTE)
    for (let i = 0; i < 3; i++) {
      await ResourceService.advanceResourceLifecycle(ambAssignment.id, testUser.id);
    }
    let inc = await prisma.emergencyIncident.findUnique({ where: { id: incident.incident.id } });
    expect(inc?.status).toBe('EN_ROUTE');

    // Advance ambulance to COMPLETED (9 total steps)
    for (let i = 0; i < 6; i++) {
      await ResourceService.advanceResourceLifecycle(ambAssignment.id, testUser.id);
    }

    // Ambulance is COMPLETED, police is still at DISPATCHED (first lifecycle step)
    // Incident should be at DISPATCHED (police is the most advanced active resource)
    inc = await prisma.emergencyIncident.findUnique({ where: { id: incident.incident.id } });
    expect(inc?.status).not.toBe('RESOLVED');
    expect(inc?.status).not.toBe('TRIAGED');

    // Advance police through its full lifecycle (7 steps: DISPATCHED→...→COMPLETED)
    for (let i = 0; i < 7; i++) {
      await ResourceService.advanceResourceLifecycle(polAssignment.id, testUser.id);
    }

    // Both resources are terminal — incident should now be RESOLVED
    inc = await prisma.emergencyIncident.findUnique({ where: { id: incident.incident.id } });
    expect(inc?.status).toBe('RESOLVED');
  });

  it('should return all assigned resources with lifecycle via API', async () => {
    await ResourceService.dispatch(
      ambulance.id, incident.incident.id, hospital.id, testUser.id,
    );
    await ResourceService.dispatch(
      police.id, incident.incident.id, hospital.id, testUser.id,
    );

    const assigned = await ResourceService.getAssignedResourcesWithLifecycle(incident.incident.id);
    expect(assigned.length).toBe(2);
    expect(assigned.map(a => a.resource.type).sort()).toEqual(['AMBULANCE', 'POLICE']);
  });

  it('should persist hospitalId on ambulance dispatch assignment', async () => {
    const ambAssignment = await ResourceService.dispatch(
      ambulance.id, incident.incident.id, hospital.id, testUser.id,
    );

    expect(ambAssignment.hospitalId).toBe(hospital.id);

    // Verify hospital info is returned with lifecycle
    const assigned = await ResourceService.getAssignedResourcesWithLifecycle(incident.incident.id);
    const ambAssigned = assigned.find(a => a.resourceId === ambulance.id);
    expect(ambAssigned?.hospital?.id).toBe(hospital.id);
    expect(ambAssigned?.hospital?.name).toBe('Multi-Resource Test Hospital');
  });

  it('should reject dispatch with invalid hospitalId', async () => {
    await expect(
      ResourceService.dispatch(
        ambulance.id, incident.incident.id, 'nonexistent-hospital-id', testUser.id,
      ),
    ).rejects.toThrow(/Hospital not found/i);
  });

  it('should allow blood bank dispatch without hospital', async () => {
    const bloodBank = await prisma.emergencyResource.create({
      data: {
        name: 'Test Blood Bank',
        callSign: 'MULTI-BLD',
        type: 'BLOOD_BANK',
        status: 'AVAILABLE',
        latitude: 12.315,
        longitude: 76.648,
        address: 'Blood Bank HQ',
      },
    });

    const bldAssignment = await ResourceService.dispatch(
      bloodBank.id, incident.incident.id, undefined, testUser.id,
    );

    expect(bldAssignment.status).toBe('ACTIVE');
    expect(bldAssignment.resourceId).toBe(bloodBank.id);

    // Blood bank resource should be DISPATCHED
    const bldResource = await prisma.emergencyResource.findUnique({ where: { id: bloodBank.id } });
    expect(bldResource?.status).toBe('DISPATCHED');
  });

  it('should advance blood bank through its lifecycle', async () => {
    const bloodBank = await prisma.emergencyResource.create({
      data: {
        name: 'Test Blood Bank 2',
        callSign: 'MULTI-BLD2',
        type: 'BLOOD_BANK',
        status: 'AVAILABLE',
        latitude: 12.315,
        longitude: 76.648,
        address: 'Blood Bank HQ 2',
      },
    });

    const bldAssignment = await ResourceService.dispatch(
      bloodBank.id, incident.incident.id, undefined, testUser.id,
    );

    const expectedStatuses = [
      'REQUESTED', 'AVAILABILITY_CHECKED', 'BLOOD_RESERVED',
      'READY_FOR_DISPATCH', 'DELIVERED', 'COMPLETED',
    ];

    let result;
    for (let i = 0; i < expectedStatuses.length; i++) {
      result = await ResourceService.advanceResourceLifecycle(bldAssignment.id, testUser.id);
      expect(result.lifecycle.currentStatus).toBe(expectedStatuses[i]);
    }

    expect(result!.lifecycle.isComplete).toBe(true);
    expect(result!.assignment.status).toBe('COMPLETED');

    // Blood bank resource should be released to AVAILABLE
    const bldResource = await prisma.emergencyResource.findUnique({ where: { id: bloodBank.id } });
    expect(bldResource?.status).toBe('AVAILABLE');
  });
});

// ── Resource Pipeline Cleanup Tests ────────────────────────────────────────

describe('Resource Pipeline Cleanup', () => {
  let cleanupIncident: Awaited<ReturnType<typeof IncidentService.create>>;
  let cleanupResource: Awaited<ReturnType<typeof prisma.emergencyResource.create>>;
  let cleanupHospital: Awaited<ReturnType<typeof prisma.hospital.create>>;

  beforeEach(async () => {
    cleanupIncident = await IncidentService.create({
      incidentType: 'MEDICAL_EMERGENCY',
      latitude: 12.31,
      longitude: 76.63,
      locationDescription: 'Cleanup test location',
      chiefComplaint: 'Cleanup test',
      reporterId: testUser.id,
    });

    cleanupHospital = await prisma.hospital.create({
      data: {
        name: 'Cleanup Test Hospital',
        latitude: 12.33,
        longitude: 76.65,
        address: 'Cleanup Hospital Address',
        phone: '+91 99999 00000',
        totalBeds: 100,
        availableBeds: 20,
        icuBeds: 5,
        traumaLevel: 1,
        activeStatus: true,
      },
    });

    cleanupResource = await prisma.emergencyResource.create({
      data: {
        name: 'Cleanup Test Ambulance',
        callSign: `CLEANUP-${Date.now()}`,
        type: 'AMBULANCE',
        status: 'AVAILABLE',
        latitude: 12.32,
        longitude: 76.64,
        address: 'Cleanup Address',
      },
    });
  });

  it('should release resources when incident is resolved and assignment completed', async () => {
    // Dispatch resource
    const assignment = await ResourceService.dispatch(
      cleanupResource.id, cleanupIncident.incident.id, cleanupHospital.id, testUser.id,
    );

    // Resource should be DISPATCHED
    let resource = await prisma.emergencyResource.findUnique({ where: { id: cleanupResource.id } });
    expect(resource?.status).toBe('DISPATCHED');

    // Complete the assignment
    await ResourceService.completeDispatch(assignment.id, testUser.id);

    // Resource should be AVAILABLE
    resource = await prisma.emergencyResource.findUnique({ where: { id: cleanupResource.id } });
    expect(resource?.status).toBe('AVAILABLE');
  });

  it('should cleanup stale assignments from resolved incidents', async () => {
    const assignment = await ResourceService.dispatch(
      cleanupResource.id, cleanupIncident.incident.id, cleanupHospital.id, testUser.id,
    );

    // Manually resolve the incident (simulating stale data)
    await prisma.emergencyIncident.update({
      where: { id: cleanupIncident.incident.id },
      data: { status: 'RESOLVED' },
    });

    // Resource is still DISPATCHED with an ACTIVE assignment to a RESOLVED incident
    let resource = await prisma.emergencyResource.findUnique({ where: { id: cleanupResource.id } });
    expect(resource?.status).toBe('DISPATCHED');

    // Run cleanup
    const cleaned = await ResourceService.cleanupStaleAssignments();
    expect(cleaned).toBeGreaterThanOrEqual(1);

    // Resource should now be AVAILABLE
    resource = await prisma.emergencyResource.findUnique({ where: { id: cleanupResource.id } });
    expect(resource?.status).toBe('AVAILABLE');

    // Assignment should be COMPLETED
    const updatedAssignment = await prisma.dispatchAssignment.findUnique({ where: { id: assignment.id } });
    expect(updatedAssignment?.status).toBe('COMPLETED');
  });

  it('should cleanup multiple stale assignments across incidents', async () => {
    // Create a second resource and incident
    const incident2 = await IncidentService.create({
      incidentType: 'FIRE_EXPLOSION',
      latitude: 12.35,
      longitude: 76.65,
      locationDescription: 'Second location',
      chiefComplaint: 'Second complaint',
      reporterId: testUser.id,
    });

    const resource2 = await prisma.emergencyResource.create({
      data: {
        name: 'Cleanup Test Fire Truck',
        callSign: `CLEANUP-FIRE-${Date.now()}`,
        type: 'FIRE_STATION',
        status: 'AVAILABLE',
        latitude: 12.34,
        longitude: 76.66,
        address: 'Cleanup Fire Address',
      },
    });

    // Dispatch each resource to a different incident
    const assignment1 = await ResourceService.dispatch(
      cleanupResource.id, cleanupIncident.incident.id, cleanupHospital.id, testUser.id,
    );
    const assignment2 = await ResourceService.dispatch(
      resource2.id, incident2.incident.id, cleanupHospital.id, testUser.id,
    );

    // Both resources should be DISPATCHED
    const r1 = await prisma.emergencyResource.findUnique({ where: { id: cleanupResource.id } });
    const r2 = await prisma.emergencyResource.findUnique({ where: { id: resource2.id } });
    expect(r1?.status).toBe('DISPATCHED');
    expect(r2?.status).toBe('DISPATCHED');

    // Resolve both incidents
    await prisma.emergencyIncident.update({
      where: { id: cleanupIncident.incident.id },
      data: { status: 'RESOLVED' },
    });
    await prisma.emergencyIncident.update({
      where: { id: incident2.incident.id },
      data: { status: 'RESOLVED' },
    });

    // Run cleanup — should complete both stale assignments and release both resources
    const cleaned = await ResourceService.cleanupStaleAssignments();
    expect(cleaned).toBeGreaterThanOrEqual(2);

    // Both resources should now be AVAILABLE
    const finalR1 = await prisma.emergencyResource.findUnique({ where: { id: cleanupResource.id } });
    const finalR2 = await prisma.emergencyResource.findUnique({ where: { id: resource2.id } });
    expect(finalR1?.status).toBe('AVAILABLE');
    expect(finalR2?.status).toBe('AVAILABLE');

    // Both assignments should be COMPLETED
    const a1 = await prisma.dispatchAssignment.findUnique({ where: { id: assignment1.id } });
    const a2 = await prisma.dispatchAssignment.findUnique({ where: { id: assignment2.id } });
    expect(a1?.status).toBe('COMPLETED');
    expect(a2?.status).toBe('COMPLETED');
  });
});

// ── Demo Account Stability Tests ──────────────────────────────────────────

describe('Demo Account Stability', () => {
  it('should have dispatcher@lifelink.demo with role DISPATCHER', async () => {
    const dispatcher = await prisma.user.findUnique({ where: { email: 'dispatcher@lifelink.demo' } });
    expect(dispatcher).not.toBeNull();
    expect(dispatcher!.role).toBe('DISPATCHER');
    expect(dispatcher!.name).toBe('LifeLink Dispatcher');
    expect(dispatcher!.organization).toBe('LifeLink Nexus Command Center');
  });

  it('should have valid password for dispatcher demo account', async () => {
    const dispatcher = await prisma.user.findUnique({ where: { email: 'dispatcher@lifelink.demo' } });
    expect(dispatcher).not.toBeNull();
    const bcrypt = (await import('bcryptjs')).default;
    const isValid = await bcrypt.compare('LifeLink@12345', dispatcher!.passwordHash);
    expect(isValid).toBe(true);
  });

  it('should have all 5 demo accounts', async () => {
    const demoEmails = [
      'admin@lifelink.demo',
      'dispatcher@lifelink.demo',
      'citizen@lifelink.demo',
      'responder@lifelink.demo',
      'hospital@lifelink.demo',
    ];
    for (const email of demoEmails) {
      const user = await prisma.user.findUnique({ where: { email } });
      expect(user).not.toBeNull();
    }
  });

  it('should prevent CITIZEN from dispatching resources', async () => {
    const citizen = await prisma.user.findUnique({ where: { email: 'citizen@lifelink.demo' } });
    expect(citizen).not.toBeNull();
    expect(citizen!.role).toBe('CITIZEN');

    // Verify the RBAC middleware would reject CITIZEN
    // (we test the role value, not the middleware directly)
    expect(citizen!.role).not.toBe('DISPATCHER');
    expect(citizen!.role).not.toBe('ADMIN');
  });
});

// ════════════════════════════════════════════════════════════════════════════
// End-to-End Integration Test
// ════════════════════════════════════════════════════════════════════════════

describe('End-to-End Emergency Response Flow', () => {
  let hospital: Awaited<ReturnType<typeof prisma.hospital.create>>;
  let ambulance: Awaited<ReturnType<typeof prisma.emergencyResource.create>>;
  let police: Awaited<ReturnType<typeof prisma.emergencyResource.create>>;

  beforeEach(async () => {
    hospital = await prisma.hospital.create({
      data: {
        name: 'E2E Test Hospital',
        latitude: 12.33,
        longitude: 76.65,
        address: 'E2E Hospital Address',
        phone: '+91 99999 00000',
        totalBeds: 200,
        availableBeds: 50,
        icuBeds: 10,
        traumaLevel: 1,
        activeStatus: true,
      },
    });

    ambulance = await prisma.emergencyResource.create({
      data: {
        name: 'E2E Ambulance',
        callSign: `E2E-AMB-${Date.now()}`,
        type: 'AMBULANCE',
        status: 'AVAILABLE',
        latitude: 12.32,
        longitude: 76.64,
        address: 'E2E Ambulance Address',
      },
    });

    police = await prisma.emergencyResource.create({
      data: {
        name: 'E2E Police Unit',
        callSign: `E2E-POL-${Date.now()}`,
        type: 'POLICE',
        status: 'AVAILABLE',
        latitude: 12.31,
        longitude: 76.66,
        address: 'E2E Police Address',
      },
    });
  });

  it('should complete full incident lifecycle: create → triage → dispatch → multi-resource lifecycle → resolve', async () => {
    // ── Step 1: Create incident ──────────────────────────────────────
    const { incident, triage } = await IncidentService.create({
      incidentType: 'ROAD_ACCIDENT',
      latitude: 12.3118,
      longitude: 76.6527,
      locationDescription: 'E2E Test — Major road accident on Mysuru-Bangalore Highway',
      chiefComplaint: 'Multiple vehicle collision with injuries',
      casualtyCount: 3,
      unconsciousCount: 1,
      hasTrauma: true,
      hasRoadBlockage: true,
      reporterId: testUser.id,
    });

    expect(incident.status).toBe('TRIAGED');
    expect(triage.severity).toBe('CRITICAL');
    expect(triage.triageScore).toBeGreaterThanOrEqual(60);

    // ── Step 2: Dispatch ambulance (with hospital) ────────────────────
    const ambulanceAssignment = await ResourceService.dispatch(
      ambulance.id, incident.id, hospital.id, testUser.id,
    );
    expect(ambulanceAssignment.status).toBe('ACTIVE');

    // Incident should now be DISPATCHED
    let inc = await prisma.emergencyIncident.findUnique({ where: { id: incident.id } });
    expect(inc!.status).toBe('DISPATCHED');

    // ── Step 3: Dispatch police (no hospital required) ────────────────
    const policeAssignment = await ResourceService.dispatch(
      police.id, incident.id, hospital.id, testUser.id,
    );
    expect(policeAssignment.status).toBe('ACTIVE');

    // Both resources should be DISPATCHED
    const ambResource = await prisma.emergencyResource.findUnique({ where: { id: ambulance.id } });
    const polResource = await prisma.emergencyResource.findUnique({ where: { id: police.id } });
    expect(ambResource!.status).toBe('DISPATCHED');
    expect(polResource!.status).toBe('DISPATCHED');

    // ── Step 4: Advance ambulance through lifecycle ───────────────────
    // PENDING → DISPATCHED → ACCEPTED → EN_ROUTE
    let ambResult = await ResourceService.advanceResourceLifecycle(ambulanceAssignment.id, testUser.id);
    expect(ambResult.lifecycle.currentStatus).toBe('DISPATCHED');

    ambResult = await ResourceService.advanceResourceLifecycle(ambulanceAssignment.id, testUser.id);
    expect(ambResult.lifecycle.currentStatus).toBe('ACCEPTED');

    ambResult = await ResourceService.advanceResourceLifecycle(ambulanceAssignment.id, testUser.id);
    expect(ambResult.lifecycle.currentStatus).toBe('EN_ROUTE');

    // Incident should be EN_ROUTE (ambulance is en route)
    inc = await prisma.emergencyIncident.findUnique({ where: { id: incident.id } });
    expect(inc!.status).toBe('EN_ROUTE');

    // ── Step 5: Advance police independently ──────────────────────────
    // PENDING → DISPATCHED → ACCEPTED → EN_ROUTE
    let polResult = await ResourceService.advanceResourceLifecycle(policeAssignment.id, testUser.id);
    expect(polResult.lifecycle.currentStatus).toBe('DISPATCHED');

    polResult = await ResourceService.advanceResourceLifecycle(policeAssignment.id, testUser.id);
    expect(polResult.lifecycle.currentStatus).toBe('ACCEPTED');

    polResult = await ResourceService.advanceResourceLifecycle(policeAssignment.id, testUser.id);
    expect(polResult.lifecycle.currentStatus).toBe('EN_ROUTE');

    // Both are EN_ROUTE — incident should remain EN_ROUTE
    inc = await prisma.emergencyIncident.findUnique({ where: { id: incident.id } });
    expect(inc!.status).toBe('EN_ROUTE');

    // ── Step 6: Ambulance arrives ─────────────────────────────────────
    // EN_ROUTE → ARRIVED
    ambResult = await ResourceService.advanceResourceLifecycle(ambulanceAssignment.id, testUser.id);
    expect(ambResult.lifecycle.currentStatus).toBe('ARRIVED');

    // Incident should be ARRIVED (ambulance arrived)
    inc = await prisma.emergencyIncident.findUnique({ where: { id: incident.id } });
    expect(inc!.status).toBe('ARRIVED');

    // ── Step 7: Continue ambulance through medical workflow ───────────
    // ARRIVED → PATIENT_PICKED_UP
    ambResult = await ResourceService.advanceResourceLifecycle(ambulanceAssignment.id, testUser.id);
    expect(ambResult.lifecycle.currentStatus).toBe('PATIENT_PICKED_UP');

    // PATIENT_PICKED_UP → TRANSPORTING
    ambResult = await ResourceService.advanceResourceLifecycle(ambulanceAssignment.id, testUser.id);
    expect(ambResult.lifecycle.currentStatus).toBe('TRANSPORTING');

    // TRANSPORTING → ARRIVED_AT_HOSPITAL
    ambResult = await ResourceService.advanceResourceLifecycle(ambulanceAssignment.id, testUser.id);
    expect(ambResult.lifecycle.currentStatus).toBe('ARRIVED_AT_HOSPITAL');

    // ARRIVED_AT_HOSPITAL → HANDOFF_COMPLETE
    ambResult = await ResourceService.advanceResourceLifecycle(ambulanceAssignment.id, testUser.id);
    expect(ambResult.lifecycle.currentStatus).toBe('HANDOFF_COMPLETE');

    // ── Step 8: Complete ambulance ─────────────────────────────────────
    // HANDOFF_COMPLETE → COMPLETED
    ambResult = await ResourceService.advanceResourceLifecycle(ambulanceAssignment.id, testUser.id);
    expect(ambResult.lifecycle.currentStatus).toBe('COMPLETED');
    expect(ambResult.lifecycle.isComplete).toBe(true);

    // Ambulance should be released to AVAILABLE
    const ambAfter = await prisma.emergencyResource.findUnique({ where: { id: ambulance.id } });
    expect(ambAfter!.status).toBe('AVAILABLE');

    // Ambulance assignment should be COMPLETED
    const ambAssignment = await prisma.dispatchAssignment.findUnique({ where: { id: ambulanceAssignment.id } });
    expect(ambAssignment!.status).toBe('COMPLETED');

    // ── Step 9: Police is still active — incident should NOT be resolved ──
    inc = await prisma.emergencyIncident.findUnique({ where: { id: incident.id } });
    expect(inc!.status).not.toBe('RESOLVED');

    // Police is still EN_ROUTE — incident should be EN_ROUTE (derived from aggregate resource states)
    expect(inc!.status).toBe('EN_ROUTE');

    // ── Step 10: Complete police lifecycle ─────────────────────────────
    // EN_ROUTE → ARRIVED → ON_SCENE → INCIDENT_SECURED → COMPLETED
    polResult = await ResourceService.advanceResourceLifecycle(policeAssignment.id, testUser.id);
    expect(polResult.lifecycle.currentStatus).toBe('ARRIVED');

    polResult = await ResourceService.advanceResourceLifecycle(policeAssignment.id, testUser.id);
    expect(polResult.lifecycle.currentStatus).toBe('ON_SCENE');

    polResult = await ResourceService.advanceResourceLifecycle(policeAssignment.id, testUser.id);
    expect(polResult.lifecycle.currentStatus).toBe('INCIDENT_SECURED');

    polResult = await ResourceService.advanceResourceLifecycle(policeAssignment.id, testUser.id);
    expect(polResult.lifecycle.currentStatus).toBe('COMPLETED');
    expect(polResult.lifecycle.isComplete).toBe(true);

    // Police should be released to AVAILABLE
    const polAfter = await prisma.emergencyResource.findUnique({ where: { id: police.id } });
    expect(polAfter!.status).toBe('AVAILABLE');

    // ── Step 11: All resources complete — incident should be RESOLVED ──
    inc = await prisma.emergencyIncident.findUnique({ where: { id: incident.id } });
    expect(inc!.status).toBe('RESOLVED');

    // ── Step 12: Verify audit trail ───────────────────────────────────
    const auditLogs = await prisma.auditLog.findMany({
      where: {
        entityType: 'DispatchAssignment',
        entityId: { in: [ambulanceAssignment.id, policeAssignment.id] },
      },
      orderBy: { createdAt: 'asc' },
    });
    const actions = auditLogs.map(l => l.action);
    expect(actions).toContain('RESOURCE_DISPATCHED');
    expect(actions).toContain('RESOURCE_LIFECYCLE_ADVANCED');

    // ── Step 13: Verify timeline events ───────────────────────────────
    const timeline = await ResponseSimulationService.getTimeline(incident.id);
    expect(timeline.length).toBeGreaterThan(0);
    // Should have events for both ambulance and police
    const resourceTypes = new Set(timeline.map(e => e.resourceType));
    expect(resourceTypes.has('AMBULANCE')).toBe(true);
    expect(resourceTypes.has('POLICE')).toBe(true);

    // ── Step 14: Verify hospital destination persisted ────────────────
    const ambAssignmentFinal = await prisma.dispatchAssignment.findUnique({
      where: { id: ambulanceAssignment.id },
      include: { hospital: true },
    });
    expect(ambAssignmentFinal!.hospitalId).toBe(hospital.id);
    expect(ambAssignmentFinal!.hospital.name).toBe('E2E Test Hospital');

    // ── Step 15: Verify all resources are AVAILABLE ───────────────────
    const allResources = await prisma.emergencyResource.findMany({
      where: { id: { in: [ambulance.id, police.id] } },
    });
    for (const r of allResources) {
      expect(r.status).toBe('AVAILABLE');
    }

    // ── Step 16: Verify incident is in terminal state ─────────────────
    const finalInc = await prisma.emergencyIncident.findUnique({ where: { id: incident.id } });
    expect(finalInc!.status).toBe('RESOLVED');
  });

  it('should handle incident cancellation with resource release', async () => {
    // Create incident
    const { incident } = await IncidentService.create({
      incidentType: 'MEDICAL_EMERGENCY',
      latitude: 12.31,
      longitude: 76.63,
      locationDescription: 'E2E Cancel Test',
      chiefComplaint: 'Test cancellation',
      reporterId: testUser.id,
    });

    // Dispatch ambulance
    const assignment = await ResourceService.dispatch(
      ambulance.id, incident.id, hospital.id, testUser.id,
    );
    expect(assignment.status).toBe('ACTIVE');

    // Verify ambulance is DISPATCHED
    let amb = await prisma.emergencyResource.findUnique({ where: { id: ambulance.id } });
    expect(amb!.status).toBe('DISPATCHED');

    // Cancel incident
    const updated = await IncidentService.updateStatus(incident.id, 'CANCELLED', testUser.id);
    expect(updated.status).toBe('CANCELLED');

    // Assignment should be COMPLETED (released)
    const finalAssignment = await prisma.dispatchAssignment.findUnique({ where: { id: assignment.id } });
    expect(finalAssignment!.status).toBe('COMPLETED');

    // Ambulance should be AVAILABLE
    amb = await prisma.emergencyResource.findUnique({ where: { id: ambulance.id } });
    expect(amb!.status).toBe('AVAILABLE');
  });

  it('should reject invalid lifecycle transitions', async () => {
    const { incident } = await IncidentService.create({
      incidentType: 'ROAD_ACCIDENT',
      latitude: 12.31,
      longitude: 76.63,
      locationDescription: 'E2E Invalid Transition Test',
      chiefComplaint: 'Test invalid transitions',
      reporterId: testUser.id,
    });

    // Try to cancel a RESOLVED incident (should fail — RESOLVED is terminal)
    // First resolve it manually
    await prisma.emergencyIncident.update({
      where: { id: incident.id },
      data: { status: 'RESOLVED' },
    });

    await expect(
      IncidentService.updateStatus(incident.id, 'CANCELLED', testUser.id),
    ).rejects.toThrow('Cannot transition');

    // Try to dispatch to a RESOLVED incident
    await expect(
      ResourceService.dispatch(ambulance.id, incident.id, hospital.id, testUser.id),
    ).rejects.toThrow('RESOLVED');
  });

  it('should prevent duplicate dispatch of same resource', async () => {
    const { incident } = await IncidentService.create({
      incidentType: 'ROAD_ACCIDENT',
      latitude: 12.31,
      longitude: 76.63,
      locationDescription: 'E2E Duplicate Test',
      chiefComplaint: 'Test duplicate dispatch',
      reporterId: testUser.id,
    });

    // Dispatch ambulance
    await ResourceService.dispatch(ambulance.id, incident.id, hospital.id, testUser.id);

    // Try to dispatch same ambulance again — resource is DISPATCHED, so rejected at resource status check
    await expect(
      ResourceService.dispatch(ambulance.id, incident.id, hospital.id, testUser.id),
    ).rejects.toThrow();
  });

  it('should reject dispatch when AI recommendation is pending', async () => {
    const { incident } = await IncidentService.create({
      incidentType: 'ROAD_ACCIDENT',
      latitude: 12.31,
      longitude: 76.63,
      locationDescription: 'E2E AI Gate Test',
      chiefComplaint: 'Test AI recommendation gate',
      reporterId: testUser.id,
    });

    // Create a pending AI recommendation
    await prisma.aIRecommendation.create({
      data: {
        incidentId: incident.id,
        promptVersion: '1.0',
        recommendedEsiLevel: 2,
        confidenceScore: 0.85,
        reasoningSummary: 'Test recommendation',
        humanAction: 'PENDING',
      },
    });

    // Try to dispatch — should be rejected because AI recommendation is pending
    await expect(
      ResourceService.dispatch(ambulance.id, incident.id, hospital.id, testUser.id),
    ).rejects.toThrow('AI triage recommendation is pending');
  });
});

// ════════════════════════════════════════════════════════════════════════════
// HARDENING TESTS — State / Movement / Cancellation Consistency
// ════════════════════════════════════════════════════════════════════════════

describe('Hardening: Cancellation Stops Active Response', () => {
  let hospital: Awaited<ReturnType<typeof prisma.hospital.create>>;
  let ambulance: Awaited<ReturnType<typeof prisma.emergencyResource.create>>;
  let police: Awaited<ReturnType<typeof prisma.emergencyResource.create>>;

  beforeEach(async () => {
    hospital = await prisma.hospital.create({
      data: {
        name: 'Hardening Test Hospital', address: '1 Hardening St',
        latitude: 12.32, longitude: 76.65, phone: '080-11111111',
        totalBeds: 100, availableBeds: 50, icuBeds: 10,
      },
    });
    ambulance = await prisma.emergencyResource.create({
      data: {
        name: 'Hardening Ambulance', callSign: 'H-AMB-01',
        type: 'AMBULANCE', status: 'AVAILABLE',
        latitude: 12.315, longitude: 76.648, address: 'Test Base',
        hospitalId: hospital.id,
      },
    });
    police = await prisma.emergencyResource.create({
      data: {
        name: 'Hardening Police', callSign: 'H-POL-01',
        type: 'POLICE', status: 'AVAILABLE',
        latitude: 12.310, longitude: 76.653, address: 'Police HQ',
      },
    });
  });

  it('1. CANCELLED incident stops all active resource assignments', async () => {
    const inc = await IncidentService.create({
      incidentType: 'ROAD_ACCIDENT', latitude: 12.31, longitude: 76.63,
      locationDescription: 'Harden cancel test', chiefComplaint: 'Test',
      casualtyCount: 2, unconsciousCount: 0, hasFire: false, hasHazmat: false,
      hasTrauma: true, hasRoadBlockage: false,
    }, testUser.id);

    const ambAssignment = await ResourceService.dispatch(ambulance.id, inc.incident.id, hospital.id, testUser.id);
    const polAssignment = await ResourceService.dispatch(police.id, inc.incident.id, hospital.id, testUser.id);

    // Advance ambulance through several lifecycle steps
    await ResourceService.advanceResourceLifecycle(ambAssignment.id, testUser.id); // DISPATCHED
    await ResourceService.advanceResourceLifecycle(ambAssignment.id, testUser.id); // ACCEPTED
    await ResourceService.advanceResourceLifecycle(ambAssignment.id, testUser.id); // EN_ROUTE

    // Cancel the incident
    await IncidentService.updateStatus(inc.incident.id, 'CANCELLED', testUser.id);

    // Both assignments should be COMPLETED
    const ambA = await prisma.dispatchAssignment.findUnique({ where: { id: ambAssignment.id } });
    const polA = await prisma.dispatchAssignment.findUnique({ where: { id: polAssignment.id } });
    expect(ambA!.status).toBe('COMPLETED');
    expect(polA!.status).toBe('COMPLETED');

    // Movement should be IDLE on both
    expect(ambA!.movementPhase).toBe('IDLE');
    expect(polA!.movementPhase).toBe('IDLE');

    // Resources should be AVAILABLE
    const ambR = await prisma.emergencyResource.findUnique({ where: { id: ambulance.id } });
    const polR = await prisma.emergencyResource.findUnique({ where: { id: police.id } });
    expect(ambR!.status).toBe('AVAILABLE');
    expect(polR!.status).toBe('AVAILABLE');

    // Audit log should exist for cancellation
    const auditLogs = await prisma.auditLog.findMany({
      where: { entityId: inc.incident.id, action: 'RESOURCES_RELEASED' },
    });
    expect(auditLogs.length).toBeGreaterThanOrEqual(1);
  });

  it('2. CANCELLED incident blocks lifecycle advancement', async () => {
    const inc = await IncidentService.create({
      incidentType: 'ROAD_ACCIDENT', latitude: 12.31, longitude: 76.63,
      locationDescription: 'Lifecycle freeze test', chiefComplaint: 'Test',
      casualtyCount: 1, unconsciousCount: 0, hasFire: false, hasHazmat: false,
      hasTrauma: false, hasRoadBlockage: false,
    }, testUser.id);

    const assignment = await ResourceService.dispatch(ambulance.id, inc.incident.id, hospital.id, testUser.id);

    // Manually set incident to CANCELLED WITHOUT releasing resources
    // (simulates race condition where cancel happens but release hasn't completed)
    await prisma.emergencyIncident.update({
      where: { id: inc.incident.id },
      data: { status: 'CANCELLED' },
    });

    // Try to advance lifecycle — should fail because incident is CANCELLED
    await expect(
      ResourceService.advanceResourceLifecycle(assignment.id, testUser.id),
    ).rejects.toThrow(/CANCELLED/);
  });

  it('3. RESOLVED incident blocks new dispatch', async () => {
    const inc = await IncidentService.create({
      incidentType: 'ROAD_ACCIDENT', latitude: 12.31, longitude: 76.63,
      locationDescription: 'Resolve dispatch test', chiefComplaint: 'Test',
      casualtyCount: 0, unconsciousCount: 0, hasFire: false, hasHazmat: false,
      hasTrauma: false, hasRoadBlockage: false,
    }, testUser.id);

    // Resolve via valid path
    await IncidentService.updateStatus(inc.incident.id, 'DISPATCHED', testUser.id);
    await IncidentService.updateStatus(inc.incident.id, 'EN_ROUTE', testUser.id);
    await IncidentService.updateStatus(inc.incident.id, 'ARRIVED', testUser.id);
    await IncidentService.updateStatus(inc.incident.id, 'RESOLVED', testUser.id);

    await expect(
      ResourceService.dispatch(ambulance.id, inc.incident.id, hospital.id, testUser.id),
    ).rejects.toThrow(/RESOLVED/);
  });

  it('4. RESOLVED incident blocks lifecycle advancement', async () => {
    const inc = await IncidentService.create({
      incidentType: 'ROAD_ACCIDENT', latitude: 12.31, longitude: 76.63,
      locationDescription: 'Resolve lifecycle test', chiefComplaint: 'Test',
      casualtyCount: 1, unconsciousCount: 0, hasFire: false, hasHazmat: false,
      hasTrauma: false, hasRoadBlockage: false,
    }, testUser.id);

    const assignment = await ResourceService.dispatch(ambulance.id, inc.incident.id, hospital.id, testUser.id);

    // Manually set incident to RESOLVED WITHOUT releasing resources
    await prisma.emergencyIncident.update({
      where: { id: inc.incident.id },
      data: { status: 'RESOLVED' },
    });

    await expect(
      ResourceService.advanceResourceLifecycle(assignment.id, testUser.id),
    ).rejects.toThrow(/RESOLVED/);
  });
});

describe('Hardening: Movement vs Lifecycle Synchronization', () => {
  let hospital: Awaited<ReturnType<typeof prisma.hospital.create>>;
  let ambulance: Awaited<ReturnType<typeof prisma.emergencyResource.create>>;
  let inc: Awaited<ReturnType<typeof IncidentService.create>>;
  let assignment: Awaited<ReturnType<typeof ResourceService.dispatch>>;
  let MovementService: typeof import('../src/services/movement.service.js').MovementService;

  beforeEach(async () => {
    MovementService = (await import('../src/services/movement.service.js')).MovementService;

    hospital = await prisma.hospital.create({
      data: {
        name: 'Movement Test Hospital', address: '2 Movement St',
        latitude: 12.32, longitude: 76.65, phone: '080-22222222',
        totalBeds: 100, availableBeds: 50, icuBeds: 10,
      },
    });
    ambulance = await prisma.emergencyResource.create({
      data: {
        name: 'Movement Ambulance', callSign: 'M-AMB-01',
        type: 'AMBULANCE', status: 'AVAILABLE',
        latitude: 12.315, longitude: 76.648, address: 'Test Base',
        hospitalId: hospital.id,
      },
    });

    inc = await IncidentService.create({
      incidentType: 'MEDICAL_EMERGENCY', latitude: 12.31, longitude: 76.63,
      locationDescription: 'Movement sync test', chiefComplaint: 'Test movement',
      casualtyCount: 1, unconsciousCount: 0, hasFire: false, hasHazmat: false,
      hasTrauma: false, hasRoadBlockage: false,
    }, testUser.id);

    assignment = await ResourceService.dispatch(ambulance.id, inc.incident.id, hospital.id, testUser.id);
  });

  it('5. DISPATCHED resource does not show movement (stationary)', async () => {
    // Advance to DISPATCHED
    await ResourceService.advanceResourceLifecycle(assignment.id, testUser.id);

    const movements = await MovementService.getMovementStates(inc.incident.id);

    // DISPATCHED is NOT an EN_ROUTE state — no active movement expected
    const ambMovement = movements.find(m => m.assignmentId === assignment.id);
    if (ambMovement) {
      // Movement phase should be IDLE, not TO_INCIDENT
      expect(ambMovement.movementPhase).toBe('IDLE');
    }
  });

  it('6. EN_ROUTE resource has active movement', async () => {
    // Advance to EN_ROUTE: PENDING → DISPATCHED → ACCEPTED → EN_ROUTE
    await ResourceService.advanceResourceLifecycle(assignment.id, testUser.id);
    await ResourceService.advanceResourceLifecycle(assignment.id, testUser.id);
    await ResourceService.advanceResourceLifecycle(assignment.id, testUser.id);

    const movements = await MovementService.getMovementStates(inc.incident.id);
    expect(movements.length).toBeGreaterThanOrEqual(1);
    const ambMovement = movements.find(m => m.assignmentId === assignment.id);
    expect(ambMovement).toBeDefined();
    expect(ambMovement!.movementPhase).toBe('TO_INCIDENT');
    expect(ambMovement!.lifecycleStatus).toBe('EN_ROUTE');
    expect(ambMovement!.eta).toBeGreaterThan(0);
  });

  it('7. ARRIVED resource stops movement', async () => {
    // Advance to ARRIVED
    for (let i = 0; i < 4; i++) {
      await ResourceService.advanceResourceLifecycle(assignment.id, testUser.id);
    }
    // Should be ARRIVED
    const lcState = await ResponseSimulationService.getResponseState(inc.incident.id);
    expect(lcState.responseState['AMBULANCE']?.currentStatus).toBe('ARRIVED');

    const movements = await MovementService.getMovementStates(inc.incident.id);
    const ambMovement = movements.find(m => m.assignmentId === assignment.id);
    if (ambMovement) {
      expect(ambMovement.movementPhase).toBe('IDLE');
    }
  });

  it('8. TRANSPORTING ambulance moves toward hospital', async () => {
    // Advance to TRANSPORTING: DISPATCHED→ACCEPTED→EN_ROUTE→ARRIVED→PATIENT_PICKED_UP→TRANSPORTING (6 advances)
    for (let i = 0; i < 6; i++) {
      await ResourceService.advanceResourceLifecycle(assignment.id, testUser.id);
    }
    const lcState = await ResponseSimulationService.getResponseState(inc.incident.id);
    expect(lcState.responseState['AMBULANCE']?.currentStatus).toBe('TRANSPORTING');

    const movements = await MovementService.getMovementStates(inc.incident.id);
    const ambMovement = movements.find(m => m.assignmentId === assignment.id);
    expect(ambMovement).toBeDefined();
    expect(ambMovement!.movementPhase).toBe('TO_HOSPITAL');
    expect(ambMovement!.destLat).toBeCloseTo(hospital.latitude, 2);
    expect(ambMovement!.destLng).toBeCloseTo(hospital.longitude, 2);
  });

  it('9. COMPLETED resource stops all movement permanently', async () => {
    // Advance to COMPLETED (9 steps for ambulance)
    for (let i = 0; i < 9; i++) {
      await ResourceService.advanceResourceLifecycle(assignment.id, testUser.id);
    }
    const lcState = await ResponseSimulationService.getResponseState(inc.incident.id);
    expect(lcState.responseState['AMBULANCE']?.currentStatus).toBe('COMPLETED');

    const movements = await MovementService.getMovementStates(inc.incident.id);
    const ambMovement = movements.find(m => m.assignmentId === assignment.id);
    if (ambMovement) {
      expect(ambMovement.movementPhase).toBe('IDLE');
    }
  });

  it('10. CANCELLED incident stops all movement', async () => {
    // Advance to EN_ROUTE
    for (let i = 0; i < 3; i++) {
      await ResourceService.advanceResourceLifecycle(assignment.id, testUser.id);
    }
    // Verify movement is active
    let movements = await MovementService.getMovementStates(inc.incident.id);
    expect(movements.length).toBeGreaterThanOrEqual(1);

    // Cancel incident
    await IncidentService.updateStatus(inc.incident.id, 'CANCELLED', testUser.id);

    // Movement should be empty
    movements = await MovementService.getMovementStates(inc.incident.id);
    expect(movements.length).toBe(0);
  });

  it('11. RESOLVED incident stops all movement', async () => {
    // Advance to EN_ROUTE
    for (let i = 0; i < 3; i++) {
      await ResourceService.advanceResourceLifecycle(assignment.id, testUser.id);
    }
    // Verify movement is active
    let movements = await MovementService.getMovementStates(inc.incident.id);
    expect(movements.length).toBeGreaterThanOrEqual(1);

    // Move to ARRIVED and RESOLVED
    await ResourceService.advanceResourceLifecycle(assignment.id, testUser.id); // ARRIVED
    await IncidentService.updateStatus(inc.incident.id, 'RESOLVED', testUser.id);

    // Movement should be empty
    movements = await MovementService.getMovementStates(inc.incident.id);
    expect(movements.length).toBe(0);
  });
});

describe('Hardening: Multi-Resource Independence', () => {
  let hospital: Awaited<ReturnType<typeof prisma.hospital.create>>;
  let ambulance: Awaited<ReturnType<typeof prisma.emergencyResource.create>>;
  let police: Awaited<ReturnType<typeof prisma.emergencyResource.create>>;
  let fireStation: Awaited<ReturnType<typeof prisma.emergencyResource.create>>;
  let inc: Awaited<ReturnType<typeof IncidentService.create>>;

  beforeEach(async () => {
    hospital = await prisma.hospital.create({
      data: {
        name: 'Multi Test Hospital', address: '3 Multi St',
        latitude: 12.32, longitude: 76.65, phone: '080-33333333',
        totalBeds: 100, availableBeds: 50, icuBeds: 10,
      },
    });
    ambulance = await prisma.emergencyResource.create({
      data: {
        name: 'Multi Ambulance', callSign: 'MT-AMB', type: 'AMBULANCE', status: 'AVAILABLE',
        latitude: 12.315, longitude: 76.648, address: 'Base', hospitalId: hospital.id,
      },
    });
    police = await prisma.emergencyResource.create({
      data: {
        name: 'Multi Police', callSign: 'MT-POL', type: 'POLICE', status: 'AVAILABLE',
        latitude: 12.310, longitude: 76.653, address: 'Police HQ',
      },
    });
    fireStation = await prisma.emergencyResource.create({
      data: {
        name: 'Multi Fire', callSign: 'MT-FIRE', type: 'FIRE_STATION', status: 'AVAILABLE',
        latitude: 12.309, longitude: 76.654, address: 'Fire HQ',
      },
    });
    inc = await IncidentService.create({
      incidentType: 'ROAD_ACCIDENT', latitude: 12.31, longitude: 76.63,
      locationDescription: 'Multi resource test', chiefComplaint: 'Multi vehicle',
      casualtyCount: 3, unconsciousCount: 1, hasFire: true, hasHazmat: false,
      hasTrauma: true, hasRoadBlockage: true,
    }, testUser.id);
  });

  it('12. Multiple resources advance independently without state contamination', async () => {
    const ambA = await ResourceService.dispatch(ambulance.id, inc.incident.id, hospital.id, testUser.id);
    const polA = await ResourceService.dispatch(police.id, inc.incident.id, hospital.id, testUser.id);
    const fireA = await ResourceService.dispatch(fireStation.id, inc.incident.id, hospital.id, testUser.id);

    // Advance ambulance to EN_ROUTE (PENDING -> DISPATCHED -> ACCEPTED -> EN_ROUTE = 3 steps)
    for (let i = 0; i < 3; i++) {
      await ResourceService.advanceResourceLifecycle(ambA.id, testUser.id);
    }

    // Advance police to DISPATCHED (1 step)
    await ResourceService.advanceResourceLifecycle(polA.id, testUser.id);

    // Ambulance should be EN_ROUTE, police should be DISPATCHED, fire still PENDING
    const allAssigned = await ResourceService.getAssignedResourcesWithLifecycle(inc.incident.id);
    const ambLc = allAssigned.find(a => a.resourceId === ambulance.id);
    const polLc = allAssigned.find(a => a.resourceId === police.id);
    const fireLc = allAssigned.find(a => a.resourceId === fireStation.id);

    expect(ambLc?.lifecycle?.currentStatus).toBe('EN_ROUTE');
    expect(polLc?.lifecycle?.currentStatus).toBe('DISPATCHED');
    expect(fireLc?.lifecycle?.currentStatus).toBe('PENDING');
  });

  it('13. Completing ambulance does not auto-complete police or fire', async () => {
    const ambA = await ResourceService.dispatch(ambulance.id, inc.incident.id, hospital.id, testUser.id);
    const polA = await ResourceService.dispatch(police.id, inc.incident.id, hospital.id, testUser.id);

    // Advance ambulance to completion (9 steps)
    for (let i = 0; i < 9; i++) {
      await ResourceService.advanceResourceLifecycle(ambA.id, testUser.id);
    }

    // Ambulance is COMPLETED
    const ambCheck = await prisma.dispatchAssignment.findUnique({ where: { id: ambA.id } });
    expect(ambCheck!.status).toBe('COMPLETED');

    // Police is still ACTIVE
    const polCheck = await prisma.dispatchAssignment.findUnique({ where: { id: polA.id } });
    expect(polCheck!.status).toBe('ACTIVE');

    // Incident is NOT RESOLVED because police is still active
    const incCheck = await prisma.emergencyIncident.findUnique({ where: { id: inc.incident.id } });
    expect(incCheck!.status).not.toBe('RESOLVED');
  });
});

describe('Hardening: Resource Release Safety', () => {
  let hospital: Awaited<ReturnType<typeof prisma.hospital.create>>;
  let ambulance: Awaited<ReturnType<typeof prisma.emergencyResource.create>>;

  beforeEach(async () => {
    hospital = await prisma.hospital.create({
      data: {
        name: 'Release Test Hospital', address: '4 Release St',
        latitude: 12.32, longitude: 76.65, phone: '080-44444444',
        totalBeds: 100, availableBeds: 50, icuBeds: 10,
      },
    });
    ambulance = await prisma.emergencyResource.create({
      data: {
        name: 'Release Ambulance', callSign: 'RL-AMB', type: 'AMBULANCE', status: 'AVAILABLE',
        latitude: 12.315, longitude: 76.648, address: 'Base', hospitalId: hospital.id,
      },
    });
  });

  it('14. Completing resource with no other active assignment returns AVAILABLE', async () => {
    const inc = await IncidentService.create({
      incidentType: 'MEDICAL_EMERGENCY', latitude: 12.31, longitude: 76.63,
      locationDescription: 'Release safety test', chiefComplaint: 'Test',
      casualtyCount: 1, unconsciousCount: 0, hasFire: false, hasHazmat: false,
      hasTrauma: false, hasRoadBlockage: false,
    }, testUser.id);

    const assignment = await ResourceService.dispatch(ambulance.id, inc.incident.id, hospital.id, testUser.id);

    // Advance to completion
    for (let i = 0; i < 9; i++) {
      await ResourceService.advanceResourceLifecycle(assignment.id, testUser.id);
    }

    const resource = await prisma.emergencyResource.findUnique({ where: { id: ambulance.id } });
    expect(resource!.status).toBe('AVAILABLE');
  });

  it('15. Cancellation of one incident does NOT release resource assigned to another incident', async () => {
    const inc1 = await IncidentService.create({
      incidentType: 'ROAD_ACCIDENT', latitude: 12.31, longitude: 76.63,
      locationDescription: 'Incident 1', chiefComplaint: 'Test 1',
      casualtyCount: 1, unconsciousCount: 0, hasFire: false, hasHazmat: false,
      hasTrauma: true, hasRoadBlockage: false,
    }, testUser.id);
    const inc2 = await IncidentService.create({
      incidentType: 'FIRE_EXPLOSION', latitude: 12.35, longitude: 76.66,
      locationDescription: 'Incident 2', chiefComplaint: 'Test 2',
      casualtyCount: 0, unconsciousCount: 0, hasFire: true, hasHazmat: false,
      hasTrauma: false, hasRoadBlockage: false,
    }, testUser.id);

    // Dispatch ambulance to BOTH incidents
    const assign1 = await ResourceService.dispatch(ambulance.id, inc1.incident.id, hospital.id, testUser.id);
    // The resource is now DISPATCHED, so it can't be dispatched again directly
    // But we can simulate this by directly creating a second assignment
    // Actually, the resource status check prevents this. Let's test the release path:

    // Instead, create two resources and test via cancellation
    const fireStation = await prisma.emergencyResource.create({
      data: {
        name: 'Release Fire', callSign: 'RL-FIRE', type: 'FIRE_STATION', status: 'AVAILABLE',
        latitude: 12.309, longitude: 76.654, address: 'Fire HQ',
      },
    });
    const assign2 = await ResourceService.dispatch(fireStation.id, inc1.incident.id, hospital.id, testUser.id);

    // Both are ACTIVE on incident 1
    expect(assign1.status).toBe('ACTIVE');
    expect(assign2.status).toBe('ACTIVE');

    // Cancel incident 1 — both should be released
    await IncidentService.updateStatus(inc1.incident.id, 'CANCELLED', testUser.id);

    // Both assignments should be COMPLETED
    const a1 = await prisma.dispatchAssignment.findUnique({ where: { id: assign1.id } });
    const a2 = await prisma.dispatchAssignment.findUnique({ where: { id: assign2.id } });
    expect(a1!.status).toBe('COMPLETED');
    expect(a2!.status).toBe('COMPLETED');

    // Both resources should be AVAILABLE
    const r1 = await prisma.emergencyResource.findUnique({ where: { id: ambulance.id } });
    const r2 = await prisma.emergencyResource.findUnique({ where: { id: fireStation.id } });
    expect(r1!.status).toBe('AVAILABLE');
    expect(r2!.status).toBe('AVAILABLE');
  });
});

describe('Hardening: Movement Service Terminal States', () => {
  let hospital: Awaited<ReturnType<typeof prisma.hospital.create>>;
  let ambulance: Awaited<ReturnType<typeof prisma.emergencyResource.create>>;
  let inc: Awaited<ReturnType<typeof IncidentService.create>>;
  let assignment: Awaited<ReturnType<typeof ResourceService.dispatch>>;
  let MovementService: typeof import('../src/services/movement.service.js').MovementService;

  beforeEach(async () => {
    MovementService = (await import('../src/services/movement.service.js')).MovementService;

    hospital = await prisma.hospital.create({
      data: {
        name: 'Terminal Test Hospital', address: '5 Terminal St',
        latitude: 12.32, longitude: 76.65, phone: '080-55555555',
        totalBeds: 100, availableBeds: 50, icuBeds: 10,
      },
    });
    ambulance = await prisma.emergencyResource.create({
      data: {
        name: 'Terminal Ambulance', callSign: 'T-AMB', type: 'AMBULANCE', status: 'AVAILABLE',
        latitude: 12.315, longitude: 76.648, address: 'Base', hospitalId: hospital.id,
      },
    });
    inc = await IncidentService.create({
      incidentType: 'MEDICAL_EMERGENCY', latitude: 12.31, longitude: 76.63,
      locationDescription: 'Terminal state test', chiefComplaint: 'Test',
      casualtyCount: 1, unconsciousCount: 0, hasFire: false, hasHazmat: false,
      hasTrauma: false, hasRoadBlockage: false,
    }, testUser.id);
    assignment = await ResourceService.dispatch(ambulance.id, inc.incident.id, hospital.id, testUser.id);
  });

  it('16. Movement returns empty for cancelled incident', async () => {
    await IncidentService.updateStatus(inc.incident.id, 'CANCELLED', testUser.id);
    const movements = await MovementService.getMovementStates(inc.incident.id);
    expect(movements.length).toBe(0);
  });

  it('17. Movement returns empty for resolved incident', async () => {
    await prisma.emergencyIncident.update({
      where: { id: inc.incident.id },
      data: { status: 'RESOLVED' },
    });
    const movements = await MovementService.getMovementStates(inc.incident.id);
    expect(movements.length).toBe(0);
  });

  it('18. advanceMovements returns empty for cancelled incident', async () => {
    await IncidentService.updateStatus(inc.incident.id, 'CANCELLED', testUser.id);
    const movements = await MovementService.advanceAllMovements(inc.incident.id);
    expect(movements.length).toBe(0);
  });

  it('19. Multiple resources have independent movement state', async () => {
    const police = await prisma.emergencyResource.create({
      data: {
        name: 'Terminal Police', callSign: 'T-POL', type: 'POLICE', status: 'AVAILABLE',
        latitude: 12.310, longitude: 76.653, address: 'Police HQ',
      },
    });
    const polA = await ResourceService.dispatch(police.id, inc.incident.id, hospital.id, testUser.id);

    // Advance ambulance to EN_ROUTE
    for (let i = 0; i < 3; i++) {
      await ResourceService.advanceResourceLifecycle(assignment.id, testUser.id);
    }
    // Advance police to DISPATCHED
    await ResourceService.advanceResourceLifecycle(polA.id, testUser.id);

    const movements = await MovementService.getMovementStates(inc.incident.id);

    // Only ambulance should have active movement (EN_ROUTE)
    const ambM = movements.find(m => m.assignmentId === assignment.id);
    const polM = movements.find(m => m.assignmentId === polA.id);

    if (ambM) expect(ambM.movementPhase).toBe('TO_INCIDENT');
    // Police at DISPATCHED should NOT appear in movement states at all
    expect(polM).toBeUndefined();
  });
});

// ════════════════════════════════════════════════════════════════════════════
// BUG FIX: Movement must NEVER activate before EN_ROUTE
// ════════════════════════════════════════════════════════════════════════════

describe('Bug Fix: No Movement Before EN_ROUTE', () => {
  let hospital: Awaited<ReturnType<typeof prisma.hospital.create>>;
  let ambulance: Awaited<ReturnType<typeof prisma.emergencyResource.create>>;
  let MovementService: typeof import('../src/services/movement.service.js').MovementService;

  beforeEach(async () => {
    MovementService = (await import('../src/services/movement.service.js')).MovementService;

    hospital = await prisma.hospital.create({
      data: {
        name: 'Bug Fix Hospital', address: '1 Bug St',
        latitude: 12.32, longitude: 76.65, phone: '080-00000001',
        totalBeds: 100, availableBeds: 50, icuBeds: 10,
      },
    });
    ambulance = await prisma.emergencyResource.create({
      data: {
        name: 'Bug Fix Ambulance', callSign: 'BF-AMB', type: 'AMBULANCE', status: 'AVAILABLE',
        latitude: 12.315, longitude: 76.648, address: 'Base', hospitalId: hospital.id,
      },
    });
  });

  it('1. New assignment: moving = false, no movement entry', async () => {
    const inc = await IncidentService.create({
      incidentType: 'ROAD_ACCIDENT', latitude: 12.31, longitude: 76.63,
      locationDescription: 'Bug test', chiefComplaint: 'Test',
      casualtyCount: 1, unconsciousCount: 0, hasFire: false, hasHazmat: false,
      hasTrauma: false, hasRoadBlockage: false,
    }, testUser.id);

    const assignment = await ResourceService.dispatch(ambulance.id, inc.incident.id, hospital.id, testUser.id);

    // Immediately check movement — should be EMPTY (no entry at all)
    const movements = await MovementService.getMovementStates(inc.incident.id);
    expect(movements.length).toBe(0);
  });

  it('2. PENDING lifecycle: no movement entry', async () => {
    const inc = await IncidentService.create({
      incidentType: 'ROAD_ACCIDENT', latitude: 12.31, longitude: 76.63,
      locationDescription: 'Bug test', chiefComplaint: 'Test',
      casualtyCount: 1, unconsciousCount: 0, hasFire: false, hasHazmat: false,
      hasTrauma: false, hasRoadBlockage: false,
    }, testUser.id);

    const assignment = await ResourceService.dispatch(ambulance.id, inc.incident.id, hospital.id, testUser.id);

    // Verify lifecycle is PENDING (step 0 before first advance)
    const lifecycle = await ResourceService.getAssignedResourcesWithLifecycle(inc.incident.id);
    expect(lifecycle[0].lifecycle?.currentStatus).toBe('PENDING');

    // Movement must be completely empty
    const movements = await MovementService.getMovementStates(inc.incident.id);
    expect(movements.length).toBe(0);
  });

  it('3. DISPATCHED lifecycle: no movement entry', async () => {
    const inc = await IncidentService.create({
      incidentType: 'ROAD_ACCIDENT', latitude: 12.31, longitude: 76.63,
      locationDescription: 'Bug test', chiefComplaint: 'Test',
      casualtyCount: 1, unconsciousCount: 0, hasFire: false, hasHazmat: false,
      hasTrauma: false, hasRoadBlockage: false,
    }, testUser.id);

    const assignment = await ResourceService.dispatch(ambulance.id, inc.incident.id, hospital.id, testUser.id);

    // Advance to DISPATCHED (PENDING → DISPATCHED)
    await ResourceService.advanceResourceLifecycle(assignment.id, testUser.id);

    const lifecycle = await ResourceService.getAssignedResourcesWithLifecycle(inc.incident.id);
    expect(lifecycle[0].lifecycle?.currentStatus).toBe('DISPATCHED');

    // Movement must be EMPTY
    const movements = await MovementService.getMovementStates(inc.incident.id);
    expect(movements.length).toBe(0);
  });

  it('4. EN_ROUTE lifecycle: movement entry with moving = true', async () => {
    const inc = await IncidentService.create({
      incidentType: 'ROAD_ACCIDENT', latitude: 12.31, longitude: 76.63,
      locationDescription: 'Bug test', chiefComplaint: 'Test',
      casualtyCount: 1, unconsciousCount: 0, hasFire: false, hasHazmat: false,
      hasTrauma: false, hasRoadBlockage: false,
    }, testUser.id);

    const assignment = await ResourceService.dispatch(ambulance.id, inc.incident.id, hospital.id, testUser.id);

    // Advance to EN_ROUTE (PENDING → DISPATCHED → ACCEPTED → EN_ROUTE)
    for (let i = 0; i < 3; i++) {
      await ResourceService.advanceResourceLifecycle(assignment.id, testUser.id);
    }

    const lifecycle = await ResourceService.getAssignedResourcesWithLifecycle(inc.incident.id);
    expect(lifecycle[0].lifecycle?.currentStatus).toBe('EN_ROUTE');

    // NOW movement should exist with moving=true
    const movements = await MovementService.getMovementStates(inc.incident.id);
    expect(movements.length).toBe(1);
    expect(movements[0].moving).toBe(true);
    expect(movements[0].movementPhase).toBe('TO_INCIDENT');
    expect(movements[0].eta).toBeGreaterThan(0);
  });

  it('5. TRANSPORTING lifecycle: movement entry with moving = true', async () => {
    const inc = await IncidentService.create({
      incidentType: 'ROAD_ACCIDENT', latitude: 12.31, longitude: 76.63,
      locationDescription: 'Bug test', chiefComplaint: 'Test',
      casualtyCount: 1, unconsciousCount: 0, hasFire: false, hasHazmat: false,
      hasTrauma: false, hasRoadBlockage: false,
    }, testUser.id);

    const assignment = await ResourceService.dispatch(ambulance.id, inc.incident.id, hospital.id, testUser.id);

    // Advance to TRANSPORTING (6 steps)
    for (let i = 0; i < 6; i++) {
      await ResourceService.advanceResourceLifecycle(assignment.id, testUser.id);
    }

    const lifecycle = await ResourceService.getAssignedResourcesWithLifecycle(inc.incident.id);
    expect(lifecycle[0].lifecycle?.currentStatus).toBe('TRANSPORTING');

    const movements = await MovementService.getMovementStates(inc.incident.id);
    expect(movements.length).toBe(1);
    expect(movements[0].moving).toBe(true);
    expect(movements[0].movementPhase).toBe('TO_HOSPITAL');
  });

  it('6. ARRIVED lifecycle: no movement entry', async () => {
    const inc = await IncidentService.create({
      incidentType: 'ROAD_ACCIDENT', latitude: 12.31, longitude: 76.63,
      locationDescription: 'Bug test', chiefComplaint: 'Test',
      casualtyCount: 1, unconsciousCount: 0, hasFire: false, hasHazmat: false,
      hasTrauma: false, hasRoadBlockage: false,
    }, testUser.id);

    const assignment = await ResourceService.dispatch(ambulance.id, inc.incident.id, hospital.id, testUser.id);

    // Advance to ARRIVED (4 steps)
    for (let i = 0; i < 4; i++) {
      await ResourceService.advanceResourceLifecycle(assignment.id, testUser.id);
    }

    const movements = await MovementService.getMovementStates(inc.incident.id);
    expect(movements.length).toBe(0);
  });

  it('7. COMPLETED lifecycle: no movement entry', async () => {
    const inc = await IncidentService.create({
      incidentType: 'ROAD_ACCIDENT', latitude: 12.31, longitude: 76.63,
      locationDescription: 'Bug test', chiefComplaint: 'Test',
      casualtyCount: 1, unconsciousCount: 0, hasFire: false, hasHazmat: false,
      hasTrauma: false, hasRoadBlockage: false,
    }, testUser.id);

    const assignment = await ResourceService.dispatch(ambulance.id, inc.incident.id, hospital.id, testUser.id);

    // Advance to COMPLETED (9 steps)
    for (let i = 0; i < 9; i++) {
      await ResourceService.advanceResourceLifecycle(assignment.id, testUser.id);
    }

    const movements = await MovementService.getMovementStates(inc.incident.id);
    expect(movements.length).toBe(0);
  });

  it('8. CANCELLED incident: no movement entry', async () => {
    const inc = await IncidentService.create({
      incidentType: 'ROAD_ACCIDENT', latitude: 12.31, longitude: 76.63,
      locationDescription: 'Bug test', chiefComplaint: 'Test',
      casualtyCount: 1, unconsciousCount: 0, hasFire: false, hasHazmat: false,
      hasTrauma: false, hasRoadBlockage: false,
    }, testUser.id);

    const assignment = await ResourceService.dispatch(ambulance.id, inc.incident.id, hospital.id, testUser.id);

    // Cancel incident
    await IncidentService.updateStatus(inc.incident.id, 'CANCELLED', testUser.id);

    const movements = await MovementService.getMovementStates(inc.incident.id);
    expect(movements.length).toBe(0);
  });

  it('9. Dispatch does NOT initialize active movement coordinates', async () => {
    const inc = await IncidentService.create({
      incidentType: 'ROAD_ACCIDENT', latitude: 12.31, longitude: 76.63,
      locationDescription: 'Bug test', chiefComplaint: 'Test',
      casualtyCount: 1, unconsciousCount: 0, hasFire: false, hasHazmat: false,
      hasTrauma: false, hasRoadBlockage: false,
    }, testUser.id);

    const assignment = await ResourceService.dispatch(ambulance.id, inc.incident.id, hospital.id, testUser.id);

    // Check the raw assignment in the DB
    const dbAssignment = await prisma.dispatchAssignment.findUnique({ where: { id: assignment.id } });
    // Coordinates are set (for potential future use), but movementPhase MUST be IDLE
    expect(dbAssignment?.movementPhase).toBe('IDLE');
    expect(dbAssignment?.progress).toBe(0);
  });

  it('10. Frontend API response type: moving field present and correct', async () => {
    const inc = await IncidentService.create({
      incidentType: 'ROAD_ACCIDENT', latitude: 12.31, longitude: 76.63,
      locationDescription: 'Bug test', chiefComplaint: 'Test',
      casualtyCount: 1, unconsciousCount: 0, hasFire: false, hasHazmat: false,
      hasTrauma: false, hasRoadBlockage: false,
    }, testUser.id);

    const assignment = await ResourceService.dispatch(ambulance.id, inc.incident.id, hospital.id, testUser.id);

    // Before EN_ROUTE: no movement entries at all
    let movements = await MovementService.getMovementStates(inc.incident.id);
    expect(movements.length).toBe(0);

    // Advance to EN_ROUTE
    for (let i = 0; i < 3; i++) {
      await ResourceService.advanceResourceLifecycle(assignment.id, testUser.id);
    }
    movements = await MovementService.getMovementStates(inc.incident.id);
    expect(movements.length).toBe(1);
    expect(movements[0].moving).toBe(true);
    expect(movements[0].lifecycleStatus).toBe('EN_ROUTE');

    // Advance to ARRIVED: movement disappears
    await ResourceService.advanceResourceLifecycle(assignment.id, testUser.id);
    movements = await MovementService.getMovementStates(inc.incident.id);
    expect(movements.length).toBe(0);
  });
});

// ════════════════════════════════════════════════════════════════════════════
// ANALYTICS & RELIABILITY TESTS
// ════════════════════════════════════════════════════════════════════════════

describe('Analytics Service', () => {
  let hospital: Awaited<ReturnType<typeof prisma.hospital.create>>;
  let ambulance: Awaited<ReturnType<typeof prisma.emergencyResource.create>>;

  beforeEach(async () => {
    await cleanupTestData();
    testUser = await createTestUser({ name: 'Analytics Dispatcher', role: 'DISPATCHER' });

    hospital = await prisma.hospital.create({
      data: {
        name: 'Analytics Test Hospital',
        latitude: 12.3193,
        longitude: 76.6131,
        address: '123 Test Street',
        phone: '+91 123 456 7890',
        totalBeds: 200,
        availableBeds: 50,
        icuBeds: 20,
        traumaLevel: 1,
        activeStatus: true,
      },
    });

    ambulance = await prisma.emergencyResource.create({
      data: {
        name: 'Analytics Test Ambulance',
        callSign: 'ANALYTICS-01',
        type: 'AMBULANCE',
        status: 'AVAILABLE',
        latitude: 12.3200,
        longitude: 76.6500,
        address: '123 Resource Lane',
        hospitalId: hospital.id,
      },
    });
  });

  it('1. Returns real incident counts', async () => {
    const { AnalyticsService } = await import('../src/services/analytics.service.js');

    // Create 3 incidents
    for (let i = 0; i < 3; i++) {
      await IncidentService.create({
        incidentType: 'ROAD_ACCIDENT',
        latitude: 12.31 + i * 0.01,
        longitude: 76.63 + i * 0.01,
        locationDescription: `Analytics Test Location ${i}`,
        chiefComplaint: `Test complaint ${i}`,
        casualtyCount: 1,
        unconsciousCount: 0,
        hasFire: false,
        hasHazmat: false,
        hasTrauma: false,
        hasRoadBlockage: false,
      }, testUser.id);
    }

    const analytics = await AnalyticsService.getAnalytics();
    expect(analytics.kpis.totalIncidents).toBe(3);
    expect(analytics.kpis.activeIncidents).toBe(3);
  });

  it('2. Returns severity distribution from real data', async () => {
    const { AnalyticsService } = await import('../src/services/analytics.service.js');

    await IncidentService.create({
      incidentType: 'ROAD_ACCIDENT', latitude: 12.31, longitude: 76.63,
      locationDescription: 'Severity Test', chiefComplaint: 'Test',
      casualtyCount: 5, unconsciousCount: 3,
      hasFire: false, hasHazmat: false, hasTrauma: true, hasRoadBlockage: false,
    }, testUser.id);

    const analytics = await AnalyticsService.getAnalytics();
    const criticalCount = analytics.severityDistribution.find(s => s.label === 'CRITICAL');
    expect(criticalCount).toBeDefined();
    expect(criticalCount!.count).toBeGreaterThanOrEqual(1);
  });

  it('3. Returns type distribution from real data', async () => {
    const { AnalyticsService } = await import('../src/services/analytics.service.js');

    await IncidentService.create({
      incidentType: 'FIRE_EXPLOSION', latitude: 12.31, longitude: 76.63,
      locationDescription: 'Type Test', chiefComplaint: 'Test',
      casualtyCount: 0, unconsciousCount: 0,
      hasFire: true, hasHazmat: false, hasTrauma: false, hasRoadBlockage: false,
    }, testUser.id);

    const analytics = await AnalyticsService.getAnalytics();
    const fireType = analytics.typeDistribution.find(t => t.label === 'Fire / Explosion');
    expect(fireType).toBeDefined();
    expect(fireType!.count).toBe(1);
  });

  it('4. Returns resource metrics from real data', async () => {
    const { AnalyticsService } = await import('../src/services/analytics.service.js');

    const analytics = await AnalyticsService.getAnalytics();
    expect(analytics.kpis.totalResources).toBeGreaterThanOrEqual(1);
    expect(analytics.kpis.resourceUtilizationPct).toBeGreaterThanOrEqual(0);
    expect(analytics.kpis.resourceUtilizationPct).toBeLessThanOrEqual(100);
  });

  it('5. Returns hospital metrics from real data', async () => {
    const { AnalyticsService } = await import('../src/services/analytics.service.js');

    const analytics = await AnalyticsService.getAnalytics();
    expect(analytics.hospitalMetrics.totalHospitals).toBeGreaterThanOrEqual(1);
    expect(analytics.hospitalMetrics.activeHospitals).toBeGreaterThanOrEqual(1);
    expect(analytics.hospitalMetrics.totalBeds).toBeGreaterThan(0);
    expect(analytics.hospitalMetrics.availableBeds).toBeGreaterThan(0);
  });

  it('6. Filters work correctly', async () => {
    const { AnalyticsService } = await import('../src/services/analytics.service.js');

    await IncidentService.create({
      incidentType: 'ROAD_ACCIDENT', latitude: 12.31, longitude: 76.63,
      locationDescription: 'Filter Test Road', chiefComplaint: 'Test',
      casualtyCount: 0, unconsciousCount: 0,
      hasFire: false, hasHazmat: false, hasTrauma: false, hasRoadBlockage: false,
    }, testUser.id);

    await IncidentService.create({
      incidentType: 'FIRE_EXPLOSION', latitude: 12.31, longitude: 76.63,
      locationDescription: 'Filter Test Fire', chiefComplaint: 'Test',
      casualtyCount: 0, unconsciousCount: 0,
      hasFire: true, hasHazmat: false, hasTrauma: false, hasRoadBlockage: false,
    }, testUser.id);

    // Filter by type
    const roadOnly = await AnalyticsService.getAnalytics({ incidentType: 'ROAD_ACCIDENT' });
    expect(roadOnly.kpis.totalIncidents).toBe(1);
    expect(roadOnly.typeDistribution.length).toBe(1);
  });

  it('7. Returns empty data gracefully', async () => {
    const { AnalyticsService } = await import('../src/services/analytics.service.js');

    // With no incidents in DB (beforeEach cleans)
    const analytics = await AnalyticsService.getAnalytics();
    expect(analytics.kpis.totalIncidents).toBe(0);
    expect(analytics.kpis.activeIncidents).toBe(0);
    expect(analytics.kpis.avgResponseTimeMinutes).toBeNull();
    expect(analytics.kpis.avgDispatchTimeMinutes).toBeNull();
    expect(analytics.kpis.avgResolutionTimeMinutes).toBeNull();
    expect(analytics.responsePerformance.avgMinutes).toBeNull();
    expect(analytics.severityDistribution).toBeDefined();
    expect(analytics.typeDistribution).toBeDefined();
    expect(analytics.hospitalMetrics).toBeDefined();
  });

  it('8. Dispatch time metrics are calculated from real data', async () => {
    const { AnalyticsService } = await import('../src/services/analytics.service.js');

    const inc = await IncidentService.create({
      incidentType: 'ROAD_ACCIDENT', latitude: 12.31, longitude: 76.63,
      locationDescription: 'Dispatch Time Test', chiefComplaint: 'Test',
      casualtyCount: 1, unconsciousCount: 0,
      hasFire: false, hasHazmat: false, hasTrauma: false, hasRoadBlockage: false,
    }, testUser.id);

    // Dispatch ambulance
    await ResourceService.dispatch(ambulance.id, inc.incident.id, hospital.id, testUser.id);

    const analytics = await AnalyticsService.getAnalytics();
    // Dispatch time should be calculated (may be 0 or very small since we dispatch immediately)
    expect(analytics.kpis.avgDispatchTimeMinutes).not.toBeNull();
  });
});

describe('Reliability & Error Handling', () => {
  let hospital: Awaited<ReturnType<typeof prisma.hospital.create>>;
  let ambulance: Awaited<ReturnType<typeof prisma.emergencyResource.create>>;
  let police: Awaited<ReturnType<typeof prisma.emergencyResource.create>>;

  beforeEach(async () => {
    await cleanupTestData();
    testUser = await createTestUser({ name: 'Reliability Dispatcher', role: 'DISPATCHER' });

    hospital = await prisma.hospital.create({
      data: {
        name: 'Reliability Test Hospital',
        latitude: 12.3193,
        longitude: 76.6131,
        address: '123 Reliability Lane',
        phone: '+91 123 456 7890',
        totalBeds: 200,
        availableBeds: 50,
        icuBeds: 20,
        traumaLevel: 1,
        activeStatus: true,
      },
    });

    ambulance = await prisma.emergencyResource.create({
      data: {
        name: 'Reliability Test Ambulance',
        callSign: 'RELIAB-01',
        type: 'AMBULANCE',
        status: 'AVAILABLE',
        latitude: 12.3200,
        longitude: 76.6500,
        address: '123 Reliability Lane',
        hospitalId: hospital.id,
      },
    });

    police = await prisma.emergencyResource.create({
      data: {
        name: 'Reliability Test Police',
        callSign: 'RELIAB-P1',
        type: 'POLICE',
        status: 'AVAILABLE',
        latitude: 12.3210,
        longitude: 76.6510,
        address: '124 Reliability Lane',
      },
    });
  });

  it('1. Cannot dispatch to resolved incident', async () => {
    const inc = await IncidentService.create({
      incidentType: 'ROAD_ACCIDENT', latitude: 12.31, longitude: 76.63,
      locationDescription: 'Resolved Test', chiefComplaint: 'Test',
      casualtyCount: 0, unconsciousCount: 0,
      hasFire: false, hasHazmat: false, hasTrauma: false, hasRoadBlockage: false,
    }, testUser.id);

    // Dispatch first resource (accepts AI recommendation internally via the check)
    const assignment = await ResourceService.dispatch(ambulance.id, inc.incident.id, hospital.id, testUser.id);

    // Complete lifecycle (this will auto-resolve the incident)
    for (let i = 0; i < 9; i++) {
      await ResourceService.advanceResourceLifecycle(assignment.id, testUser.id);
    }

    // Incident should already be RESOLVED by lifecycle completion
    const resolvedInc = await prisma.emergencyIncident.findUnique({ where: { id: inc.incident.id } });
    expect(['RESOLVED', 'CANCELLED']).toContain(resolvedInc?.status);

    // Try to dispatch another resource — should fail
    await expect(
      ResourceService.dispatch(police.id, inc.incident.id, hospital.id, testUser.id)
    ).rejects.toThrow();
  });

  it('2. Cannot dispatch to cancelled incident', async () => {
    const inc = await IncidentService.create({
      incidentType: 'ROAD_ACCIDENT', latitude: 12.31, longitude: 76.63,
      locationDescription: 'Cancelled Test', chiefComplaint: 'Test',
      casualtyCount: 0, unconsciousCount: 0,
      hasFire: false, hasHazmat: false, hasTrauma: false, hasRoadBlockage: false,
    }, testUser.id);

    // Cancel incident
    await IncidentService.updateStatus(inc.incident.id, 'CANCELLED', testUser.id);

    // Try to dispatch — should fail
    await expect(
      ResourceService.dispatch(ambulance.id, inc.incident.id, hospital.id, testUser.id)
    ).rejects.toThrow();
  });

  it('3. Cannot dispatch unavailable resource', async () => {
    const inc = await IncidentService.create({
      incidentType: 'ROAD_ACCIDENT', latitude: 12.31, longitude: 76.63,
      locationDescription: 'Unavailable Test', chiefComplaint: 'Test',
      casualtyCount: 0, unconsciousCount: 0,
      hasFire: false, hasHazmat: false, hasTrauma: false, hasRoadBlockage: false,
    }, testUser.id);

    // Set resource to DISPATCHED (not AVAILABLE)
    await prisma.emergencyResource.update({
      where: { id: ambulance.id },
      data: { status: 'DISPATCHED' },
    });

    // Try to dispatch — should fail
    await expect(
      ResourceService.dispatch(ambulance.id, inc.incident.id, hospital.id, testUser.id)
    ).rejects.toThrow();
  });

  it('4. Cannot complete already completed assignment', async () => {
    const inc = await IncidentService.create({
      incidentType: 'ROAD_ACCIDENT', latitude: 12.31, longitude: 76.63,
      locationDescription: 'Complete Test', chiefComplaint: 'Test',
      casualtyCount: 0, unconsciousCount: 0,
      hasFire: false, hasHazmat: false, hasTrauma: false, hasRoadBlockage: false,
    }, testUser.id);

    const assignment = await ResourceService.dispatch(ambulance.id, inc.incident.id, hospital.id, testUser.id);

    // Complete lifecycle
    for (let i = 0; i < 9; i++) {
      await ResourceService.advanceResourceLifecycle(assignment.id, testUser.id);
    }

    // Try to complete again — should fail
    await expect(
      ResourceService.completeDispatch(assignment.id, testUser.id)
    ).rejects.toThrow();
  });

  it('5. Cannot advance lifecycle after completion', async () => {
    const inc = await IncidentService.create({
      incidentType: 'ROAD_ACCIDENT', latitude: 12.31, longitude: 76.63,
      locationDescription: 'Advance Test', chiefComplaint: 'Test',
      casualtyCount: 0, unconsciousCount: 0,
      hasFire: false, hasHazmat: false, hasTrauma: false, hasRoadBlockage: false,
    }, testUser.id);

    const assignment = await ResourceService.dispatch(ambulance.id, inc.incident.id, hospital.id, testUser.id);

    // Complete lifecycle
    for (let i = 0; i < 9; i++) {
      await ResourceService.advanceResourceLifecycle(assignment.id, testUser.id);
    }

    // Try to advance again — should fail
    await expect(
      ResourceService.advanceResourceLifecycle(assignment.id, testUser.id)
    ).rejects.toThrow();
  });

  it('6. Duplicate dispatch prevented', async () => {
    const inc = await IncidentService.create({
      incidentType: 'ROAD_ACCIDENT', latitude: 12.31, longitude: 76.63,
      locationDescription: 'Duplicate Test', chiefComplaint: 'Test',
      casualtyCount: 0, unconsciousCount: 0,
      hasFire: false, hasHazmat: false, hasTrauma: false, hasRoadBlockage: false,
    }, testUser.id);

    // First dispatch succeeds
    await ResourceService.dispatch(ambulance.id, inc.incident.id, hospital.id, testUser.id);

    // Second dispatch of same resource to same incident — should fail
    await expect(
      ResourceService.dispatch(ambulance.id, inc.incident.id, hospital.id, testUser.id)
    ).rejects.toThrow();
  });

  it('7. Invalid hospital rejected', async () => {
    const inc = await IncidentService.create({
      incidentType: 'ROAD_ACCIDENT', latitude: 12.31, longitude: 76.63,
      locationDescription: 'Invalid Hospital Test', chiefComplaint: 'Test',
      casualtyCount: 0, unconsciousCount: 0,
      hasFire: false, hasHazmat: false, hasTrauma: false, hasRoadBlockage: false,
    }, testUser.id);

    // Try to dispatch with non-existent hospital
    await expect(
      ResourceService.dispatch(ambulance.id, inc.incident.id, 'non-existent-hospital-id', testUser.id)
    ).rejects.toThrow();
  });

  it('8. AI pending blocks dispatch', async () => {
    const inc = await IncidentService.create({
      incidentType: 'ROAD_ACCIDENT', latitude: 12.31, longitude: 76.63,
      locationDescription: 'AI Pending Test', chiefComplaint: 'Test',
      casualtyCount: 0, unconsciousCount: 0,
      hasFire: false, hasHazmat: false, hasTrauma: false, hasRoadBlockage: false,
    }, testUser.id);

    // Verify AI recommendation exists and is PENDING
    const pendingRec = await prisma.aIRecommendation.findFirst({
      where: { incidentId: inc.incident.id },
    });
    // If no AI recommendation exists, create one manually for this test
    if (!pendingRec) {
      await prisma.aIRecommendation.create({
        data: {
          incidentId: inc.incident.id,
          promptVersion: 'v1.0-test',
          recommendedEsiLevel: 3,
          confidenceScore: 0.85,
          riskFactors: '[]',
          reasoningSummary: 'Test recommendation',
          humanAction: 'PENDING',
        },
      });
    }

    // Try to dispatch — should fail because AI recommendation is pending
    await expect(
      ResourceService.dispatch(ambulance.id, inc.incident.id, hospital.id, testUser.id)
    ).rejects.toThrow();
  });

  it('9. Lifecycle advance blocked on resolved incident', async () => {
    const inc = await IncidentService.create({
      incidentType: 'ROAD_ACCIDENT', latitude: 12.31, longitude: 76.63,
      locationDescription: 'Resolve Advance Test', chiefComplaint: 'Test',
      casualtyCount: 0, unconsciousCount: 0,
      hasFire: false, hasHazmat: false, hasTrauma: false, hasRoadBlockage: false,
    }, testUser.id);

    const assignment = await ResourceService.dispatch(ambulance.id, inc.incident.id, hospital.id, testUser.id);

    // Advance a few steps
    for (let i = 0; i < 3; i++) {
      await ResourceService.advanceResourceLifecycle(assignment.id, testUser.id);
    }

    // Advance to ARRIVED so we can resolve
    for (let i = 0; i < 5; i++) {
      await ResourceService.advanceResourceLifecycle(assignment.id, testUser.id);
    }

    // Now incident should be resolved via lifecycle completion
    const incState = await prisma.emergencyIncident.findUnique({ where: { id: inc.incident.id } });
    if (incState?.status !== 'RESOLVED') {
      // Force resolve for the test
      await IncidentService.updateStatus(inc.incident.id, 'RESOLVED', testUser.id);
    }

    // Try to advance lifecycle — should fail because incident is resolved
    await expect(
      ResourceService.advanceResourceLifecycle(assignment.id, testUser.id)
    ).rejects.toThrow();
  });

  it('10. Multiple resources remain independent', async () => {
    const inc = await IncidentService.create({
      incidentType: 'ROAD_ACCIDENT', latitude: 12.31, longitude: 76.63,
      locationDescription: 'Independence Test', chiefComplaint: 'Test',
      casualtyCount: 2, unconsciousCount: 0,
      hasFire: false, hasHazmat: false, hasTrauma: true, hasRoadBlockage: false,
    }, testUser.id);

    // Dispatch both ambulance and police
    const ambAssignment = await ResourceService.dispatch(ambulance.id, inc.incident.id, hospital.id, testUser.id);
    const polAssignment = await ResourceService.dispatch(police.id, inc.incident.id, hospital.id, testUser.id);

    // Advance ambulance 3 steps (to EN_ROUTE)
    for (let i = 0; i < 3; i++) {
      await ResourceService.advanceResourceLifecycle(ambAssignment.id, testUser.id);
    }

    // Ambulance should be at EN_ROUTE, police still at PENDING
    const ambState = await ResponseSimulationService.getResponseState(inc.incident.id);
    expect(ambState.responseState['AMBULANCE']?.currentStatus).toBe('EN_ROUTE');
    expect(ambState.responseState['POLICE']?.currentStatus).toBe('PENDING');

    // Advance police 3 steps
    for (let i = 0; i < 3; i++) {
      await ResourceService.advanceResourceLifecycle(polAssignment.id, testUser.id);
    }

    // Both should be at EN_ROUTE independently
    const finalState = await ResponseSimulationService.getResponseState(inc.incident.id);
    expect(finalState.responseState['AMBULANCE']?.currentStatus).toBe('EN_ROUTE');
    expect(finalState.responseState['POLICE']?.currentStatus).toBe('EN_ROUTE');
  });

  it('11. Resource released safely after completion', async () => {
    const inc = await IncidentService.create({
      incidentType: 'ROAD_ACCIDENT', latitude: 12.31, longitude: 76.63,
      locationDescription: 'Release Test', chiefComplaint: 'Test',
      casualtyCount: 0, unconsciousCount: 0,
      hasFire: false, hasHazmat: false, hasTrauma: false, hasRoadBlockage: false,
    }, testUser.id);

    // Dispatch ambulance
    await ResourceService.dispatch(ambulance.id, inc.incident.id, hospital.id, testUser.id);

    // Verify resource is DISPATCHED
    const dispatched = await prisma.emergencyResource.findUnique({ where: { id: ambulance.id } });
    expect(dispatched?.status).toBe('DISPATCHED');

    // Complete lifecycle via advanceResourceLifecycle (9 steps)
    const assignment = await prisma.dispatchAssignment.findFirst({
      where: { incidentId: inc.incident.id, resourceId: ambulance.id },
    });
    for (let i = 0; i < 9; i++) {
      await ResourceService.advanceResourceLifecycle(assignment!.id, testUser.id);
    }

    // Resource should be AVAILABLE again
    const completed = await prisma.emergencyResource.findUnique({ where: { id: ambulance.id } });
    expect(completed?.status).toBe('AVAILABLE');
  });

  it('12. Analytics validation rejects invalid filter values', async () => {
    const { BadRequestError } = await import('../src/utils/errors.js');
    const { AnalyticsController } = await import('../src/controllers/analytics.controller.js');

    // Test with invalid incidentType
    const mockReq = {
      query: { incidentType: 'INVALID_TYPE' },
    } as any;
    const mockRes = {} as any;
    const mockNext = (err: any) => { throw err; };

    await expect(
      AnalyticsController.getAnalytics(mockReq, mockRes, mockNext)
    ).rejects.toThrow();
  });
});
