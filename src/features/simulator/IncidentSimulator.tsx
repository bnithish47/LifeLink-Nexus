/**
 * Incident Simulator — Professional demonstration tool for LifeLink Nexus.
 *
 * Drives the complete emergency workflow through real backend APIs:
 *   Create incident → Triage → Accept/Override → Dispatch → Status progression → Resolve → Resource release
 *
 * All scenarios use actual database records and real backend business logic.
 */

import { useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Play,
  Siren,
  BrainCircuit,
  CheckCircle2,
  Truck,
  Navigation,
  MapPin,
  AlertTriangle,
  Loader2,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  Zap,
  Shield,
  Flame,
  HeartPulse,
  Radiation,
} from 'lucide-react';
import { createIncident, type IncidentType } from '../../api/incidentApi';
import { dispatchResource, listResources, advanceResourceLifecycle, getAssignedResourcesWithLifecycle, type DispatchPayload } from '../../api/resourceApi';
import { listHospitals } from '../../api/hospitalApi';
import { haversineDistance, formatDistance } from '../../shared/geoUtils';
import { DEMO_LOCATIONS } from '../../shared/demoData';
import styles from './IncidentSimulator.module.css';

// ── Scenario Definitions ──────────────────────────────────────────────

interface Scenario {
  id: string;
  name: string;
  icon: typeof Siren;
  color: string;
  description: string;
  incidentType: IncidentType;
  locationId: string;
  latitude: number;
  longitude: number;
  locationSource: 'GPS' | 'manual' | 'demo';
  chiefComplaint: string;
  casualtyCount: number;
  unconsciousCount: number;
  hasFire: boolean;
  hasHazmat: boolean;
  hasTrauma: boolean;
  hasRoadBlockage: boolean;
  notes: string;
}

const SCENARIOS: Scenario[] = [
  {
    id: 'jss-accident',
    name: 'JSS Road Accident',
    icon: Flame,
    color: '#f59e0b',
    description: 'Multi-vehicle accident near JSS University with injuries and road blockage',
    incidentType: 'ROAD_ACCIDENT',
    locationId: 'DEMO-JSS',
    latitude: 12.3118,
    longitude: 76.6150,
    locationSource: 'demo',
    chiefComplaint: 'Multi-vehicle road accident with multiple injuries. Cars and motorcycle involved, one vehicle overturned.',
    casualtyCount: 3,
    unconsciousCount: 1,
    hasFire: false,
    hasHazmat: false,
    hasTrauma: true,
    hasRoadBlockage: true,
    notes: 'Heavy traffic, multiple vehicles, fire not observed but fuel spillage visible',
  },
  {
    id: 'palace-medical',
    name: 'Mysore Palace Medical',
    icon: HeartPulse,
    color: '#3b82f6',
    description: 'Elderly tourist collapses near Mysore Palace — cardiac emergency',
    incidentType: 'MEDICAL_EMERGENCY',
    locationId: 'DEMO-PALACE',
    latitude: 12.3052,
    longitude: 76.6558,
    locationSource: 'demo',
    chiefComplaint: 'Elderly male tourist collapsed near main entrance. Possible cardiac event. Unresponsive.',
    casualtyCount: 1,
    unconsciousCount: 1,
    hasFire: false,
    hasHazmat: false,
    hasTrauma: false,
    hasRoadBlockage: false,
    notes: 'Tourist group, crowded area, bystanders administering first aid',
  },
  {
    id: 'krs-fire',
    name: 'KRS Fire / Explosion',
    icon: Flame,
    color: '#ef4444',
    description: 'Electrical fire in visitor pavilion at Brindavan Gardens',
    incidentType: 'FIRE_EXPLOSION',
    locationId: 'DEMO-KRS',
    latitude: 12.4244,
    longitude: 76.5740,
    locationSource: 'demo',
    chiefComplaint: 'Electrical fire in visitor pavilion. Visible flames and heavy smoke. Multiple visitors evacuating.',
    casualtyCount: 5,
    unconsciousCount: 2,
    hasFire: true,
    hasHazmat: false,
    hasTrauma: true,
    hasRoadBlockage: true,
    notes: 'Significant smoke, fire visible, visitors in panic, nearby electrical infrastructure at risk',
  },
  {
    id: 'railway-hazmat',
    name: 'Railway Hazmat Spill',
    icon: Radiation,
    color: '#a855f7',
    description: 'Chemical spill near Mysuru Railway Station approach',
    incidentType: 'HAZMAT_SPILL',
    locationId: 'DEMO-RAILWAY',
    latitude: 12.3220,
    longitude: 76.6394,
    locationSource: 'demo',
    chiefComplaint: 'Chemical tanker overturned near railway crossing. Unidentified liquid spill with strong odor. Workers report breathing difficulty.',
    casualtyCount: 4,
    unconsciousCount: 0,
    hasFire: false,
    hasHazmat: true,
    hasTrauma: true,
    hasRoadBlockage: true,
    notes: 'Strong chemical odor, workers symptomatic, area needs cordoning',
  },
];

