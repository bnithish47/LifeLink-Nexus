import { apiClient } from './client';

// ── Types ─────────────────────────────────────────────────────────────────

export interface Hospital {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  address: string;
  phone: string;
  totalBeds: number;
  availableBeds: number;
  icuBeds: number;
  traumaLevel: number;
  activeStatus: boolean;
  createdAt: string;
  updatedAt: string;
}

// ── API Functions ─────────────────────────────────────────────────────────

export async function listHospitals(): Promise<{
  hospitals: Hospital[];
  count: number;
}> {
  return apiClient.get<{ hospitals: Hospital[]; count: number }>('/hospitals');
}
