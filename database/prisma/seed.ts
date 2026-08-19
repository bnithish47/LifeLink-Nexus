import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Starting LifeLink Nexus Database Seeding...');

  // 1. Clean existing records safely
  await prisma.auditLog.deleteMany();
  await prisma.aIRecommendation.deleteMany();
  await prisma.dispatchAssignment.deleteMany();
  await prisma.emergencyResource.deleteMany();
  await prisma.emergencyIncident.deleteMany();
  await prisma.hospital.deleteMany();
  await prisma.user.deleteMany();

  // 2. Create Users
  const salt = await bcrypt.genSalt(12);
  const adminPassword = await bcrypt.hash('AdminPass123!', salt);
  const dispatcherPassword = await bcrypt.hash('DispatchPass123!', salt);
  const citizenPassword = await bcrypt.hash('CitizenPass123!', salt);

  const admin = await prisma.user.create({
    data: {
      name: 'Dr. Evelyn Vance',
      email: 'admin@lifelink.org',
      passwordHash: adminPassword,
      role: 'ADMIN',
      phone: '+1 555 0199',
      organization: 'LifeLink Regional HQ',
    },
  });

  const dispatcher = await prisma.user.create({
    data: {
      name: 'Chief Controller Marcus Vance',
      email: 'dispatcher@lifelink.org',
      passwordHash: dispatcherPassword,
      role: 'DISPATCHER',
      phone: '+1 555 0100',
      organization: 'Metro Emergency Coordination Center',
    },
  });

  const citizen = await prisma.user.create({
    data: {
      name: 'Amara Okafor',
      email: 'ops@lifelink.example',
      passwordHash: citizenPassword,
      role: 'CITIZEN',
      phone: '+1 555 0123',
      organization: 'Public Reporter',
    },
  });

  console.log(`✅ Created default users:
  - Admin: ${admin.email} (Password: AdminPass123!)
  - Dispatcher: ${dispatcher.email} (Password: DispatchPass123!)
  - Citizen: ${citizen.email} (Password: CitizenPass123!)`);

  // 3. Create Hospitals
  const hospital1 = await prisma.hospital.create({
    data: {
      name: 'Metro General Hospital & Trauma Center',
      latitude: 40.7128,
      longitude: -74.006,
      address: '100 Medical Center Way, Metro Sector 1',
      phone: '+1 555 9000',
      totalBeds: 450,
      availableBeds: 34,
      icuBeds: 8,
      traumaLevel: 1,
      activeStatus: true,
    },
  });

  const hospital2 = await prisma.hospital.create({
    data: {
      name: 'St. Jude Emergency & Cardiac Care',
      latitude: 40.7306,
      longitude: -73.9352,
      address: '450 Healthcare Blvd, East River District',
      phone: '+1 555 9100',
      totalBeds: 300,
      availableBeds: 18,
      icuBeds: 4,
      traumaLevel: 2,
      activeStatus: true,
    },
  });

  const hospital3 = await prisma.hospital.create({
    data: {
      name: 'Riverside Community Medical Center',
      latitude: 40.7589,
      longitude: -73.9851,
      address: '780 Westside Avenue, Sector C',
      phone: '+1 555 9200',
      totalBeds: 180,
      availableBeds: 12,
      icuBeds: 2,
      traumaLevel: 3,
      activeStatus: true,
    },
  });

  console.log(`✅ Created ${3} regional hospitals.`);

  // 4. Create Emergency Resources (Ambulances)
  await prisma.emergencyResource.createMany({
    data: [
      {
        callSign: 'MEDIC-101',
        type: 'ADVANCED_LIFE_SUPPORT',
        status: 'AVAILABLE',
        currentLatitude: 40.715,
        currentLongitude: -74.002,
        hospitalId: hospital1.id,
      },
      {
        callSign: 'MEDIC-102',
        type: 'AMBULANCE',
        status: 'AVAILABLE',
        currentLatitude: 40.728,
        currentLongitude: -73.94,
        hospitalId: hospital2.id,
      },
      {
        callSign: 'MEDIC-103',
        type: 'AMBULANCE',
        status: 'DISPATCHED',
        currentLatitude: 40.755,
        currentLongitude: -73.98,
        hospitalId: hospital3.id,
      },
      {
        callSign: 'MEDIC-104',
        type: 'ADVANCED_LIFE_SUPPORT',
        status: 'AVAILABLE',
        currentLatitude: 40.71,
        currentLongitude: -74.01,
        hospitalId: hospital1.id,
      },
    ],
  });

  console.log('✅ Created 4 initial emergency responder units.');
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
