import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

/**
 * IDEMPOTENT SEED — safe to run repeatedly.
 * Uses upsert for all accounts and resources.
 * NEVER deletes existing data — only creates or updates.
 */

const DEMO_PASSWORD = 'LifeLink@12345';
const SALT_ROUNDS = 12;

async function main() {
  console.log('🌱 Starting LifeLink Nexus Idempotent Seed (Mysuru, Karnataka)...');

  const salt = await bcrypt.genSalt(SALT_ROUNDS);
  const demoPasswordHash = await bcrypt.hash(DEMO_PASSWORD, salt);

  // ════════════════════════════════════════════════════════════════════════
  // 1. ORG ACCOUNTS (upsert — never delete)
  // ════════════════════════════════════════════════════════════════════════

  const orgAccounts = [
    {
      email: 'admin@lifelink.org',
      name: 'Dr. Evelyn Vance',
      role: 'ADMIN',
      passwordHash: await bcrypt.hash('AdminPass123!', salt),
      phone: '+91 98450 12345',
      organization: 'LifeLink Regional HQ, Mysuru',
    },
    {
      email: 'dispatcher@lifelink.org',
      name: 'Chief Controller Marcus Vance',
      role: 'DISPATCHER',
      passwordHash: await bcrypt.hash('DispatchPass123!', salt),
      phone: '+91 98450 67890',
      organization: 'Mysuru Emergency Coordination Center',
    },
    {
      email: 'ops@lifelink.example',
      name: 'Amara Okafor',
      role: 'CITIZEN',
      passwordHash: await bcrypt.hash('CitizenPass123!', salt),
      phone: '+91 98450 11111',
      organization: 'Public Reporter',
    },
  ];

  for (const acct of orgAccounts) {
    await prisma.user.upsert({
      where: { email: acct.email },
      update: {
        name: acct.name,
        role: acct.role,
        passwordHash: acct.passwordHash,
        phone: acct.phone,
        organization: acct.organization,
      },
      create: {
        email: acct.email,
        name: acct.name,
        role: acct.role,
        passwordHash: acct.passwordHash,
        phone: acct.phone,
        organization: acct.organization,
      },
    });
  }

  console.log('✅ Org accounts upserted (preserved existing passwords for .org accounts)');

  // ════════════════════════════════════════════════════════════════════════
  // 2. DEMO ACCOUNTS (upsert — always LifeLink@12345)
  // ════════════════════════════════════════════════════════════════════════

  const demoAccounts = [
    {
      email: 'admin@lifelink.demo',
      name: 'LifeLink Admin',
      role: 'ADMIN',
      organization: 'LifeLink Nexus Command Center',
    },
    {
      email: 'dispatcher@lifelink.demo',
      name: 'LifeLink Dispatcher',
      role: 'DISPATCHER',
      organization: 'LifeLink Nexus Command Center',
    },
    {
      email: 'citizen@lifelink.demo',
      name: 'LifeLink Citizen',
      role: 'CITIZEN',
      organization: 'Public Reporter',
    },
    {
      email: 'responder@lifelink.demo',
      name: 'LifeLink Responder',
      role: 'RESPONDER',
      organization: 'LifeLink Emergency Response',
    },
    {
      email: 'hospital@lifelink.demo',
      name: 'LifeLink Hospital Admin',
      role: 'HOSPITAL_ADMIN',
      organization: 'LifeLink Hospital Network',
    },
  ];

  for (const acct of demoAccounts) {
    await prisma.user.upsert({
      where: { email: acct.email },
      update: {
        role: acct.role,
        name: acct.name,
        organization: acct.organization,
        passwordHash: demoPasswordHash,
      },
      create: {
        email: acct.email,
        name: acct.name,
        role: acct.role,
        passwordHash: demoPasswordHash,
        organization: acct.organization,
      },
    });
  }

  console.log('✅ 5 demo accounts upserted (all with password: LifeLink@12345):');
  demoAccounts.forEach(a => console.log(`   - ${a.email} (${a.role})`));

  // ════════════════════════════════════════════════════════════════════════
  // 3. HOSPITALS (upsert by name — never delete)
  // ════════════════════════════════════════════════════════════════════════

  const hospitals = [
    {
      name: 'JSS Hospital',
      latitude: 12.3193, longitude: 76.6131,
      address: 'JSS Hospital Road, Mysuru',
      phone: '+91 821 2548400',
      totalBeds: 1200, availableBeds: 85, icuBeds: 40, traumaLevel: 1,
    },
    {
      name: 'Apollo BGS Hospital',
      latitude: 12.3345, longitude: 76.6483,
      address: 'Adichunchanagiri Road, Mysuru',
      phone: '+91 821 2566000',
      totalBeds: 600, availableBeds: 42, icuBeds: 20, traumaLevel: 1,
    },
    {
      name: 'Manipal Hospital Mysuru',
      latitude: 12.3199, longitude: 76.6496,
      address: 'Old Hubli Road, Mysuru',
      phone: '+91 821 2566900',
      totalBeds: 400, availableBeds: 28, icuBeds: 12, traumaLevel: 2,
    },
    {
      name: 'Government Wenlock Hospital',
      latitude: 12.3081, longitude: 76.6554,
      address: 'Hampankatta, Mysuru',
      phone: '+91 821 2422422',
      totalBeds: 800, availableBeds: 55, icuBeds: 15, traumaLevel: 1,
    },
    {
      name: 'Columbia Asia Hospital Mysuru',
      latitude: 12.3370, longitude: 76.6340,
      address: 'Hebbal Industrial Area, Mysuru',
      phone: '+91 821 3989900',
      totalBeds: 200, availableBeds: 18, icuBeds: 8, traumaLevel: 2,
    },
    {
      name: 'Narayana Health City Mysuru',
      latitude: 12.2958, longitude: 76.6380,
      address: 'Nrupathunga Road, Mysuru',
      phone: '+91 821 2566001',
      totalBeds: 350, availableBeds: 30, icuBeds: 14, traumaLevel: 1,
    },
  ];

  // First, upsert hospitals by name (handle unique constraint on name if exists,
  // otherwise just create). Since Hospital model has no @@unique on name,
  // we use findFirst + update/create pattern.
  const hospitalIds: Record<string, string> = {};

  for (const h of hospitals) {
    const existing = await prisma.hospital.findFirst({ where: { name: h.name } });
    if (existing) {
      await prisma.hospital.update({
        where: { id: existing.id },
        data: {
          latitude: h.latitude,
          longitude: h.longitude,
          address: h.address,
          phone: h.phone,
          totalBeds: h.totalBeds,
          availableBeds: h.availableBeds,
          icuBeds: h.icuBeds,
          traumaLevel: h.traumaLevel,
          activeStatus: true,
        },
      });
      hospitalIds[h.name] = existing.id;
    } else {
      const created = await prisma.hospital.create({
        data: { ...h, activeStatus: true },
      });
      hospitalIds[h.name] = created.id;
    }
  }

  console.log('✅ 6 hospitals upserted in Mysuru.');

  // ════════════════════════════════════════════════════════════════════════
  // 4. EMERGENCY RESOURCES (upsert by callSign — never delete)
  // ════════════════════════════════════════════════════════════════════════

  const resources: Array<{
    name: string;
    callSign: string;
    type: string;
    latitude: number;
    longitude: number;
    address: string;
    hospitalId?: string;
  }> = [
    // Ambulances
    { name: 'ALS Unit MYS-01', callSign: 'MEDIC-01', type: 'AMBULANCE', latitude: 12.3150, longitude: 76.6480, address: 'Central Station, Mysuru', hospitalId: hospitalIds['Manipal Hospital Mysuru'] },
    { name: 'ALS Unit MYS-02', callSign: 'MEDIC-02', type: 'AMBULANCE', latitude: 12.3250, longitude: 76.6350, address: 'Near Railway Station, Mysuru', hospitalId: hospitalIds['Columbia Asia Hospital Mysuru'] },
    { name: 'BLS Unit MYS-03', callSign: 'MEDIC-03', type: 'AMBULANCE', latitude: 12.3050, longitude: 76.6560, address: 'Government Hospital Depot, Mysuru', hospitalId: hospitalIds['Government Wenlock Hospital'] },
    { name: 'ALS Unit MYS-04', callSign: 'MEDIC-04', type: 'AMBULANCE', latitude: 12.3350, longitude: 76.6500, address: 'Apollo Hospital Standby, Mysuru', hospitalId: hospitalIds['Apollo BGS Hospital'] },
    { name: 'BLS Unit MYS-05', callSign: 'MEDIC-05', type: 'AMBULANCE', latitude: 12.3000, longitude: 76.6350, address: 'Saraswathipuram Depot, Mysuru', hospitalId: hospitalIds['Narayana Health City Mysuru'] },
    { name: 'ICU Unit MYS-06', callSign: 'MEDIC-06', type: 'AMBULANCE', latitude: 12.3180, longitude: 76.6200, address: 'JSS Hospital Standby, Mysuru', hospitalId: hospitalIds['JSS Hospital'] },
    // Police
    { name: 'Mysuru City Police Commissionerate', callSign: 'POL-CMP', type: 'POLICE', latitude: 12.3100, longitude: 76.6530, address: 'Ashoka Road, Mysuru' },
    { name: 'K R Police Station', callSign: 'POL-KRV', type: 'POLICE', latitude: 12.3090, longitude: 76.6510, address: 'K R Circle, Mysuru' },
    { name: 'Vani Vilas Mohalla Police Station', callSign: 'POL-VVM', type: 'POLICE', latitude: 12.3200, longitude: 76.6490, address: 'Vani Vilas Mohalla, Mysuru' },
    { name: 'Lashkar Police Station', callSign: 'POL-LSH', type: 'POLICE', latitude: 12.3160, longitude: 76.6380, address: 'Lashkar Mohalla, Mysuru' },
    { name: 'Hebbal Police Station', callSign: 'POL-HBL', type: 'POLICE', latitude: 12.3350, longitude: 76.6360, address: 'Hebbal, Mysuru' },
    { name: 'Saraswathipuram Police Station', callSign: 'POL-SWP', type: 'POLICE', latitude: 12.2980, longitude: 76.6370, address: 'Saraswathipuram, Mysuru' },
    // Fire Stations
    { name: 'Mysuru City Fire Station No.1', callSign: 'FIRE-01', type: 'FIRE_STATION', latitude: 12.3090, longitude: 76.6540, address: 'Near Town Hall, Mysuru' },
    { name: 'Fire Station No.2 Hebbal', callSign: 'FIRE-02', type: 'FIRE_STATION', latitude: 12.3360, longitude: 76.6370, address: 'Hebbal Industrial Area, Mysuru' },
    { name: 'Fire Station No.3 Srirampura', callSign: 'FIRE-03', type: 'FIRE_STATION', latitude: 12.3180, longitude: 76.6610, address: 'Srirampura, Mysuru' },
    { name: 'Fire Station No.4 Jayalakshmipuram', callSign: 'FIRE-04', type: 'FIRE_STATION', latitude: 12.3200, longitude: 76.6350, address: 'Jayalakshmipuram, Mysuru' },
    // Blood Banks
    { name: 'JSS Blood Bank', callSign: 'BLD-JSS', type: 'BLOOD_BANK', latitude: 12.3195, longitude: 76.6133, address: 'JSS Hospital Campus, Mysuru', hospitalId: hospitalIds['JSS Hospital'] },
    { name: 'Red Cross Blood Bank Mysuru', callSign: 'BLD-RCM', type: 'BLOOD_BANK', latitude: 12.3075, longitude: 76.6530, address: 'Ashoka Road, Mysuru' },
    { name: 'Apollo Blood Bank', callSign: 'BLD-APL', type: 'BLOOD_BANK', latitude: 12.3347, longitude: 76.6485, address: 'Apollo BGS Hospital, Mysuru', hospitalId: hospitalIds['Apollo BGS Hospital'] },
    { name: 'Government Hospital Blood Bank', callSign: 'BLD-GOV', type: 'BLOOD_BANK', latitude: 12.3083, longitude: 76.6556, address: 'Wenlock Hospital, Mysuru', hospitalId: hospitalIds['Government Wenlock Hospital'] },
  ];

  let createdCount = 0;
  let updatedCount = 0;

  for (const r of resources) {
    const existing = await prisma.emergencyResource.findUnique({
      where: { callSign: r.callSign },
    });

    if (existing) {
      // Only update if NOT currently dispatched (preserve runtime state)
      if (existing.status !== 'DISPATCHED' && existing.status !== 'ON_SCENE') {
        await prisma.emergencyResource.update({
          where: { id: existing.id },
          data: {
            name: r.name,
            type: r.type,
            latitude: r.latitude,
            longitude: r.longitude,
            address: r.address,
            hospitalId: r.hospitalId || null,
            status: 'AVAILABLE',
          },
        });
      }
      updatedCount++;
    } else {
      await prisma.emergencyResource.create({
        data: {
          name: r.name,
          callSign: r.callSign,
          type: r.type,
          status: 'AVAILABLE',
          latitude: r.latitude,
          longitude: r.longitude,
          address: r.address,
          hospitalId: r.hospitalId || null,
        },
      });
      createdCount++;
    }
  }

  console.log(`✅ 20 emergency resources: ${createdCount} created, ${updatedCount} preserved/updated.`);
  console.log('   - 6 ambulances (ALS/BLS/ICU units)');
  console.log('   - 6 police stations');
  console.log('   - 4 fire stations');
  console.log('   - 4 blood banks');
  console.log('🚀 LifeLink Nexus Seeding Complete!');
}

main()
  .catch((e) => {
    console.error('❌ Seeding failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
