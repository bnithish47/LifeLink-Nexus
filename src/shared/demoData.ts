// ── DEMO DATA ──────────────────────────────────────────────────────────────
// This file contains simulated/demo data for Mysuru, Karnataka, India.
// All locations, resources, and capacities are illustrative for academic
// demonstration purposes only. They do NOT represent live emergency data,
// real hospital capacities, or actual dispatch availability.
// ───────────────────────────────────────────────────────────────────────────

import type { GeoResource, ResourceType, ResourceStatus } from './geoUtils';

// ── Demo Locations (Mysuru) ──────────────────────────────────────────────

export interface DemoLocation {
  id: string;
  name: string;
  area: string;
  latitude: number;
  longitude: number;
  description: string;
}

export const DEMO_LOCATIONS: DemoLocation[] = [
  {
    id: 'DEMO-JSS',
    name: 'JSS Science and Technology University',
    area: 'S S Ganesh Block, Mysuru',
    latitude: 12.3118,
    longitude: 76.6150,
    description: 'JSS Science and Technology University campus, Mysuru',
  },
  {
    id: 'DEMO-RAILWAY',
    name: 'Mysuru Railway Station',
    area: 'Krishnarajapuram, Mysuru',
    latitude: 12.3220,
    longitude: 76.6394,
    description: 'Mysuru Junction Railway Station',
  },
  {
    id: 'DEMO-PALACE',
    name: 'Mysore Palace',
    area: 'New Madhdas Nagar, Mysuru',
    latitude: 12.3052,
    longitude: 76.6551,
    description: 'Mysore Palace (Amba Vilas), major tourist landmark',
  },
  {
    id: 'DEMO-KRS',
    name: 'KRS Dam / Brindavan Gardens',
    area: 'Srirangapatna, Mysuru District',
    latitude: 12.4210,
    longitude: 76.5730,
    description: 'Krishna Raja Sagara Dam and Brindavan Gardens',
  },
  {
    id: 'DEMO-CIRCLE',
    name: 'Hardinge Circle',
    area: 'Central Mysuru',
    latitude: 12.3118,
    longitude: 76.6527,
    description: 'Major intersection in central Mysuru, near KR Circle',
  },
];

// ── Demo Emergency Resources (Mysuru) ────────────────────────────────────
// All data below is DEMO DATA for academic demonstration.

function r(
  id: string,
  name: string,
  type: ResourceType,
  lat: number,
  lng: number,
  address: string,
  area: string,
  status: ResourceStatus,
  capacity?: number,
  capabilities?: string[],
): GeoResource {
  return { id, name, type, latitude: lat, longitude: lng, address, area, status, capacity, capabilities };
}

