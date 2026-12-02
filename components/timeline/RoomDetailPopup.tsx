import { formatFixed } from '../../lib/i18n/language';

// i18n-presentation-enabled
import { t, tr } from '../../lib/i18n/translate';
import { getAppLocale, getAppLanguage } from '../../lib/i18n/language';
import { useAppLanguage } from '../../contexts/LanguageContext';
import React, { useMemo, useEffect, useState } from 'react';
import { motion, useSpring, useMotionValueEvent } from 'framer-motion';
import { OperatingRoom } from '../../types';
import { useWorkflowStatusesContext } from '../../contexts/WorkflowStatusesContext';
import { AlertTriangle, Check, CheckCircle2, ChevronDown, ChevronLeft, Clock, Flag, Lightbulb, Stethoscope, Timer, TrendingUp, Users, X } from 'lucide-react';
import { C } from './constants';
import { getReadableTextColor } from './utils';
import { RapidSurgeryWarning } from '../room/RapidSurgeryWarning';
import { useNowMs } from '../../hooks/useSharedClock';
import { cyclePhaseMinutes } from '../../lib/timeline-cycle-statistics';

/* ════════════════════════════════════════════════════════════════════════
   Detail sálu — ANIMOVANÝ TACHOMETR dílčích statusů
   Design dle reference: centrální půlkruhová stupnice s ručičkou, velkým
   procentem uprostřed a satelitními body jednotlivých fází podél oblouku.
   ════════════════════════════════════════════════════════════════════════ */

interface RoomDetailPopupProps {
  room: OperatingRoom;
  onClose: () => void;
  cycleEndedAt?: Date | null;
}

// Geometrie tachometru (viewBox souřadnice)
const VB_W = 460;
const VB_H = 250;
const CX = VB_W / 2;
const CY = 215;
const R = 150;        // hlavní oblouk
const R_DOT = R + 26; // satelitní body
const R_LBL = R + 44; // popisky

const polar = (angleDeg: number, radius: number) => {
  // 180° = vlevo, 0° = vpravo, měřeno nad středem
  const rad = (angleDeg * Math.PI) / 180;
  return { x: CX + radius * Math.cos(rad), y: CY - radius * Math.sin(rad) };
};

