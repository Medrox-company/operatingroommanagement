'use client';

import React, { useId, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { Activity, Check, CheckCheck, ChevronLeft, ChevronRight, LogIn, LogOut, RotateCcw, Sparkles } from 'lucide-react';
import { getAppLanguage, getAppLocale } from '../../lib/i18n/language';
import { t, tr } from '../../lib/i18n/translate';
import { carouselPlacement, wrapCarouselIndex } from '../../lib/carousel-layout';
import type { TimelinePauseEvent } from '../../lib/timeline-pauses';
import type { OperatingRoom } from '../../types';
import carouselStyles from '../ui/carousel-layout.module.css';
import FlowRoomDayDetail from './FlowRoomDayDetail';
import styles from './flow-live.module.css';

export interface FlowLiveRoom {
  room: OperatingRoom;
  index: number;
  running: boolean;
  start: number | null;
  elapsed: number | null;
  planned: number | null;
  overrun: number | null;
}

interface Phase {
  id: string;
  name: string;
  color: string;
}

type Drag = { id: number; x: number; y: number; moved: boolean };

function phaseIcon(name: string, index: number) {
  const label = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (/uklid|clean|reinigung/.test(label)) return Sparkles;
  if (/odjezd|departure|transfer out|abfahrt/.test(label)) return LogOut;
  if (/ukonc|finish|ende|abgeschlossen/.test(label)) return CheckCheck;
  if (/prijezd|arrival|ankunft/.test(label)) return LogIn;
  return index === 0 ? Check : Activity;
}

function roomState(room: OperatingRoom) {
  if (room.isEmergency) return { label: 'Nouze', tone: 'danger' };
  if (room.isLocked) return { label: 'Uzamčeno', tone: 'warning' };
  if (room.isPaused) return { label: 'Pauza', tone: 'muted' };
  return null;
}

export default function FlowLiveView({ rows, phases, loading, now, todayKey, eventsByRoom, historyReady }: {
  rows: FlowLiveRoom[];
  phases: Phase[];
  loading: boolean;
  now: number;
  todayKey: string;
  eventsByRoom: ReadonlyMap<string, readonly TimelinePauseEvent[]>;
  historyReady: boolean;
}) {
  const id = useId();
  const buttonRefs = useRef(new Map<string, HTMLButtonElement>());
  const reverseTriggerRef = useRef<HTMLButtonElement>(null);
  const focusCard = useRef<string>(undefined);
  const drag = useRef<Drag | null>(null);
  const suppressClickUntil = useRef(0);
  const [roomId, setRoomId] = useState<string>();
  const [phaseId, setPhaseId] = useState<string>();
  const [pulse, setPulse] = useState(0);
  const [detail, setDetail] = useState<{ roomId: string; open: boolean }>();

  // With no prior selection, keep rooms on both sides of the central card.
  const preferredRoom = rows.find(row => row.room.id === roomId) ?? rows[Math.floor(rows.length / 2)];
  const phaseIndex = phases.findIndex(phase => phase.id === phaseId);
  const phaseCount = phases.map(() => 0);
  for (const row of rows) if (row.index in phaseCount) phaseCount[row.index]++;
  const visible = phaseIndex < 0 ? rows : rows.filter(row => row.index === phaseIndex);
  const position = Math.max(0, visible.findIndex(row => row.room.id === preferredRoom?.room.id));
  const selected = visible[position];
  const activePhase = phaseIndex >= 0 ? phaseIndex : selected?.index ?? 0;
  const phase = phases[activePhase];
  const firstPhase = phases[0];
  const lastPhase = phases.at(-1);
  const atEnd = activePhase === phases.length - 1;
  const language = getAppLanguage();
  const count = new Intl.NumberFormat(getAppLocale());
  const ready = !loading && phases.length > 0;
  const flippedId = ready && detail?.open && detail.roomId === selected?.room.id ? detail.roomId : undefined;
  if (detail?.open && !flippedId) setDetail({ ...detail, open: false });

  useLayoutEffect(() => {
    const target = focusCard.current;
    if (target === undefined) return;
    focusCard.current = undefined;
    const button = target === flippedId ? reverseTriggerRef.current : buttonRefs.current.get(target);
    button?.focus({ preventScroll: true });
  }, [flippedId]);

  function togglePhase(index: number) {
    if (detail?.open) setDetail({ ...detail, open: false });
    setPhaseId(phaseIndex === index ? undefined : phases[index].id);
    setPulse(value => value + 1);
  }

  function selectRoom(row: FlowLiveRoom, focus = false) {
    setRoomId(row.room.id);
    if (focus) buttonRefs.current.get(row.room.id)?.focus({ preventScroll: true });
  }

  function moveRoom(offset: number, focus = false) {
    if (visible.length < 2) return;
    if (detail?.open) setDetail({ ...detail, open: false });
    selectRoom(visible[wrapCarouselIndex(position + offset, visible.length)], focus);
  }

  function openRoom(row: FlowLiveRoom) {
    selectRoom(row);
    focusCard.current = row.room.id;
    setDetail({ roomId: row.room.id, open: true });
  }

  function closeRoom() {
    if (!flippedId || !detail) return;
    focusCard.current = flippedId;
    setDetail({ ...detail, open: false });
  }

  function pointerDown(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0 || visible.length < 2) return;
    if ((event.target as Element).closest('[data-room-detail]')) return;
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
  }

  function pointerMove(event: PointerEvent<HTMLDivElement>) {
    const gesture = drag.current;
    if (!gesture || gesture.id !== event.pointerId) return;
    const distance = event.clientX - gesture.x;
    if (!gesture.moved) {
      if (Math.abs(distance) < 14 || Math.abs(distance) < Math.abs(event.clientY - gesture.y)) return;
      gesture.moved = true;
      event.currentTarget.setPointerCapture(event.pointerId);
    }
  }

  function endDrag(event: PointerEvent<HTMLDivElement>) {
    const gesture = drag.current;
    if (!gesture || gesture.id !== event.pointerId) return;
    drag.current = null;
    if (!gesture.moved || event.type !== 'pointerup') return;
    suppressClickUntil.current = performance.now() + 260;
    const distance = event.clientX - gesture.x;
    if (Math.abs(distance) > 45) moveRoom(-Math.sign(distance));
  }

  return <section className={styles.live} aria-labelledby={`${id}-title`} style={{ '--flow-accent': phase?.color } as CSSProperties}>
    <header className={styles.bar}>
      <h2 id={`${id}-title`}>{tr('Průběh operačního cyklu')}</h2>
      <div className={styles.summary}>
        <span><b>{count.format(rows.length)}</b> {tr('sálů')}</span>
        {ready && <span><b>{count.format(rows.filter(row => row.overrun !== null).length)}</b> {tr('s přesahem plánu')}</span>}
      </div>
    </header>
    {!ready ? <p className={styles.empty} role="status">{tr(loading ? 'Načítám workflow…' : 'Workflow nemá aktivní fáze.')}</p> : <>
      <ol className={styles.stages} role="list" aria-label={tr('Fáze workflow')} style={{ '--flow-columns': phases.length } as CSSProperties}>
        {phases.map((item, index) => {
          const Icon = phaseIcon(item.name, index);
          const active = activePhase === index;
          return <li key={item.id} data-active={active || undefined}>
            <button type="button" aria-pressed={phaseIndex === index} aria-controls={`${id}-rooms`} onClick={() => togglePhase(index)}>
              <span className={styles.stageIcon}><Icon size={15} strokeWidth={1.5} aria-hidden="true" /></span>
              <span>{tr(item.name)}</span>
              <strong>{count.format(phaseCount[index])}</strong>
            </button>
            {index < phases.length - 1 && <span className={styles.link} aria-hidden="true">
              {active && <span className={styles.pulse} key={`${activePhase}-${pulse}`} />}
            </span>}
          </li>;
        })}
      </ol>
      {phases.length > 1 && <p className={styles.return} data-active={atEnd || undefined}>
        <span className={styles.link} aria-hidden="true">{atEnd && <span className={styles.pulse} key={pulse} />}</span>
        <RotateCcw size={13} strokeWidth={1.5} aria-hidden="true" />{tr(lastPhase.name)} → {tr(firstPhase.name)}
      </p>}
      <section id={`${id}-rooms`} className={styles.rooms} aria-label={tr('Operační sály')}>
        {!selected ? <p className={styles.empty} role="status">{tr(rows.length === 0
          ? 'Nemocnice zatím nemá operační sály.'
          : 'V této fázi nejsou žádné sály.')}</p> : <>
          <div className={`${styles.deck} ${carouselStyles.stage}`} role="group" aria-label={tr('Sály v toku pacienta')}
            onKeyDown={event => {
              if (event.key === 'Escape' && flippedId) {
                event.preventDefault();
                event.stopPropagation();
                closeRoom();
                return;
              }
              if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
              event.preventDefault();
              moveRoom(event.key === 'ArrowRight' ? 1 : -1, true);
            }}
            onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={endDrag}
            onPointerCancel={endDrag} onLostPointerCapture={endDrag}
            onClickCapture={event => {
              if (event.detail && performance.now() < suppressClickUntil.current) event.stopPropagation();
            }}>
            <div className={carouselStyles.frame}>
              {visible.map((row, index) => {
                const roomPhase = phases[row.index];
                const status = roomState(row.room);
                const department = row.room.department?.trim();
                const description = department !== row.room.name.trim() ? department : undefined;
                const placement = carouselPlacement(index, position, visible.length);
                const current = placement.depth === 0;
                const flipped = flippedId === row.room.id;
                return <div key={row.room.id} className={`${styles.cardPosition} ${carouselStyles.position}`}
                  aria-hidden={!placement.visible} data-flipped={flipped || undefined}
                  style={{ ...placement.style, filter: current ? 'none' : placement.style.filter }}>
                  <div className={styles.rotor}>
                    <button type="button" className={`${styles.cardFace} ${styles.card} ${carouselStyles.motion}`}
                      ref={button => {
                        if (button) buttonRefs.current.set(row.room.id, button);
                        else buttonRefs.current.delete(row.room.id);
                      }}
                      aria-current={current || undefined} inert={flipped || !placement.visible}
                      aria-label={[t('Zobrazit denní přehled sálu {0}', row.room.name), description, roomPhase && tr(roomPhase.name), status && tr(status.label)].filter(Boolean).join(', ')}
                      tabIndex={current ? 0 : -1} data-distant={placement.depth > 2 || undefined}
                      style={{ '--flow-card-color': roomPhase?.color } as CSSProperties}
                      onClick={() => openRoom(row)}>
                      <span lang={language} className={`${styles.cardLabels} ${carouselStyles.eyebrow}`}>
                        {roomPhase && <span className={styles.cardPhase}>{tr(roomPhase.name)}</span>}
                        {status && <span className={styles.cardState} data-tone={status.tone}>{tr(status.label)}</span>}
                      </span>
                      <strong lang={language} className={carouselStyles.title}>{row.room.name}</strong>
                      <span lang={language} className={carouselStyles.description}>{description}</span>
                    </button>
                    {detail?.roomId === row.room.id && <FlowRoomDayDetail row={row} phases={phases} now={now} todayKey={todayKey}
                      state={status?.label} events={eventsByRoom.get(row.room.id) ?? []} historyReady={historyReady}
                      open={flipped} reverseTriggerRef={reverseTriggerRef} onClose={closeRoom} />}
                  </div>
                </div>;
              })}
            </div>
          </div>
          <div className={styles.navigation} role="group" aria-label={tr('Listování sály')}>
            <button type="button" aria-label={tr('Předchozí sál')} aria-disabled={visible.length < 2} onClick={() => moveRoom(-1)}>
              <ChevronLeft size={18} aria-hidden="true" />
            </button>
            <span aria-live="polite">{t('{0} z {1}', count.format(position + 1), count.format(visible.length))}</span>
            <button type="button" aria-label={tr('Další sál')} aria-disabled={visible.length < 2} onClick={() => moveRoom(1)}>
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          </div>
        </>}
      </section>
    </>}
  </section>;
}