export const DEMO_RESOURCES: GeoResource[] = [
  // ── Hospitals ──────────────────────────────────────────────────────
  r('HOS-01', 'JSS Hospital', 'HOSPITAL', 12.3193, 76.6131,
    'JSS Hospital Road, Mysuru', 'JSS Campus', 'AVAILABLE', 1200,
    ['TRAUMA', 'ICU', 'CARDIAC', 'NEURO']),
  r('HOS-02', 'Apollo BGS Hospital', 'HOSPITAL', 12.3345, 76.6483,
    'Adichunchanagiri Road, Mysuru', 'Vani Vilas Mohalla', 'AVAILABLE', 600,
    ['TRAUMA', 'ICU', 'CARDIAC']),
  r('HOS-03', 'Manipal Hospital Mysuru', 'HOSPITAL', 12.3199, 76.6496,
    'Old Hubli Road, Mysuru', 'Vani Vilas Mohalla', 'AVAILABLE', 400,
    ['TRAUMA', 'ICU']),
  r('HOS-04', 'Government Wenlock Hospital', 'HOSPITAL', 12.3081, 76.6554,
    'Hampankatta, Mysuru', 'Central Mysuru', 'BUSY', 800,
    ['TRAUMA']),
  r('HOS-05', 'Columbia Asia Hospital Mysuru', 'HOSPITAL', 12.3370, 76.6340,
    'Hebbal Industrial Area, Mysuru', 'Hebbal', 'AVAILABLE', 200,
    ['ICU', 'CARDIAC']),
  r('HOS-06', 'Narayana Health City Mysuru', 'HOSPITAL', 12.2958, 76.6380,
    'Nrupathunga Road, Mysuru', 'Saraswathipuram', 'AVAILABLE', 350,
    ['TRAUMA', 'ICU', 'CARDIAC', 'NEURO']),

  // ── Ambulances ────────────────────────────────────────────────────
  r('AMB-01', 'ALS Unit MYS-01', 'AMBULANCE', 12.3150, 76.6480,
    'Central Station, Mysuru', 'Central Mysuru', 'AVAILABLE', 4,
    ['ALS', 'CARDIAC']),
  r('AMB-02', 'ALS Unit MYS-02', 'AMBULANCE', 12.3250, 76.6350,
    'Near Railway Station, Mysuru', 'KR Mohalla', 'AVAILABLE', 4,
    ['ALS']),
  r('AMB-03', 'BLS Unit MYS-03', 'AMBULANCE', 12.3050, 76.6560,
    'Government Hospital Depot, Mysuru', 'Hampankatta', 'BUSY', 2,
    ['BLS']),
  r('AMB-04', 'ALS Unit MYS-04', 'AMBULANCE', 12.3350, 76.6500,
    'Apollo Hospital Standby, Mysuru', 'Vani Vilas Mohalla', 'AVAILABLE', 4,
    ['ALS', 'TRAUMA']),
  r('AMB-05', 'BLS Unit MYS-05', 'AMBULANCE', 12.3000, 76.6350,
    'Saraswathipuram Depot, Mysuru', 'Saraswathipuram', 'AVAILABLE', 2,
    ['BLS']),
  r('AMB-06', 'ICU Unit MYS-06', 'AMBULANCE', 12.3180, 76.6200,
    'JSS Hospital Standby, Mysuru', 'JSS Campus', 'AVAILABLE', 2,
    ['ICU', 'CARDIAC', 'NEONATAL']),

  // ── Police Stations ───────────────────────────────────────────────
  r('POL-01', 'Mysuru City Police Commissionerate', 'POLICE', 12.3100, 76.6530,
    'Ashoka Road, Mysuru', 'Central Mysuru', 'AVAILABLE', 50,
    ['TRAFFIC', 'PATROL']),
  r('POL-02', 'K R Police Station', 'POLICE', 12.3090, 76.6510,
    'K R Circle, Mysuru', 'KR Circle', 'AVAILABLE', 20,
    ['TRAFFIC', 'PATROL']),
  r('POL-03', 'Vani Vilas Mohalla Police Station', 'POLICE', 12.3200, 76.6490,
    'Vani Vilas Mohalla, Mysuru', 'Vani Vilas Mohalla', 'AVAILABLE', 25,
    ['PATROL']),
  r('POL-04', 'Lashkar Police Station', 'POLICE', 12.3160, 76.6380,
    'Lashkar Mohalla, Mysuru', 'Lashkar Mohalla', 'BUSY', 20,
    ['PATROL']),
  r('POL-05', 'Hebbal Police Station', 'POLICE', 12.3350, 76.6360,
    'Hebbal, Mysuru', 'Hebbal', 'AVAILABLE', 15,
    ['PATROL']),
  r('POL-06', 'Saraswathipuram Police Station', 'POLICE', 12.2980, 76.6370,
    'Saraswathipuram, Mysuru', 'Saraswathipuram', 'AVAILABLE', 15,
    ['PATROL']),

  // ── Fire Stations ─────────────────────────────────────────────────
  r('FIR-01', 'Mysuru City Fire Station No.1', 'FIRE_STATION', 12.3090, 76.6540,
    'Near Town Hall, Mysuru', 'Central Mysuru', 'AVAILABLE', 6,
    ['ENGINE', 'LADDER', 'RESCUE']),
  r('FIR-02', 'Fire Station No.2 Hebbal', 'FIRE_STATION', 12.3360, 76.6370,
    'Hebbal Industrial Area, Mysuru', 'Hebbal', 'AVAILABLE', 4,
    ['ENGINE', 'HAZMAT']),
  r('FIR-03', 'Fire Station No.3 Srirampura', 'FIRE_STATION', 12.3180, 76.6610,
    'Srirampura, Mysuru', 'Srirampura', 'BUSY', 4,
    ['ENGINE']),
  r('FIR-04', 'Fire Station No.4 Jayalakshmipuram', 'FIRE_STATION', 12.3200, 76.6350,
    'Jayalakshmipuram, Mysuru', 'Jayalakshmipuram', 'AVAILABLE', 3,
    ['ENGINE', 'RESCUE']),

  // ── Blood Banks ───────────────────────────────────────────────────
  r('BLD-01', 'JSS Blood Bank', 'BLOOD_BANK', 12.3195, 76.6133,
    'JSS Hospital Campus, Mysuru', 'JSS Campus', 'AVAILABLE', 500,
    ['ALL_TYPES', 'EMERGENCY']),
  r('BLD-02', 'Red Cross Blood Bank Mysuru', 'BLOOD_BANK', 12.3075, 76.6530,
    'Ashoka Road, Mysuru', 'Central Mysuru', 'AVAILABLE', 300,
    ['ALL_TYPES']),
  r('BLD-03', 'Apollo Blood Bank', 'BLOOD_BANK', 12.3347, 76.6485,
    'Apollo BGS Hospital, Mysuru', 'Vani Vilas Mohalla', 'BUSY', 200,
    ['ALL_TYPES', 'PLATELETS']),
  r('BLD-04', 'Government Hospital Blood Bank', 'BLOOD_BANK', 12.3083, 76.6556,
    'Wenlock Hospital, Mysuru', 'Hampankatta', 'AVAILABLE', 400,
    ['ALL_TYPES']),
];
