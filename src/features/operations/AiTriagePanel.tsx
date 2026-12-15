import { useEffect, useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  BrainCircuit,
  CheckCircle2,
  XCircle,
  Shield,
  AlertTriangle,
  Truck,
  Loader2,
  ChevronDown,
  ChevronUp,
  Info,
  X,
} from 'lucide-react';
import {
  generateRecommendation,
  getRecommendation,
  acceptRecommendation,
  overrideRecommendation,
  type TriageRecommendation,
} from '../../api/aiTriageApi';
import styles from './AiTriagePanel.module.css';

// ── Props ─────────────────────────────────────────────────────────────────

interface AiTriagePanelProps {
  incidentId: string;
  incidentType: string;
  onDecisionMade?: () => void;
}

// ── Severity/Priority Colors ──────────────────────────────────────────────

const SEVERITY_CONFIG: Record<string, { color: string; bg: string }> = {
  CRITICAL: { color: '#ef4444', bg: 'rgba(239,68,68,0.12)' },
  HIGH: { color: '#f59e0b', bg: 'rgba(245,158,11,0.12)' },
  MEDIUM: { color: '#3b82f6', bg: 'rgba(59,130,246,0.12)' },
  LOW: { color: '#22c55e', bg: 'rgba(34,197,94,0.12)' },
};

const RESOURCE_ICONS: Record<string, string> = {
  AMBULANCE: '🚑',
  FIRE_STATION: '🚒',
  POLICE: '🚔',
  HAZMAT_UNIT: '☢️',
  TRAUMA_TEAM: '🏥',
  BLOOD_BANK: '🩸',
};

// ── Component ─────────────────────────────────────────────────────────────