const RoomDetailPopup: React.FC<RoomDetailPopupProps> = ({ room, onClose, cycleEndedAt }) => {
  useAppLanguage();
  const { workflowStatuses } = useWorkflowStatusesContext();
  const activeStatuses = workflowStatuses;
  const [hoverDot, setHoverDot] = useState<number | null>(null);
  const isCompletedCycle = cycleEndedAt != null;

  // Sdílený tik aktualizuje živý cyklus, dokončený cyklus má pevný konec.
  const liveTimeMs = useNowMs();

  const displayTimeMs = cycleEndedAt?.getTime() ?? liveTimeMs;
  const cycleStartMs = new Date(room.operationStartedAt ?? room.phaseStartedAt ?? '').getTime();
  const cycleDurationMinutes = Number.isFinite(cycleStartMs) && displayTimeMs >= cycleStartMs
    ? Math.round((displayTimeMs - cycleStartMs) / 60_000) : null;
  const cycleDurationLabel = cycleDurationMinutes == null ? '—' : `${cycleDurationMinutes} min`;

  // Zavření klávesou Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const totalSteps = activeStatuses.length > 0 ? activeStatuses.length : 1;
  const stepIndex = Math.max(0, Math.min(room.currentStepIndex, totalSteps - 1));
  const currentStatus = activeStatuses[stepIndex] || null;
  const stepColor = room.isPaused
    ? C.cyan
    : (currentStatus?.accent_color || currentStatus?.color || '#6B7280');
  const stepTextColor = getReadableTextColor(stepColor);
  const progress = isCompletedCycle ? 1 : totalSteps > 1 ? stepIndex / (totalSteps - 1) : 0;
  const progressPercent = Math.round(progress * 100);
  const isActive = !isCompletedCycle && stepIndex > 0 && !room.isPaused;
  const statusLabel = isCompletedCycle ? 'Dokončený cyklus' : room.isPaused ? 'Pauza' : (currentStatus?.name || 'Status');

  // Skutečné minuty strávené v jednotlivých fázích (z historie aktuální operace)
  const phaseMinutes = useMemo(
    () => cyclePhaseMinutes(room.statusHistory, cycleStartMs, displayTimeMs),
    [room.statusHistory, cycleStartMs, displayTimeMs, getAppLanguage()],
  );

  // Procentuální zastoupení jednotlivých fází. Jakmile existuje historie,
  // počítáme výhradně reálné naměřené časy (budoucí fáze mají 0 %).
  // Chybějící měření nenahrazujeme výchozími délkami fází.
  const phaseShares = useMemo(() => {
    const measuredWeights = activeStatuses.map((_, index) => Math.max(0, phaseMinutes[index] || 0));
    const measuredTotal = measuredWeights.reduce((sum, value) => sum + value, 0);
    return measuredWeights.map(value => measuredTotal > 0 ? (value / measuredTotal) * 100 : 0);
  }, [activeStatuses, phaseMinutes, getAppLanguage()]);

  const recommendations = useMemo(() => {
    const normalize = (value: string) => value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const isSurgical = (name: string) => {
      const normalized = normalize(name);
      return normalized.includes('chirurg') || normalized.includes('operac') || normalized.includes('vykon');
    };
    const measured = activeStatuses.flatMap((status, index) => {
      const minutes = phaseMinutes[index] || 0;
      const baseline = Math.max(0, Number(status.default_duration) || 0);
      const name = status.name || `Fáze ${index + 1}`;
      if (minutes <= 0 || baseline <= 0 || isSurgical(name)) return [];
      const over = minutes - baseline;
      if (over < 3 || minutes <= baseline * 1.15) return [];
      return [{ name, minutes, baseline, over, color: status.accent_color || status.color || C.yellow }];
    }).sort((a, b) => b.over - a.over);

    if (measured.length > 0) {
      return measured.slice(0, 2).map(item => {
        const normalized = normalize(item.name);
        const action = normalized.includes('prijezd')
          ? 'Prověřte včasné zavolání pacienta a koordinaci transportu.'
          : normalized.includes('uklid')
            ? 'Připravte úklidový tým ještě před ukončením výkonu.'
            : normalized.includes('odjezd')
              ? 'Koordinujte předání pacienta s dospávacím pokojem předem.'
              : 'Prověřte návaznost personálu, materiálu a předání mezi fázemi.';
        return {
          tone: 'warn' as const,
          title: `${item.name} lze urychlit`,
          text: `Skutečnost ${Math.round(item.minutes)} min, obvykle ${Math.round(item.baseline)} min. Potenciál úspory přibližně ${Math.round(item.over)} min. ${action}`,
          color: item.color,
        };
      });
    }

    const hasMeasuredData = Object.values(phaseMinutes).some(value => value > 0);
    return hasMeasuredData
      ? [{ tone: 'good' as const, title: 'Průběh odpovídá očekávání', text: 'U zrychlitelných fází nebylo zjištěno významné překročení obvyklé doby.', color: C.green }]
      : [{ tone: 'info' as const, title: 'Sbíráme data pro doporučení', text: 'Doporučení se zobrazí po dokončení prvních měřených fází. Chirurgický výkon se do návrhů na zkrácení nezahrnuje.', color: C.cyan }];
  }, [activeStatuses, phaseMinutes, getAppLanguage()]);

  // Uplynulý čas v aktuální fázi
  const elapsedInPhase = useMemo(() => {
    if (!room.phaseStartedAt) return null;
    const ms = displayTimeMs - new Date(room.phaseStartedAt).getTime();
    if (ms < 0) return null;
    const m = Math.floor(ms / 60000);
    const h = Math.floor(m / 60);
    return h > 0 ? `${h}h ${String(m % 60).padStart(2, '0')}m` : `${m} min`;
  }, [room.phaseStartedAt, displayTimeMs, getAppLanguage()]);

  // Začátek operace + zbývá/skluz
  const operationStart = room.operationStartedAt
    ? new Date(room.operationStartedAt)
    : room.phaseStartedAt ? new Date(room.phaseStartedAt) : null;
  const remainingInfo = (() => {
    if (isCompletedCycle) return { label: 'DÉLKA CYKLU', text: cycleDurationLabel, color: C.textHi };
    if (!room.estimatedEndTime) return null;
    const diffMs = new Date(room.estimatedEndTime).getTime() - displayTimeMs;
    const abs = Math.abs(diffMs);
    const h = Math.floor(abs / 3600_000);
    const m = Math.floor((abs % 3600_000) / 60_000);
    const text = h > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${m} min`;
    return diffMs >= 0
      ? { label: 'ZBÝVÁ', text, color: C.green }
      : { label: 'PŘESAH', text, color: C.red };
  })();

  // Oblouk: 180° (vlevo) → 0° (vpravo)
  const arcStart = polar(180, R);
  const arcEnd = polar(0, R);
  const ARC_LEN = Math.PI * R;
  const trackPath = `M ${arcStart.x} ${arcStart.y} A ${R} ${R} 0 0 1 ${arcEnd.x} ${arcEnd.y}`;
  const needleAngle = -90 + progress * 180; // -90° vlevo … +90° vpravo

  // Ručička: pružinová rotace přes SVG atribut `transform` s pevným středem
  // otáčení (CX, CY). CSS transform na SVG elementech počítá počátek jinak,
  // proto se ručička dříve animovala mimo střed — SVG rotate(angle cx cy)
  // garantuje otáčení přesně kolem náboje.
  const needleSpring = useSpring(-90, { stiffness: 55, damping: 11 });
  const [needleDeg, setNeedleDeg] = useState(-90);
  useMotionValueEvent(needleSpring, 'change', (v) => setNeedleDeg(v));
  useEffect(() => {
    needleSpring.set(needleAngle);
  }, [needleAngle, needleSpring]);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="timeline-popup-overlay fixed inset-0 z-50 flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={t("Detail sálu {0}", room.name)}
    >
      {/* ════════ MOBILNÍ VARIANTA — fitness styl (tmavý sheet, kruhový ring) ════════ */}
      <motion.div
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        exit={{ y: '100%' }}
        transition={{ type: 'spring', stiffness: 300, damping: 32 }}
        onClick={(e) => e.stopPropagation()}
        className="mobile-timeline-room-detail mobile-theme-surface md:hidden fixed inset-0 flex flex-col overflow-hidden"
      >
        {/* Header — zpět · název · oddělení */}
        <div className="shrink-0 px-4" style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 12px)' }}>
          <div className="mobile-timeline-detail-header mobile-glass-card rounded-[24px] px-4 py-3 flex items-center justify-between gap-3">
            <button
              onClick={onClose}
              aria-label={tr("Zavřít detail sálu")}
              className="w-10 h-10 rounded-[14px] flex items-center justify-center active:scale-95 transition-transform shrink-0"
              style={{ background: 'var(--m-card-2)', border: '1px solid var(--m-border)', color: 'var(--m-text)' }}
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <div className="text-center min-w-0 px-1">
              <p className="text-[9px] font-bold uppercase tracking-[0.22em] truncate" style={{ color: 'var(--m-muted)' }}>{tr("Operační sál")}</p>
              <h2 className="text-[18px] font-extrabold uppercase leading-tight truncate mt-1" style={{ color: 'var(--m-text-strong)' }}>{room.name}</h2>
              <p className="text-[10px] uppercase tracking-[0.18em] mt-1 truncate" style={{ color: 'var(--m-muted)' }}>
                {(room.department || tr('Operační sál'))}
              </p>
            </div>
          </div>
        </div>

        {/* Obsah */}
        <div
          className="flex-1 overflow-y-auto hide-scrollbar px-5 pt-5"
          style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 28px)' }}
        >
          {tr(!isCompletedCycle && <RapidSurgeryWarning room={room} statuses={activeStatuses} className="mb-5" />)}

          <section className="mobile-timeline-progress-card rounded-[26px] px-4 pt-5 pb-6 mb-5">
          {/* Aktivní status */}
          <div className="flex justify-center mb-4">
            <span
              className="inline-flex items-center gap-2 px-4 h-9 rounded-full text-[12px] font-bold"
              style={{ background: stepColor, color: stepTextColor, boxShadow: `0 8px 24px ${stepColor}45` }}
            >
              {tr(isActive && (
                <span className="relative flex h-1.5 w-1.5">
                  <span className="absolute inline-flex h-full w-full rounded-full opacity-60 animate-ping" style={{ background: stepTextColor }} />
                  <span className="relative inline-flex rounded-full h-1.5 w-1.5" style={{ background: stepTextColor }} />
                </span>
              ))}
              {tr(statusLabel)}
            </span>
          </div>

          {/* ── Kruhový progress ring ── */}
          <div className="flex flex-col items-center mb-2">
            <div className="relative" style={{ width: 216, height: 216 }}>
              <svg width="216" height="216" viewBox="0 0 216 216" className="-rotate-90">
                <circle cx="108" cy="108" r="94" fill="none" stroke="var(--m-track)" strokeWidth="13" />
                <motion.circle
                  cx="108" cy="108" r="94"
                  fill="none"
                  stroke={stepColor}
                  strokeWidth="13"
                  strokeLinecap="round"
                  strokeDasharray={2 * Math.PI * 94}
                  initial={{ strokeDashoffset: 2 * Math.PI * 94 }}
                  animate={{ strokeDashoffset: 2 * Math.PI * 94 * (1 - Math.max(progress, 0.005)) }}
                  transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1], delay: 0.2 }}
                  style={{ filter: `drop-shadow(0 0 10px ${stepColor}66)` }}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <p className="text-[12px] font-medium" style={{ color: 'var(--m-muted)' }}>{tr("Průběh")}</p>
                <p className="text-[44px] font-black tabular-nums leading-none mt-1" style={{ color: 'var(--m-text-strong)' }}>
                  {tr(progressPercent)}<span className="text-[22px] font-bold" style={{ color: 'var(--m-muted)' }}>%</span>
                </p>
                <p className="text-[11px] mt-1.5" style={{ color: 'var(--m-muted)' }}>{tr(isCompletedCycle ? 'Celý cyklus' : `krok ${stepIndex + 1} z ${totalSteps}`)}</p>
              </div>
              {/* Pilulka cíle — jako „Goal: 10,000" */}
              <div
                className="absolute left-1/2 -translate-x-1/2 -bottom-2 px-3.5 h-7 rounded-full flex items-center gap-1.5"
                style={{ background: 'var(--m-card-solid)', border: '1px solid var(--m-border)', backdropFilter: 'blur(8px)', boxShadow: 'var(--m-card-shadow)' }}
              >
                <Flag className="w-3 h-3" style={{ color: 'var(--m-muted)' }} />
                <span className="text-[11px] font-semibold tabular-nums" style={{ color: 'var(--m-text)' }}>
                  {tr(isCompletedCycle ? 'Konec' : 'Cíl')}: {tr(room.estimatedEndTime
                    ? new Date(room.estimatedEndTime).toLocaleTimeString(getAppLocale(), { hour: '2-digit', minute: '2-digit' })
                    : '—')}
                </span>
              </div>
            </div>
          </div>
          </section>

          {/* ── Tři statistické karty ── */}
          <div className="grid grid-cols-3 gap-2.5 mb-6">
            {tr([
              {
                icon: Clock,
                label: 'Začátek',
                value: operationStart
                  ? operationStart.toLocaleTimeString(getAppLocale(), { hour: '2-digit', minute: '2-digit' })
                  : '--:--',
                unit: 'čas',
                color: stepColor,
              },
              {
                icon: Timer,
                label: 'Celý cyklus',
                value: cycleDurationLabel,
                unit: isCompletedCycle ? 'dokončený' : 'dosud',
                color: stepColor,
              },
              {
                icon: Flag,
                label: isCompletedCycle ? 'Konec' : remainingInfo ? (remainingInfo.label === 'ZBÝVÁ' ? 'Zbývá' : 'Přesah') : 'Zbývá',
                value: isCompletedCycle ? cycleEndedAt.toLocaleTimeString(getAppLocale(), { hour: '2-digit', minute: '2-digit' }) : remainingInfo?.text || '—',
                unit: isCompletedCycle ? 'skutečnost' : 'odhad',
                color: remainingInfo?.color || stepColor,
              },
            ].map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.label}
                  className="mobile-timeline-detail-card rounded-[20px] px-3 py-4 flex flex-col items-center text-center"
                >
                  <Icon className="w-4 h-4 mb-2" style={{ color: card.color }} />
                  <p className="text-[10px] font-medium mb-1" style={{ color: 'var(--m-muted)' }}>{tr(card.label)}</p>
                  <p className="text-[15px] font-bold tabular-nums leading-tight" style={{ color: 'var(--m-text-strong)' }}>{tr(card.value)}</p>
                  <p className="text-[9px] mt-0.5" style={{ color: 'var(--m-faint)' }}>{tr(card.unit)}</p>
                </div>
              );
            }))}
          </div>

          {/* ── Tým ── */}
          <div className="grid grid-cols-2 gap-2.5 mb-7">
            {[
              { icon: Stethoscope, label: isCompletedCycle ? 'Současný lékař' : 'Lékař', value: room.staff?.doctor?.name || '—' },
              { icon: Users, label: isCompletedCycle ? 'Současná sestra' : 'Sestra', value: room.staff?.nurse?.name || '—' },
            ].map(({ icon: Icon, label, value }) => (
              <div
                key={label}
                className="mobile-timeline-detail-card rounded-[20px] px-4 py-3.5 flex items-center gap-3"
              >
                <div
                  className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                  style={{ background: `${stepColor}1A` }}
                >
                  <Icon className="w-4 h-4" style={{ color: stepColor }} />
                </div>
                <div className="min-w-0">
                  <p className="text-[10px]" style={{ color: 'var(--m-muted)' }}>{tr(label)}</p>
                  <p className="text-[13px] font-semibold truncate" style={{ color: 'var(--m-text-strong)' }}>{tr(value)}</p>
                </div>
              </div>
            ))}
          </div>

          {/* ── Fáze procesu — „Recent Workouts" styl ── */}
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-[15px] font-bold" style={{ color: 'var(--m-text-strong)' }}>{tr("Fáze procesu")}</h3>
            <span className="text-[11px] font-semibold" style={{ color: stepColor }}>
              {tr(isCompletedCycle ? 'Dokončený cyklus' : `${stepIndex} / ${totalSteps} hotovo`)}
            </span>
          </div>
          <div className="flex flex-col gap-2">
            {tr(activeStatuses.map((s, i) => {
              const col = s.accent_color || s.color || '#6B7280';
              const done = isCompletedCycle ? phaseMinutes[i] !== undefined : i < stepIndex;
              const isCurrent = !isCompletedCycle && i === stepIndex && !room.isPaused;
              const mins = phaseMinutes[i];
              const sub = mins !== undefined
                ? `${mins < 1 ? '< 1' : Math.round(mins)} min`
                : isCompletedCycle ? 'Bez záznamu' : done ? 'dokončeno' : isCurrent ? 'probíhá' : (s.default_duration ? `~${s.default_duration} min` : 'čeká');
              return (
                <motion.div
                  key={s.id || i}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: done || isCurrent ? 1 : 0.45, y: 0 }}
                  transition={{ delay: 0.25 + i * 0.05 }}
                  className="mobile-timeline-phase-card rounded-[20px] px-4 py-3 flex items-center gap-3"
                  style={{
                    // Stejný typ přechodu jako v popupu rozpisu sálů: jeden
                    // vodorovný nádech zleva přes neutrální podklad.
                    background: isCurrent
                      ? `linear-gradient(90deg, ${col}1f, transparent 62%), var(--m-card)`
                      : 'var(--m-card)',
                    border: `1px solid ${isCurrent ? `${col}50` : 'var(--m-border)'}`,
                  }}
                >
                  <div
                    className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 relative"
                    style={{ background: `${col}1C` }}
                  >
                    {tr(isCurrent && (
                      <span className="absolute inset-0 rounded-2xl animate-ping opacity-25" style={{ background: col }} />
                    ))}
                    <span className="w-2.5 h-2.5 rounded-full" style={{ background: col, boxShadow: `0 0 8px ${col}99` }} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-semibold truncate" style={{ color: 'var(--m-text-strong)' }}>{tr(s.name || `Fáze ${i + 1}`)}</p>
                    <p className="text-[11px] tabular-nums" style={{ color: 'var(--m-muted)' }}>{tr(sub)}</p>
                  </div>
                  {tr(done && (
                    <span
                      className="w-7 h-7 rounded-full flex items-center justify-center shrink-0"
                      style={{ background: col }}
                    >
                      <Check className="w-4 h-4" strokeWidth={3} style={{ color: getReadableTextColor(col) }} />
                    </span>
                  ))}
                  {tr(isCurrent && (
                    <span
                      className="text-[9px] font-bold uppercase tracking-wider px-2 py-1 rounded-full shrink-0"
                      style={{ background: `${col}22`, color: col }}
                    >
                      {tr("Teď")}</span>
                  ))}
                </motion.div>
              );
            }))}
          </div>
        </div>
      </motion.div>

      {/* ════════ DESKTOPOVÁ VARIANTA — operační puls + cesta fází ════════
          Pozadí, linka i stín přebírá sdílené pravidlo
          `.staff-picker-dialog, .timeline-popup-panel` — stejné jako popup
          v rozpisu sálů. Vlastní inline pozadí to dřív přepisovalo. */}
      <motion.div
        initial={{ scale: 0.94, opacity: 0, y: 24 }}
        animate={{ scale: 1, opacity: 1, y: 0 }}
        exit={{ scale: 0.94, opacity: 0, y: 24 }}
        transition={{ type: 'spring', stiffness: 300, damping: 26 }}
        onClick={(e) => e.stopPropagation()}
        className="timeline-popup-panel timeline-detail-sheet timeline-cycle-sheet hidden md:block overflow-y-auto hide-scrollbar max-h-[calc(100vh-32px)] w-full relative"
      >
        {/* ── Header ── */}
        <div className="timeline-popup-header px-6 pt-5 pb-4 flex items-start justify-between relative z-10">
          <div>
            <span className="timeline-detail-eyebrow">{tr(isCompletedCycle ? 'Záznam cyklu' : 'Živý cyklus')}</span>
            <div className="timeline-detail-title-row flex items-center gap-3">
              <h2 className="text-xl font-bold text-white">{room.name}</h2>
              <span
              className="timeline-detail-status px-3 py-1 rounded-full text-[11px] font-bold flex items-center gap-1.5"
                style={{ background: `${stepColor}26`, color: stepColor, border: `1px solid ${stepColor}45` }}
              >
                {tr(isActive && (
                  <span className="relative flex h-1.5 w-1.5">
                    <span className="absolute inline-flex h-full w-full rounded-full opacity-70 animate-ping" style={{ background: stepColor }} />
                    <span className="relative inline-flex rounded-full h-1.5 w-1.5" style={{ background: stepColor }} />
                  </span>
                ))}
                {tr(statusLabel)}
              </span>
            </div>
            <p className="text-white/45 text-xs mt-1 uppercase tracking-[0.2em]">
              {tr(room.department)} · {tr(isCompletedCycle
                ? `celý cyklus ${operationStart?.toLocaleString(getAppLocale())} – ${cycleEndedAt.toLocaleString(getAppLocale())}`
                : `krok ${stepIndex + 1} z ${totalSteps}`)}
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label={tr("Zavřít")}
            className="timeline-popup-close w-9 h-9 flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4 text-white/60" />
          </button>
        </div>

        <div className="timeline-detail-warning relative z-10 px-6 pt-4">
          {tr(!isCompletedCycle && <RapidSurgeryWarning room={room} statuses={activeStatuses} variant="desktop" />)}
        </div>

        {/* ── Cesta výkonu — jediná hlavní vizualizace detailu ── */}
        <div className="timeline-detail-body relative z-10 px-6 pt-5 pb-5">
          <div className="hidden">
            {/* Jemné orbitální kružnice */}
            <div className="absolute w-[306px] h-[306px] rounded-full border border-dashed border-white/10">
              {tr(activeStatuses.slice(0, 8).map((s, i) => {
                const angle = (i / Math.max(1, Math.min(activeStatuses.length, 8))) * Math.PI * 2;
                const col = s.accent_color || s.color || '#6B7280';
                return (
                  <span
                    key={s.id || i}
                    className="absolute w-2.5 h-2.5 rounded-full"
                    style={{
                      left: `calc(50% + ${Math.cos(angle) * 148}px - 5px)`,
                      top: `calc(50% + ${Math.sin(angle) * 148}px - 5px)`,
                      background: i <= stepIndex ? col : 'rgba(255,255,255,.14)',
                      boxShadow: i === stepIndex ? `0 0 15px ${col}` : 'none',
                    }}
                  />
                );
              }))}
            </div>

            <div className="absolute w-[270px] h-[270px] rounded-full border border-white/[0.06]" />
            <div className="relative w-[244px] h-[244px]">
              <svg viewBox="0 0 244 244" className="w-full h-full -rotate-90">
                <circle cx="122" cy="122" r="105" fill="rgba(255,255,255,.018)" stroke="rgba(255,255,255,.065)" strokeWidth="14" />
                {/* Tenký vícebarevný prstenec ukazuje zastoupení všech fází. */}
                {tr(activeStatuses.map((status, index) => {
                  const radius = 116;
                  const circumference = 2 * Math.PI * radius;
                  const before = phaseShares.slice(0, index).reduce((sum, value) => sum + value, 0);
                  const share = phaseShares[index] || 0;
                  const gap = Math.min(1.2, share * .16);
                  const color = status.accent_color || status.color || '#6B7280';
                  return (
                    <circle
                      key={status.id || index}
                      cx="122" cy="122" r={radius} fill="none" stroke={color} strokeWidth={index === stepIndex ? 4 : 2.5}
                      strokeLinecap="round"
                      strokeDasharray={`${Math.max(0, ((share - gap) / 100) * circumference)} ${circumference}`}
                      strokeDashoffset={-(before / 100) * circumference}
                      opacity={index <= stepIndex ? 1 : .32}
                      style={index === stepIndex ? { filter: `drop-shadow(0 0 4px ${color})` } : undefined}
                    />
                  );
                }))}
                <circle
                  cx="122" cy="122" r="105" fill="none" stroke={stepColor} strokeWidth="14" strokeLinecap="round"
                  strokeDasharray={2 * Math.PI * 105}
                  strokeDashoffset={2 * Math.PI * 105 * (1 - Math.max(progress, 0.008))}
                  style={{ filter: `drop-shadow(0 0 12px ${stepColor}80)` }}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <p className="text-[50px] font-black tabular-nums leading-none text-white mt-2" style={{ textShadow: `0 0 35px ${stepColor}45` }}>
                  {tr(progressPercent)}<span className="text-[22px] text-white/40">%</span>
                </p>
                <p className="text-[11px] mt-2 font-semibold" style={{ color: stepColor }}>
                  {tr(statusLabel)}
                </p>
                {tr(elapsedInPhase && <p className="text-[10px] text-white/40 mt-1 tabular-nums">{tr(isCompletedCycle ? `${cycleDurationLabel} za celý cyklus` : `${elapsedInPhase} v této fázi`)}</p>)}
              </div>
            </div>
          </div>

          <div className="min-w-0 w-full">
            <div className="timeline-popup-journey-heading flex items-end justify-between mb-4">
              <div>
                <p className="timeline-popup-journey-title">{tr("Průběh cyklu")}</p>
              </div>
              <span className="timeline-popup-journey-count tabular-nums">{tr(isCompletedCycle ? 'Celý cyklus' : `${String(stepIndex + 1).padStart(2, '0')} / ${String(totalSteps).padStart(2, '0')}`)}</span>
            </div>

            {/* Jedna souvislá procesní plocha — bez radiálního diagramu a černých karet. */}
            <section className="timeline-popup-journey" aria-label={tr("Průběh operačního cyklu")}>
              <div className="timeline-popup-journey-summary">
                <div className="min-w-0">
                  <span className="timeline-popup-section-title">{tr(isCompletedCycle ? 'Délka cyklu' : 'Uplynulý čas')}</span>
                  <div className="mt-2 flex items-baseline gap-3">
                    <strong className="text-[44px] leading-none font-semibold tracking-[-0.05em] text-white tabular-nums">
                      {tr(cycleDurationMinutes ?? '—')}<span className="ml-1 text-lg font-medium text-white/35">{tr("min")}</span>
                    </strong>
                    <span className="min-w-0 text-sm font-semibold" style={{ color: stepColor }}>
                      {tr(statusLabel)}
                    </span>
                  </div>
                  <p className="mt-2 text-[10px] text-white/38 tabular-nums">
                    {tr(isCompletedCycle ? 'Celý zaznamenaný průběh' : elapsedInPhase ? `${elapsedInPhase} v aktuální fázi` : 'Od začátku cyklu')}
                  </p>
                </div>

                <div className="min-w-0 flex-1">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="timeline-popup-section-title">{tr("Podíl naměřených fází")}</span>
                    <span className="text-[9px] font-mono text-white/30">{tr(Object.keys(phaseMinutes).length > 0 ? '100 %' : 'Bez měření')}</span>
                  </div>
                  <div className="timeline-popup-data-bar flex h-3 w-full overflow-hidden gap-px p-px">
                    {tr(activeStatuses.map((status, index) => {
                      const share = phaseShares[index] || 0;
                      const color = status.accent_color || status.color || '#6B7280';
                      return (
                        <span
                          key={`${status.id || index}-share`}
                          title={t("{0} · {1} %", tr(status.name || `Fáze ${index + 1}`), tr(formatFixed(share, 1)))}
                          className="h-full first:rounded-l last:rounded-r"
                          style={{ width: `${share}%`, minWidth: share > 0 ? 3 : 0, background: color, opacity: index > stepIndex ? .42 : 1 }}
                        />
                      );
                    }))}
                  </div>
                </div>
              </div>

              <ol className="timeline-popup-phase-roadmap" aria-label={tr("Fáze operačního cyklu")}>
                {tr(activeStatuses.map((status, index) => {
                  const color = status.accent_color || status.color || '#6B7280';
                  const labelColor = getReadableTextColor(color);
                  const done = isCompletedCycle ? phaseMinutes[index] !== undefined : index < stepIndex;
                  const current = !isCompletedCycle && index === stepIndex;
                  const mins = phaseMinutes[index];
                  const share = phaseShares[index] || 0;
                  const timeLabel = mins !== undefined
                    ? `${mins < 1 ? '< 1' : Math.round(mins)} min`
                    : isCompletedCycle ? '—' : current
                      ? (elapsedInPhase || 'probíhá')
                      : done
                        ? 'dokončeno'
                        : (status.default_duration ? `odhad ${status.default_duration} min` : '—');
                  return (
                    <li
                      key={`${status.id || index}-roadmap`}
                      className="timeline-popup-phase-roadmap-step"
                      aria-current={current ? 'step' : undefined}
                    >
                      <span
                        className="timeline-popup-phase-roadmap-marker"
                        style={{
                          background: done || current ? color : 'rgb(45 57 98)',
                          borderColor: done || current ? color : 'rgba(190,204,245,.2)',
                          color: done || current ? labelColor : 'rgba(255,255,255,.42)',
                          boxShadow: current ? `0 0 0 5px ${color}18` : undefined,
                        }}
                      >
                        {tr(done ? <Check className="h-3.5 w-3.5" /> : index + 1)}
                      </span>
                      <span className="timeline-popup-phase-roadmap-status" style={{ color: current ? color : undefined }}>
                        {tr(current ? 'Probíhá' : done ? 'Dokončeno' : isCompletedCycle ? 'Bez záznamu' : 'Čeká')}
                      </span>
                      <strong className="timeline-popup-phase-roadmap-name">{tr(status.name || `Fáze ${index + 1}`)}</strong>
                      <span className="timeline-popup-phase-roadmap-share" style={{ color }}>{tr(formatFixed(share, 1))} %</span>
                      <span className="timeline-popup-phase-roadmap-time">{tr(timeLabel)}</span>
                      <span className="timeline-popup-phase-roadmap-accent" style={{ background: current ? color : 'transparent' }} />
                    </li>
                  );
                }))}
              </ol>
            </section>

            {/* Textová doporučení podle skutečného průběhu měřených fází. */}
            <details
              key={`recommendations-${stepIndex}`}
              className="timeline-popup-insights mt-4"
            >
              <summary className="timeline-detail-disclosure flex items-center gap-3 px-4">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg" style={{ color: stepColor, background: `${stepColor}10` }}>
                  <TrendingUp className="h-4 w-4" />
                </span>
                <div>
                  <h3 className="text-[12px] font-bold text-white/85">{tr("Doporučení k průběhu")}</h3>
                  <p className="text-[9px] text-white/35 mt-0.5">{tr("Doporučení z reálných časů · chirurgický výkon se nezkracuje")}</p>
                </div>
                <ChevronDown className="timeline-detail-chevron ml-auto h-4 w-4 shrink-0" aria-hidden="true" />
              </summary>
              <div className={`timeline-popup-insight-list mt-3 grid ${recommendations.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
                {tr(recommendations.map((recommendation, index) => {
                  const Icon = recommendation.tone === 'warn' ? AlertTriangle : recommendation.tone === 'good' ? CheckCircle2 : Lightbulb;
                  return (
                    <motion.div
                      key={`${recommendation.title}-${index}`}
                      initial={{ opacity: 0, x: index % 2 === 0 ? -10 : 10 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: .44 + index * .1, duration: .4 }}
                      className="timeline-popup-insight flex items-start gap-3 px-4 py-3.5"
                    >
                      <span className="mt-0.5 h-8 w-1 shrink-0 rounded-full" style={{ background: recommendation.color }} />
                      <Icon className="mt-0.5 h-4 w-4 shrink-0" style={{ color: recommendation.color }} />
                      <div className="min-w-0">
                        <p className="text-[11px] font-semibold leading-tight text-white/90">{tr(recommendation.title)}</p>
                        <p className="mt-1 text-[10px] leading-relaxed text-white/48">{tr(recommendation.text)}</p>
                      </div>
                    </motion.div>
                  );
                }))}
              </div>
            </details>
          </div>
        </div>

        {/* Původní tachometr je ponechán pouze jako skrytá historická implementace. */}
        <div className="hidden" aria-hidden="true">
          <svg viewBox={`0 0 ${VB_W} ${VB_H}`} className="w-full select-none" aria-hidden="true">
            <defs>
              <linearGradient id="gaugeGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor={C.accent} />
                <stop offset="100%" stopColor={stepColor} />
              </linearGradient>
            </defs>

            {/* Vnější jemný oblouk */}
            <path d={trackPath} fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth="30" strokeLinecap="round" />
            {/* Track */}
            <path d={trackPath} fill="none" stroke="rgba(255,255,255,0.09)" strokeWidth="10" strokeLinecap="round" />

            {/* Tick marky */}
            {tr(Array.from({ length: 21 }, (_, i) => {
              const a = 180 - (i / 20) * 180;
              const major = i % 5 === 0;
              const p1 = polar(a, R - (major ? 18 : 13));
              const p2 = polar(a, R - 24);
              return (
                <line
                  key={i}
                  x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y}
                  stroke={i / 20 <= progress ? `${stepColor}99` : 'rgba(255,255,255,0.15)'}
                  strokeWidth={major ? 2 : 1}
                />
              );
            }))}

            {/* Animovaný progress oblouk */}
            <motion.path
              d={trackPath}
              fill="none"
              stroke="url(#gaugeGrad)"
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray={ARC_LEN}
              initial={{ strokeDashoffset: ARC_LEN }}
              animate={{ strokeDashoffset: ARC_LEN * (1 - progress) }}
              transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1], delay: 0.15 }}
              style={{ filter: `drop-shadow(0 0 8px ${stepColor}80)` }}
            />

            {/* Svítící hrot na čele oblouku — „čelo" postupu */}
            {tr((() => {
              const tip = polar(180 - progress * 180, R);
              return (
                <motion.circle
                  cx={tip.x} cy={tip.y} r="6"
                  fill="#fff"
                  initial={{ opacity: 0, scale: 0 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: 1.15, duration: 0.3 }}
                  style={{ filter: `drop-shadow(0 0 6px ${stepColor}) drop-shadow(0 0 12px ${stepColor})` }}
                />
              );
            })())}

            {/* Satelitní body dílčích statusů podél oblouku */}
            {tr(activeStatuses.map((s, i) => {
              const a = totalSteps > 1 ? 180 - (i / (totalSteps - 1)) * 180 : 90;
              const dot = polar(a, R_DOT);
              const lbl = polar(a, R_LBL);
              const col = s.accent_color || s.color || '#6B7280';
              const done = isCompletedCycle ? phaseMinutes[i] !== undefined : i < stepIndex;
              const isCurrent = !isCompletedCycle && i === stepIndex;
              const mins = phaseMinutes[i];
              const value = mins !== undefined
                ? `${mins < 1 ? '< 1' : Math.round(mins)} min`
                : isCompletedCycle ? '—' : done ? '✓' : isCurrent ? '·' : (s.default_duration ? `~${s.default_duration}m` : '—');
              const dim = !done && !isCurrent;
              const isHover = hoverDot === i;
              // zarovnání textu podle strany oblouku
              const anchor = a > 115 ? 'end' : a < 65 ? 'start' : 'middle';
              return (
                <motion.g
                  key={s.id || i}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: dim && !isHover ? 0.4 : 1 }}
                  transition={{ delay: 0.35 + i * 0.09, duration: 0.4 }}
                  onMouseEnter={() => setHoverDot(i)}
                  onMouseLeave={() => setHoverDot(null)}
                  style={{ cursor: 'pointer' }}
                >
                  {/* spojnice k oblouku */}
                  <line
                    x1={polar(a, R + 7).x} y1={polar(a, R + 7).y}
                    x2={polar(a, R_DOT - 7).x} y2={polar(a, R_DOT - 7).y}
                    stroke={isHover ? `${col}aa` : `${col}55`} strokeWidth="1" strokeDasharray="2 3"
                  />
                  {tr((isCurrent || isHover) && (
                    <circle cx={dot.x} cy={dot.y} r="10" fill="none" stroke={`${col}50`} strokeWidth="2">
                      <animate attributeName="r" values="7;12;7" dur="2s" repeatCount="indefinite" />
                      <animate attributeName="opacity" values="0.8;0;0.8" dur="2s" repeatCount="indefinite" />
                    </circle>
                  ))}
                  <circle
                    cx={dot.x} cy={dot.y} r={isHover ? 7 : isCurrent ? 5.5 : 4}
                    fill={done || isCurrent || isHover ? col : 'rgba(255,255,255,0.18)'}
                    stroke={isHover ? 'rgba(255,255,255,0.85)' : 'none'}
                    strokeWidth={isHover ? 1.5 : 0}
                    style={done || isCurrent || isHover ? { filter: `drop-shadow(0 0 5px ${col})`, transition: 'r 0.15s ease' } : { transition: 'r 0.15s ease' }}
                  />
                  <text
                    x={lbl.x} y={lbl.y - 4} textAnchor={anchor}
                    fontSize={isHover ? 11 : 10} fontWeight="700"
                    fill={isCurrent || isHover ? col : 'rgba(255,255,255,0.75)'}
                  >
                    {tr(value)}
                  </text>
                  <text
                    x={lbl.x} y={lbl.y + 8} textAnchor={anchor}
                    fontSize="8" fill={isHover ? 'rgba(255,255,255,0.75)' : 'rgba(255,255,255,0.45)'}
                  >
                    {tr((s.name || `Fáze ${i + 1}`).length > 17 ? `${(s.name || '').slice(0, 16)}…` : (s.name || `Fáze ${i + 1}`))}
                  </text>
                </motion.g>
              );
            }))}

            {/* Ručička — rotace nativním SVG transformem kolem středu náboje */}
            <g transform={`rotate(${needleDeg} ${CX} ${CY})`}>
              <path
                d={`M ${CX - 4} ${CY} L ${CX} ${CY - R + 38} L ${CX + 4} ${CY} Z`}
                fill={stepColor}
                style={{ filter: `drop-shadow(0 0 6px ${stepColor}aa)` }}
              />
            </g>
            {/* Středový náboj — u běžící operace „dýchá" */}
            {tr(isActive && (
              <circle cx={CX} cy={CY} r="13" fill="none" stroke={`${stepColor}40`} strokeWidth="1.5">
                <animate attributeName="r" values="13;20;13" dur="2.6s" repeatCount="indefinite" />
                <animate attributeName="opacity" values="0.6;0;0.6" dur="2.6s" repeatCount="indefinite" />
              </circle>
            ))}
            <circle cx={CX} cy={CY} r="13" fill={C.bgDeep} stroke={`${stepColor}70`} strokeWidth="2" />
            <circle cx={CX} cy={CY} r="5" fill={stepColor} style={{ filter: `drop-shadow(0 0 6px ${stepColor})` }}>
              {tr(isActive && <animate attributeName="opacity" values="1;0.55;1" dur="2.6s" repeatCount="indefinite" />)}
            </circle>
          </svg>

          {/* Středový údaj — POD nábojem ručičky, aby se s ní nikdy nepřekrýval */}
          <div className="relative -mt-2 mb-2 flex flex-col items-center pointer-events-none">
            <motion.p
              className="text-4xl font-black tabular-nums leading-none"
              style={{ color: C.textHi, textShadow: `0 0 30px ${stepColor}50` }}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.5, duration: 0.4 }}
            >
              {tr(progressPercent)}<span className="text-xl font-bold text-white/50">%</span>
            </motion.p>
            <p className="text-[10px] uppercase tracking-[0.35em] text-white/40 font-semibold mt-1.5">
              {tr("Průběh procesu")}</p>
            {tr(elapsedInPhase && (
              <p className="text-[11px] text-white/55 mt-1 flex items-center gap-1">
                <Clock className="w-3 h-3" /> {tr(isCompletedCycle ? `${cycleDurationLabel} za celý cyklus` : `${elapsedInPhase} v aktuální fázi`)}
              </p>
            ))}
          </div>
        </div>

        {/* ── Jedna souvislá informační lišta: tým + časy ── */}
        <motion.dl
          className="timeline-popup-facts relative z-10 mx-6 mb-6"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.45, duration: 0.4 }}
        >
          <div className="timeline-popup-fact">
            <Stethoscope className="h-4 w-4 shrink-0" style={{ color: C.purple }} />
            <div className="min-w-0">
              <dt>{tr(isCompletedCycle ? 'Současný lékař' : 'Lékař')}</dt>
              <dd className="truncate">{room.staff?.doctor?.name || '—'}</dd>
            </div>
          </div>
          <div className="timeline-popup-fact">
            <Users className="h-4 w-4 shrink-0" style={{ color: C.green }} />
            <div className="min-w-0">
              <dt>{tr(isCompletedCycle ? 'Současná sestra' : 'Sestra')}</dt>
              <dd className="truncate">{room.staff?.nurse?.name || '—'}</dd>
            </div>
          </div>
          <div className="timeline-popup-fact">
            <Clock className="h-4 w-4 shrink-0 text-white/30" />
            <div>
              <dt>{tr("Začátek")}</dt>
              <dd className="font-mono tabular-nums">
                {tr(operationStart ? operationStart.toLocaleTimeString(getAppLocale(), { hour: '2-digit', minute: '2-digit' }) : '--:--')}
              </dd>
            </div>
          </div>
          <div className="timeline-popup-fact">
            <Flag className="h-4 w-4 shrink-0" style={{ color: C.accent }} />
            <div>
              <dt>{tr(isCompletedCycle ? 'Konec cyklu' : 'Odhad konce')}</dt>
              <dd className="font-mono tabular-nums" style={{ color: C.accent }}>
                {tr(room.estimatedEndTime
                  ? new Date(room.estimatedEndTime).toLocaleTimeString(getAppLocale(), { hour: '2-digit', minute: '2-digit' })
                  : '--:--')}
              </dd>
            </div>
          </div>
          {tr(remainingInfo && (
            <div className="timeline-popup-fact">
              <Timer className="h-4 w-4 shrink-0" style={{ color: remainingInfo.color }} />
              <div>
                <dt style={{ color: `${remainingInfo.color}b0` }}>{tr(remainingInfo.label)}</dt>
                <dd className="font-mono tabular-nums" style={{ color: remainingInfo.color }}>{tr(remainingInfo.text)}</dd>
              </div>
            </div>
          ))}
        </motion.dl>
      </motion.div>
    </motion.div>
  );
};

export default RoomDetailPopup;
