/**
 * ── Resource Response Types & UI Metadata ────────────────────────────────
 *
 * Frontend types and display metadata for the response simulation.
 * Workflows are defined on the backend; these types mirror them for the UI.
 *
 * Role-specific workflows:
 *   Ambulance:    Dispatched → Accepted → En Route → Arrived → Patient Picked Up → Completed
 *   Hospital:     Alerted → Bed Reserved → Ready to Receive → Patient Received → Completed
 *   Police:       Alerted → Acknowledged → En Route → Arrived → Scene Secured → Completed
 *   Fire Station: Alerted → Acknowledged → En Route → Arrived → Rescue Completed → Completed
 *   Blood Bank:   Requested → Availability Checked → Reserved → Ready for Delivery → Completed
 */

// ── Status Display Metadata ─────────────────────────────────────────────

export interface StatusMeta {
  label: string;
  color: string;
  bgColor: string;
  borderColor: string;
  icon: string;
  pulse: boolean;
}

export const STATUS_META: Record<string, StatusMeta> = {
  // Generic / initial
  PENDING:                { label: 'Pending',              color: '#94a3b8', bgColor: 'rgba(148,163,184,0.1)',  borderColor: 'rgba(148,163,184,0.25)', icon: '⏳', pulse: false },
  AVAILABLE:              { label: 'Available',            color: '#22c55e', bgColor: 'rgba(34,197,94,0.12)',   borderColor: 'rgba(34,197,94,0.3)',    icon: '🟢', pulse: false },
  COMPLETED:              { label: 'Completed',            color: '#4ade80', bgColor: 'rgba(34,197,94,0.15)',   borderColor: 'rgba(34,197,94,0.3)',    icon: '✅', pulse: false },
  UNAVAILABLE:            { label: 'Unavailable',          color: '#ef4444', bgColor: 'rgba(239,68,68,0.1)',    borderColor: 'rgba(239,68,68,0.25)',   icon: '🔴', pulse: false },

  // Ambulance
  DISPATCHED:             { label: 'Dispatched',           color: '#3b82f6', bgColor: 'rgba(59,130,246,0.12)',  borderColor: 'rgba(59,130,246,0.3)',   icon: '🚑', pulse: false },
  ACCEPTED:               { label: 'Accepted',             color: '#8b5cf6', bgColor: 'rgba(139,92,246,0.12)',  borderColor: 'rgba(139,92,246,0.3)',   icon: '✅', pulse: false },
  EN_ROUTE:               { label: 'En Route',             color: '#f59e0b', bgColor: 'rgba(245,158,11,0.12)',  borderColor: 'rgba(245,158,11,0.3)',   icon: '🟡', pulse: true  },
  ARRIVED:                { label: 'Arrived',              color: '#22c55e', bgColor: 'rgba(34,197,94,0.12)',   borderColor: 'rgba(34,197,94,0.3)',    icon: '🟢', pulse: false },
  PATIENT_PICKED_UP:      { label: 'Patient Picked Up',    color: '#06b6d4', bgColor: 'rgba(6,182,212,0.12)',   borderColor: 'rgba(6,182,212,0.3)',    icon: '🏥', pulse: false },

  // Hospital
  ALERTED:                { label: 'Alerted',              color: '#3b82f6', bgColor: 'rgba(59,130,246,0.12)',  borderColor: 'rgba(59,130,246,0.3)',   icon: '📡', pulse: false },
  BED_RESERVED:           { label: 'Bed Reserved',         color: '#8b5cf6', bgColor: 'rgba(139,92,246,0.12)',  borderColor: 'rgba(139,92,246,0.3)',   icon: '🛏️', pulse: false },
  READY_TO_RECEIVE:       { label: 'Ready to Receive',     color: '#22c55e', bgColor: 'rgba(34,197,94,0.12)',   borderColor: 'rgba(34,197,94,0.3)',    icon: '🟢', pulse: false },
  PATIENT_RECEIVED:       { label: 'Patient Received',     color: '#10b981', bgColor: 'rgba(16,185,129,0.12)',  borderColor: 'rgba(16,185,129,0.3)',   icon: '🏥', pulse: false },

  // Police / Fire
  ACKNOWLEDGED:           { label: 'Acknowledged',         color: '#8b5cf6', bgColor: 'rgba(139,92,246,0.12)',  borderColor: 'rgba(139,92,246,0.3)',   icon: '✅', pulse: false },
  SCENE_SECURED:          { label: 'Scene Secured',        color: '#22c55e', bgColor: 'rgba(34,197,94,0.12)',   borderColor: 'rgba(34,197,94,0.3)',    icon: '🟢', pulse: false },
  RESCUE_COMPLETED:       { label: 'Rescue Completed',     color: '#22c55e', bgColor: 'rgba(34,197,94,0.12)',   borderColor: 'rgba(34,197,94,0.3)',    icon: '🚒', pulse: false },

  // Blood bank
  REQUESTED:              { label: 'Blood Requested',      color: '#3b82f6', bgColor: 'rgba(59,130,246,0.12)',  borderColor: 'rgba(59,130,246,0.3)',   icon: '🩸', pulse: false },
  AVAILABILITY_CHECKED:   { label: 'Availability Checked', color: '#8b5cf6', bgColor: 'rgba(139,92,246,0.12)',  borderColor: 'rgba(139,92,246,0.3)',   icon: '🔍', pulse: false },
  BLOOD_RESERVED:         { label: 'Blood Reserved',       color: '#a78bfa', bgColor: 'rgba(139,92,246,0.12)',  borderColor: 'rgba(139,92,246,0.3)',   icon: '🟣', pulse: false },
  READY_FOR_DELIVERY:     { label: 'Ready for Delivery',   color: '#22c55e', bgColor: 'rgba(34,197,94,0.12)',   borderColor: 'rgba(34,197,94,0.3)',    icon: '📦', pulse: false },
};

// ── Resource Type Display ──────────────────────────────────────────────

export const RESOURCE_TYPE_LABELS: Record<string, string> = {
  AMBULANCE: '🚑 Ambulance',
  HOSPITAL: '🏥 Hospital',
  POLICE: '🚔 Police',
  FIRE_STATION: '🚒 Fire Station',
  BLOOD_BANK: '🩸 Blood Bank',
};

export const RESOURCE_TYPE_ICONS: Record<string, string> = {
  AMBULANCE: '🚑',
  HOSPITAL: '🏥',
  POLICE: '🚔',
  FIRE_STATION: '🚒',
  BLOOD_BANK: '🩸',
};

// ── Category Determination ────────────────────────────────────────────

export function isCompleteStatus(status: string): boolean {
  return status === 'COMPLETED';
}

export function isActiveStatus(status: string): boolean {
  return !['PENDING', 'AVAILABLE', 'COMPLETED', 'UNAVAILABLE'].includes(status);
}

export function getWorkflowProgress(stepIndex: number, totalSteps: number): number {
  if (totalSteps <= 0) return 0;
  return Math.round((stepIndex / (totalSteps - 1)) * 100);
}

// ── Blood Bank Helpers ────────────────────────────────────────────────

export function getRandomBloodGroup(): string {
  const groups = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
  return groups[Math.floor(Math.random() * groups.length)];
}

export function getRandomUnits(): number {
  return Math.floor(Math.random() * 10) + 2;
}