export function AiTriagePanel({ incidentId, incidentType, onDecisionMade }: AiTriagePanelProps) {
  const [recommendation, setRecommendation] = useState<TriageRecommendation | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Accept/Override states
  const [showOverrideModal, setShowOverrideModal] = useState(false);
  const [overrideSeverity, setOverrideSeverity] = useState('MEDIUM');
  const [overridePriority, setOverridePriority] = useState('ESI_3');
  const [overrideReason, setOverrideReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [decisionSuccess, setDecisionSuccess] = useState<string | null>(null);
  const [decisionError, setDecisionError] = useState<string | null>(null);

  // Expand/collapse factors
  const [showFactors, setShowFactors] = useState(false);

  // Fetch or generate recommendation
  const fetchRecommendation = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);
      // Try to get existing recommendation first
      const existing = await getRecommendation(incidentId);
      if (existing) {
        setRecommendation(existing);
      } else {
        // Generate new recommendation
        const newRec = await generateRecommendation(incidentId);
        setRecommendation(newRec);
      }
    } catch {
      setError('Failed to load AI recommendation.');
    } finally {
      setIsLoading(false);
    }
  }, [incidentId]);

  useEffect(() => {
    fetchRecommendation();
  }, [fetchRecommendation]);

  // Handle regenerate
  const handleRegenerate = async () => {
    try {
      setIsGenerating(true);
      setError(null);
      const newRec = await generateRecommendation(incidentId);
      setRecommendation(newRec);
    } catch {
      setError('Failed to generate new recommendation.');
    } finally {
      setIsGenerating(false);
    }
  };

  // Handle accept
  const handleAccept = async () => {
    if (!recommendation) return;
    try {
      setIsSubmitting(true);
      setDecisionError(null);
      setDecisionSuccess(null);
      await acceptRecommendation(recommendation.id);
      setRecommendation((prev) => prev ? { ...prev, humanAction: 'ACCEPTED' } : prev);
      setDecisionSuccess('Recommendation accepted. Incident priority/severity updated.');
      onDecisionMade?.();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to accept recommendation.';
      setDecisionError(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle override submit
  const handleOverrideSubmit = async () => {
    if (!recommendation) return;
    if (overrideReason.trim().length < 10) {
      setDecisionError('Override reason must be at least 10 characters.');
      return;
    }
    try {
      setIsSubmitting(true);
      setDecisionError(null);
      await overrideRecommendation(recommendation.id, {
        severity: overrideSeverity,
        priority: overridePriority,
        overrideReason: overrideReason.trim(),
      });
      setRecommendation((prev) => prev ? {
        ...prev,
        humanAction: 'OVERRIDDEN',
        recommendedSeverity: overrideSeverity,
        recommendedPriority: overridePriority,
      } : prev);
      setShowOverrideModal(false);
      setOverrideReason('');
      setDecisionSuccess('Recommendation overridden. Incident updated with operator decision.');
      onDecisionMade?.();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to override recommendation.';
      setDecisionError(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  // ── Render ─────────────────────────────────────────────────────────

  if (isLoading) {
    return (
      <div className={styles.panel}>
        <div className={styles.panelHeader}>
          <div className={styles.panelTitle}>
            <BrainCircuit size={16} />
            <span>AI Triage Recommendation</span>
          </div>
          <span className={styles.loadingBadge}>
            <Loader2 size={12} className={styles.spinner} /> Analyzing…
          </span>
        </div>
        <div className={styles.loadingState}>
          <Loader2 size={20} className={styles.spinner} />
          <span>Generating triage recommendation…</span>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className={styles.panel}>
        <div className={styles.panelHeader}>
          <div className={styles.panelTitle}>
            <BrainCircuit size={16} />
            <span>AI Triage Recommendation</span>
          </div>
        </div>
        <div className={styles.errorState}>
          <AlertTriangle size={16} />
          <span>{error}</span>
          <button onClick={fetchRecommendation} className={styles.retryBtn}>Retry</button>
        </div>
      </div>
    );
  }

  if (!recommendation) {
    return (
      <div className={styles.panel}>
        <div className={styles.panelHeader}>
          <div className={styles.panelTitle}>
            <BrainCircuit size={16} />
            <span>AI Triage Recommendation</span>
          </div>
        </div>
        <div className={styles.emptyState}>
          <BrainCircuit size={24} />
          <span>No recommendation available</span>
        </div>
      </div>
    );
  }

  const status = recommendation.humanAction || 'PENDING';
  const isPending = status === 'PENDING';
  const isAccepted = status === 'ACCEPTED';
  const isOverridden = status === 'OVERRIDDEN';
  const sevConfig = SEVERITY_CONFIG[recommendation.recommendedSeverity] || SEVERITY_CONFIG.MEDIUM;

  return (
    <div className={styles.panel}>
      {/* ── Header ──────────────────────────────────────────────────── */}
      <div className={styles.panelHeader}>
        <div className={styles.panelTitle}>
          <BrainCircuit size={16} />
          <span>AI Triage Recommendation</span>
        </div>
        <div className={styles.headerBadges}>
          {isPending && (
            <span className={`${styles.statusBadge} ${styles.statusPending}`}>
              <Loader2 size={10} className={styles.spinnerSmall} /> Pending Review
            </span>
          )}
          {isAccepted && (
            <span className={`${styles.statusBadge} ${styles.statusAccepted}`}>
              <CheckCircle2 size={10} /> Accepted
            </span>
          )}
          {isOverridden && (
            <span className={`${styles.statusBadge} ${styles.statusOverridden}`}>
              <XCircle size={10} /> Overridden
            </span>
          )}
          <span className={styles.versionBadge}>v1.0</span>
        </div>
      </div>

      {/* ── Safety Banner ──────────────────────────────────────────── */}        <div className={styles.safetyBanner}>
          <Info size={12} />
          <span>Decision-support tool for {incidentType.replace(/_/g, ' ').toLowerCase()} incident — not a substitute for professional emergency judgment</span>
        </div>

      {/* ── Decision Success/Error ─────────────────────────────────── */}
      <AnimatePresence>
        {decisionSuccess && (
          <motion.div
            className={styles.successMsg}
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
          >
            <CheckCircle2 size={14} /> {decisionSuccess}
          </motion.div>
        )}
        {decisionError && (
          <motion.div
            className={styles.errorMsg}
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
          >
            <AlertTriangle size={14} /> {decisionError}
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Recommendation Card ─────────────────────────────────────── */}
      <div className={styles.recCard}>
        {/* Severity + Priority */}
        <div className={styles.recRow}>
          <div
            className={styles.recSeverity}
            style={{ background: sevConfig.bg, color: sevConfig.color, borderColor: sevConfig.color }}
          >
            {recommendation.recommendedSeverity}
          </div>
          <div className={styles.recPriority}>
            <span className={styles.recPriorityLabel}>Priority</span>
            <span className={styles.recPriorityValue}>{recommendation.recommendedPriority}</span>
          </div>
          <div className={styles.recConfidence}>
            <span className={styles.recConfidenceLabel}>Confidence</span>
            <span className={styles.recConfidenceValue}>{recommendation.confidenceScore}%</span>
          </div>
        </div>

        {/* Confidence bar */}
        <div className={styles.confidenceTrack}>
          <motion.div
            className={styles.confidenceFill}
            style={{
              background: recommendation.confidenceScore >= 80
                ? '#22c55e'
                : recommendation.confidenceScore >= 60
                ? '#f59e0b'
                : '#ef4444',
            }}
            initial={{ width: 0 }}
            animate={{ width: `${recommendation.confidenceScore}%` }}
            transition={{ duration: 0.8, ease: 'easeOut' }}
          />
        </div>

        {/* Recommended Resources */}
        {recommendation.recommendedResources && recommendation.recommendedResources.length > 0 && (
          <div className={styles.recResources}>
            <span className={styles.recSectionLabel}><Truck size={12} /> Recommended Resources</span>
            <div className={styles.resourceChips}>
              {recommendation.recommendedResources.map((res) => (
                <span key={res} className={styles.resourceChip}>
                  <span>{RESOURCE_ICONS[res] || '📋'}</span>
                  {res.replace(/_/g, ' ')}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Reasoning */}
        <div className={styles.recReasoning}>
          <span className={styles.recSectionLabel}><BrainCircuit size={12} /> AI Reasoning</span>
          <p className={styles.reasoningText}>{recommendation.reasoningSummary}</p>
        </div>

        {/* Risk Factors */}
        {recommendation.riskFactors && recommendation.riskFactors.length > 0 && (
          <div className={styles.recRiskFactors}>
            <span className={styles.recSectionLabel}><AlertTriangle size={12} /> Risk Factors</span>
            <div className={styles.riskFactorList}>
              {recommendation.riskFactors.map((rf, i) => (
                <div key={i} className={styles.riskFactorItem}>
                  <span className={styles.riskFactorDot} />
                  <span>{rf}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Expandable Contributing Factors */}
        {recommendation.factors && recommendation.factors.length > 0 && (
          <div className={styles.factorsSection}>
            <button
              className={styles.factorsToggle}
              onClick={() => setShowFactors(!showFactors)}
            >
              <span>Contributing Factors ({recommendation.factors.length})</span>
              {showFactors ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>
            <AnimatePresence>
              {showFactors && (
                <motion.div
                  className={styles.factorsList}
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.2 }}
                >
                  {recommendation.factors.map((f, i) => (
                    <div key={i} className={styles.factorItem}>
                      <div className={styles.factorHeader}>
                        <span className={styles.factorName}>{f.name}</span>
                        <span
                          className={styles.factorWeight}
                          style={{
                            color: f.direction === 'increase' ? '#ef4444' : f.direction === 'decrease' ? '#22c55e' : '#64748b',
                          }}
                        >
                          +{f.weight} pts
                        </span>
                      </div>
                      <p className={styles.factorDesc}>{f.description}</p>
                    </div>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}
      </div>

      {/* ── Actions ──────────────────────────────────────────────────── */}
      {isPending && (
        <div className={styles.actions}>
          <button
            className={styles.acceptBtn}
            onClick={handleAccept}
            disabled={isSubmitting}
          >
            {isSubmitting ? (
              <><Loader2 size={14} className={styles.spinnerSmall} /> Accepting…</>
            ) : (
              <><CheckCircle2 size={14} /> Accept Recommendation</>
            )}
          </button>
          <button
            className={styles.overrideBtn}
            onClick={() => setShowOverrideModal(true)}
            disabled={isSubmitting}
          >
            <Shield size={14} /> Override Recommendation
          </button>
        </div>
      )}

      {isAccepted && (
        <div className={styles.acceptedBanner}>
          <CheckCircle2 size={14} />
          <span>Operator accepted this AI recommendation. Incident priority/severity updated.</span>
        </div>
      )}

      {isOverridden && (
        <div className={styles.overriddenBanner}>
          <XCircle size={14} />
          <span>Operator overrode this AI recommendation with a custom decision.</span>
        </div>
      )}

      {/* Regenerate button */}
      <div className={styles.footerActions}>
        <button
          className={styles.regenerateBtn}
          onClick={handleRegenerate}
          disabled={isGenerating}
        >
          {isGenerating ? (
            <><Loader2 size={12} className={styles.spinnerSmall} /> Regenerating…</>
          ) : (
            <>↻ Regenerate Analysis</>
          )}
        </button>
        <span className={styles.timestamp}>
          Generated: {new Date(recommendation.createdAt).toLocaleString()}
        </span>
      </div>

      {/* ── Override Modal ──────────────────────────────────────────── */}
      <AnimatePresence>
        {showOverrideModal && (
          <>
            <motion.div
              className={styles.modalOverlay}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowOverrideModal(false)}
            />
            <motion.div
              className={styles.modal}
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
            >
              <div className={styles.modalHeader}>
                <h3><Shield size={16} /> Override AI Recommendation</h3>
                <button className={styles.modalClose} onClick={() => setShowOverrideModal(false)}>
                  <X size={18} />
                </button>
              </div>

              <div className={styles.modalBody}>
                <div className={styles.modalDisclaimer}>
                  <AlertTriangle size={14} />
                  <span>You are overriding the AI recommendation. A reason is <strong>required</strong> and will be recorded in the audit log.</span>
                </div>

                <div className={styles.modalField}>
                  <label>Override Severity</label>
                  <select
                    value={overrideSeverity}
                    onChange={(e) => setOverrideSeverity(e.target.value)}
                  >
                    <option value="CRITICAL">CRITICAL</option>
                    <option value="HIGH">HIGH</option>
                    <option value="MEDIUM">MEDIUM</option>
                    <option value="LOW">LOW</option>
                  </select>
                </div>

                <div className={styles.modalField}>
                  <label>Override Priority</label>
                  <select
                    value={overridePriority}
                    onChange={(e) => setOverridePriority(e.target.value)}
                  >
                    <option value="ESI_1">ESI_1 (Most Urgent)</option>
                    <option value="ESI_2">ESI_2</option>
                    <option value="ESI_3">ESI_3</option>
                    <option value="ESI_4">ESI_4</option>
                    <option value="ESI_5">ESI_5 (Least Urgent)</option>
                  </select>
                </div>

                <div className={styles.modalField}>
                  <label>Override Reason <span className={styles.required}>*</span></label>
                  <textarea
                    placeholder="Explain why you are overriding this recommendation (min. 10 characters)…"
                    value={overrideReason}
                    onChange={(e) => setOverrideReason(e.target.value)}
                    rows={3}
                  />
                  {overrideReason.length > 0 && overrideReason.length < 10 && (
                    <span className={styles.fieldError}>
                      {10 - overrideReason.length} more characters required
                    </span>
                  )}
                </div>
              </div>

              <div className={styles.modalFooter}>
                <button
                  className={styles.modalCancelBtn}
                  onClick={() => setShowOverrideModal(false)}
                  disabled={isSubmitting}
                >
                  Cancel
                </button>
                <button
                  className={styles.modalConfirmBtn}
                  onClick={handleOverrideSubmit}
                  disabled={isSubmitting || overrideReason.trim().length < 10}
                >
                  {isSubmitting ? (
                    <><Loader2 size={14} className={styles.spinnerSmall} /> Submitting…</>
                  ) : (
                    <>Confirm Override</>
                  )}
                </button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