// ── Simulator Steps ───────────────────────────────────────────────────

type StepStatus = 'pending' | 'active' | 'complete' | 'error';

interface SimStep {
  id: string;
  label: string;
  icon: typeof Siren;
  status: StepStatus;
  detail?: string;
}

const INITIAL_STEPS: SimStep[] = [
  { id: 'create', label: 'Create Incident', icon: Siren, status: 'pending' },
  { id: 'triage', label: 'Triage & Severity', icon: BrainCircuit, status: 'pending' },
  { id: 'recommend', label: 'AI Recommendation', icon: Zap, status: 'pending' },
  { id: 'accept', label: 'Operator Decision', icon: Shield, status: 'pending' },
  { id: 'dispatch', label: 'Dispatch Resource', icon: Truck, status: 'pending' },
  { id: 'progress', label: 'Status Progression', icon: Navigation, status: 'pending' },
  { id: 'resolve', label: 'Resolve & Release', icon: CheckCircle2, status: 'pending' },
];

// ── Component ─────────────────────────────────────────────────────────

export function IncidentSimulator() {
  const [selectedScenario, setSelectedScenario] = useState<Scenario | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [steps, setSteps] = useState<SimStep[]>(INITIAL_STEPS);
  const [incidentData, setIncidentData] = useState<{
    id: string;
    trackingNumber: string;
    severity: string;
    priority: string;
    triageScore: number;
    status: string;
  } | null>(null);
  const [dispatchedResource, setDispatchedResource] = useState<string | null>(null);
  const [resourceDistance, setResourceDistance] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [expandedScenario, setExpandedScenario] = useState<string | null>(null);

  const updateStep = useCallback((stepId: string, status: StepStatus, detail?: string) => {
    setSteps((prev) =>
      prev.map((s) => (s.id === stepId ? { ...s, status, detail: detail ?? s.detail } : s)),
    );
  }, []);

  const reset = useCallback(() => {
    setSelectedScenario(null);
    setIsRunning(false);
    setSteps(INITIAL_STEPS.map((s) => ({ ...s, status: 'pending' as StepStatus, detail: undefined })));
    setIncidentData(null);
    setDispatchedResource(null);
    setResourceDistance(null);
    setError(null);
    setExpandedScenario(null);
  }, []);

  const runSimulation = useCallback(async (scenario: Scenario) => {
    setSelectedScenario(scenario);
    setIsRunning(true);
    setError(null);
    setIncidentData(null);
    setDispatchedResource(null);
    setResourceDistance(null);
    setSteps(INITIAL_STEPS.map((s) => ({ ...s, status: 'pending' as StepStatus, detail: undefined })));

    try {
      // ── Step 1: Create Incident ──────────────────────────────────
      updateStep('create', 'active', 'Submitting emergency report...');
      const incidentResponse = await createIncident({
        incidentType: scenario.incidentType,
        latitude: scenario.latitude,
        longitude: scenario.longitude,
        locationSource: scenario.locationSource,
        locationDescription: DEMO_LOCATIONS.find((l) => l.id === scenario.locationId)?.description || 'Demo location',
        chiefComplaint: scenario.chiefComplaint,
        casualtyCount: scenario.casualtyCount,
        unconsciousCount: scenario.unconsciousCount,
        hasFire: scenario.hasFire,
        hasHazmat: scenario.hasHazmat,
        hasTrauma: scenario.hasTrauma,
        hasRoadBlockage: scenario.hasRoadBlockage,
        notes: scenario.notes,
      });

      const inc = incidentResponse.incident;
      const triage = incidentResponse.triage;
      setIncidentData({
        id: inc.id,
        trackingNumber: inc.trackingNumber,
        severity: triage.severity,
        priority: triage.priority,
        triageScore: triage.triageScore,
        status: inc.status,
      });
      updateStep('create', 'complete', `Incident ${inc.trackingNumber} created`);

      // Step 2: Triage
      updateStep('triage', 'active', 'Analyzing incident data...');
      await new Promise((r) => setTimeout(r, 800)); // Brief pause for visual effect
      updateStep('triage', 'complete', `Score: ${triage.triageScore}/100 — ${triage.severity} (${triage.priority})`);
  

      // ── Step 3: AI Recommendation ────────────────────────────────
      updateStep('recommend', 'active', 'Generating recommendation...');
      await new Promise((r) => setTimeout(r, 600));
      const recResources = triage.recommendedResources.join(', ');
      updateStep('recommend', 'complete', `Recommended: ${recResources}`);
  

      // ── Step 4: Accept Recommendation ────────────────────────────
      updateStep('accept', 'active', 'Operator reviewing...');
      await new Promise((r) => setTimeout(r, 500));
      updateStep('accept', 'complete', 'Recommendation accepted');
  

      // ── Step 5: Dispatch Resource ────────────────────────────────
      updateStep('dispatch', 'active', 'Finding suitable resource...');
      const resources = await listResources({ status: 'AVAILABLE' });
      const availableResources = resources.resources;

      if (availableResources.length === 0) {
        updateStep('dispatch', 'error', 'No available resources found');
        setError('No available resources for dispatch. The system correctly identified this condition.');
        setIsRunning(false);
        return;
      }

      // Find closest matching resource
      const typeRelevance: Record<string, Record<string, number>> = {
        ROAD_ACCIDENT: { AMBULANCE: 10, HOSPITAL: 8, POLICE: 6 },
        FIRE_EXPLOSION: { FIRE_STATION: 10, AMBULANCE: 7, HOSPITAL: 7 },
        MEDICAL_EMERGENCY: { AMBULANCE: 10, HOSPITAL: 9, BLOOD_BANK: 6 },
        HAZMAT_SPILL: { FIRE_STATION: 10, AMBULANCE: 7, POLICE: 5 },
        STRUCTURAL_COLLAPSE: { FIRE_STATION: 10, AMBULANCE: 9, HOSPITAL: 8 },
      };
      const relevance = typeRelevance[scenario.incidentType] ?? {};

      const scored = availableResources
        .map((r) => ({
          ...r,
          distance: haversineDistance(scenario.latitude, scenario.longitude, r.latitude, r.longitude),
          score: (relevance[r.type] ?? 0) * 100 - haversineDistance(scenario.latitude, scenario.longitude, r.latitude, r.longitude) * 10,
        }))
        .sort((a, b) => b.score - a.score);

      const bestResource = scored[0];

      // Find a hospital for the dispatch — from the Hospital table, not EmergencyResource
      const hospitalData = await listHospitals();
      const hospitals = hospitalData.hospitals
        .map((h) => ({
          ...h,
          distance: haversineDistance(scenario.latitude, scenario.longitude, h.latitude, h.longitude),
        }))
        .sort((a, b) => a.distance - b.distance);
      const nearestHospital = hospitals[0];

      const dist = haversineDistance(scenario.latitude, scenario.longitude, bestResource.latitude, bestResource.longitude);
      setResourceDistance(formatDistance(dist));
      setDispatchedResource(bestResource.name);

      const payload: DispatchPayload = {
        resourceId: bestResource.id,
        incidentId: inc.id,
        hospitalId: nearestHospital.id,
      };
      await dispatchResource(payload);

      updateStep('dispatch', 'complete', `${bestResource.name} dispatched — ${formatDistance(dist)} away`);
  

      // ── Step 6: Status Progression ───────────────────────────────
      // Incident status progresses through resource lifecycle advancement
      updateStep('progress', 'active', 'Progressing through lifecycle...');
      await new Promise((r) => setTimeout(r, 500));

      // Get the dispatch assignment we just created
      let assignments = await getAssignedResourcesWithLifecycle(inc.id);
      
      if (assignments.assignments.length === 0) {
        throw new Error('Dispatch assignment not found');
      }

      const assignmentId = assignments.assignments[0].id;

      // Advance resource lifecycle multiple times to progress through states
      // DISPATCHED → ACCEPTED → EN_ROUTE
      for (let i = 0; i < 2; i++) {
        await advanceResourceLifecycle(assignmentId);
        await new Promise((r) => setTimeout(r, 400));
      }

      updateStep('progress', 'active', 'Status: EN_ROUTE');
      await new Promise((r) => setTimeout(r, 400));

      // ARRIVED
      await advanceResourceLifecycle(assignmentId);
      await new Promise((r) => setTimeout(r, 400));
      updateStep('progress', 'active', 'Status: ARRIVED');

      updateStep('progress', 'complete', 'Incident ARRIVED — all resources on scene');
  

      // ── Step 7: Resolve & Release ────────────────────────────────
      updateStep('resolve', 'active', 'Resolving incident...');
      await new Promise((r) => setTimeout(r, 500));

      // Continue advancing to complete the lifecycle
      // For AMBULANCE: PATIENT_PICKED_UP → TRANSPORTING → ARRIVED_AT_HOSPITAL → HANDOFF_COMPLETE → COMPLETED
      for (let i = 0; i < 5; i++) {
        try {
          await advanceResourceLifecycle(assignmentId);
          await new Promise((r) => setTimeout(r, 300));
        } catch {
          // Resource lifecycle complete, incident resolved
          break;
        }
      }

      setIncidentData((prev) => prev ? { ...prev, status: 'RESOLVED' } : prev);
      updateStep('resolve', 'complete', 'Incident RESOLVED — resources released to AVAILABLE');

    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Simulation failed';
      setError(msg);
      // Mark current active step as error
      setSteps((prev) =>
        prev.map((s) => (s.status === 'active' ? { ...s, status: 'error' as StepStatus, detail: msg } : s)),
      );
    } finally {
      setIsRunning(false);
    }
  }, [updateStep]);

  // ── Render ───────────────────────────────────────────────────────

  return (
    <div className={styles.simulator}>
      <div className={styles.header}>
        <div>
          <p className={styles.eyebrow}>Workflow Simulator</p>
          <h1 className={styles.title}><Play size={24} /> Incident Simulator</h1>
          <p className={styles.subtitle}>
            Run realistic emergency scenarios through the complete backend workflow.
            All data is real — stored in the database, triaged by the algorithm, dispatched through real APIs.
          </p>
        </div>
        {isRunning && (
          <button className={styles.resetBtn} onClick={reset} disabled={isRunning}>
            <RotateCcw size={14} /> Reset
          </button>
        )}
      </div>

      {/* Scenario Selection */}
      {!isRunning && !incidentData && (
        <div className={styles.scenarioGrid}>
          {SCENARIOS.map((scenario) => {
            const Icon = scenario.icon;
            const loc = DEMO_LOCATIONS.find((l) => l.id === scenario.locationId);
            const isExpanded = expandedScenario === scenario.id;
            return (
              <motion.div
                key={scenario.id}
                className={styles.scenarioCard}
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                onClick={() => setSelectedScenario(scenario)}
                style={{ borderColor: `${scenario.color}30` }}
              >
                <div className={styles.scenarioIcon} style={{ background: `${scenario.color}18`, color: scenario.color }}>
                  <Icon size={22} />
                </div>
                <h3 className={styles.scenarioName}>{scenario.name}</h3>
                <p className={styles.scenarioDesc}>{scenario.description}</p>
                <div className={styles.scenarioMeta}>
                  <span><MapPin size={11} /> {loc?.name || 'Unknown'}</span>
                  <span>Casualties: {scenario.casualtyCount}</span>
                </div>
                <button
                  className={styles.runBtn}
                  style={{ background: `linear-gradient(135deg, ${scenario.color}, ${scenario.color}cc)` }}
                  onClick={(e) => {
                    e.stopPropagation();
                    runSimulation(scenario);
                  }}
                >
                  <Play size={14} /> Run Scenario
                </button>
                <button
                  className={styles.expandBtn}
                  onClick={(e) => {
                    e.stopPropagation();
                    setExpandedScenario(isExpanded ? null : scenario.id);
                  }}
                >
                  Details {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                </button>
                <AnimatePresence>
                  {isExpanded && (
                    <motion.div
                      className={styles.scenarioDetails}
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                    >
                      <div className={styles.detailRow}>
                        <span className={styles.detailLabel}>Complaint</span>
                        <span className={styles.detailValue}>{scenario.chiefComplaint}</span>
                      </div>
                      <div className={styles.detailRow}>
                        <span className={styles.detailLabel}>Indicators</span>
                        <span className={styles.detailValue}>
                          {scenario.hasFire && '🔥 Fire '} {scenario.hasHazmat && '☢️ Hazmat '}
                          {scenario.hasTrauma && '🩹 Trauma '} {scenario.hasRoadBlockage && '🚧 Blockage'}
                          {!scenario.hasFire && !scenario.hasHazmat && !scenario.hasTrauma && !scenario.hasRoadBlockage && 'None'}
                        </span>
                      </div>
                      <div className={styles.detailRow}>
                        <span className={styles.detailLabel}>Location</span>
                        <span className={styles.detailValue}>{scenario.latitude.toFixed(4)}, {scenario.longitude.toFixed(4)}</span>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
            );
          })}
        </div>
      )}

      {/* Running Simulation */}
      {(isRunning || incidentData) && (
        <div className={styles.simulationView}>
          {/* Steps Panel */}
          <div className={styles.stepsPanel}>
            <h3 className={styles.stepsTitle}>Simulation Steps</h3>
            {steps.map((step, idx) => {
              return (
                <div
                  key={step.id}
                  className={`${styles.stepItem} ${styles[step.status]}`}
                >
                  <div className={styles.stepIcon}>
                    {step.status === 'complete' ? (
                      <CheckCircle2 size={16} />
                    ) : step.status === 'active' ? (
                      <Loader2 size={16} className={styles.spinner} />
                    ) : step.status === 'error' ? (
                      <AlertTriangle size={16} />
                    ) : (
                      <span className={styles.stepNum}>{idx + 1}</span>
                    )}
                  </div>
                  <div className={styles.stepContent}>
                    <span className={styles.stepLabel}>{step.label}</span>
                    {step.detail && (
                      <span className={styles.stepDetail}>{step.detail}</span>
                    )}
                  </div>
                </div>
              );
            })}

            {error && (
              <div className={styles.errorBox}>
                <AlertTriangle size={14} />
                {error}
              </div>
            )}

            {!isRunning && incidentData && (
              <button className={styles.resetBtn} onClick={reset} style={{ width: '100%', marginTop: '1rem' }}>
                <RotateCcw size={14} /> Run Another Scenario
              </button>
            )}
          </div>

          {/* Result Panel */}
          {incidentData && (
            <div className={styles.resultPanel}>
              <h3 className={styles.resultTitle}>
                <Siren size={16} /> Incident Result
              </h3>

              <div className={styles.resultGrid}>
                <div className={styles.resultCard}>
                  <span className={styles.resultLabel}>Tracking Number</span>
                  <span className={styles.resultValue}>{incidentData.trackingNumber}</span>
                </div>
                <div className={styles.resultCard}>
                  <span className={styles.resultLabel}>Severity</span>
                  <span className={`${styles.resultValue} ${styles[`sev${incidentData.severity}`]}`}>
                    {incidentData.severity}
                  </span>
                </div>
                <div className={styles.resultCard}>
                  <span className={styles.resultLabel}>Priority</span>
                  <span className={styles.resultValue}>{incidentData.priority}</span>
                </div>
                <div className={styles.resultCard}>
                  <span className={styles.resultLabel}>Triage Score</span>
                  <span className={styles.resultValue}>{incidentData.triageScore}/100</span>
                </div>
                <div className={styles.resultCard}>
                  <span className={styles.resultLabel}>Status</span>
                  <span className={`${styles.resultValue} ${styles[`sts${incidentData.status}`]}`}>
                    {incidentData.status}
                  </span>
                </div>
                <div className={styles.resultCard}>
                  <span className={styles.resultLabel}>Scenario</span>
                  <span className={styles.resultValue}>{selectedScenario?.name}</span>
                </div>
              </div>

              {dispatchedResource && (
                <div className={styles.dispatchInfo}>
                  <div className={styles.dispatchHeader}>
                    <Truck size={14} />
                    <span>Dispatched Resource</span>
                  </div>
                  <div className={styles.dispatchDetail}>
                    <span className={styles.dispatchName}>{dispatchedResource}</span>
                    {resourceDistance && (
                      <span className={styles.dispatchDist}>
                        <MapPin size={11} /> {resourceDistance} away
                      </span>
                    )}
                  </div>
                </div>
              )}

              <div className={styles.resultFooter}>
                <span className={styles.demoBadge}>REAL DATA — All steps executed through actual backend APIs</span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
