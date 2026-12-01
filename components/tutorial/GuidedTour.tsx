'use client';
// i18n-presentation-enabled
import { tr } from '../../lib/i18n/translate';
import { useAppLanguage } from '../../contexts/LanguageContext';


import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Lock, MousePointerClick, X } from 'lucide-react';

export interface TourStep {
  id: string;
  /** Název kapitoly — zobrazuje se nad titulkem a v liště dole. */
  chapter: string;
  title: string;
  /** Výklad. Pole se vykreslí jako odrážky. */
  body: React.ReactNode | string[];
  /** CSS selektor cíle. Bez něj se karta zobrazí uprostřed obrazovky. */
  target?: string;
  /** Co má uživatel udělat. Bez toho se krok posouvá tlačítkem Další. */
  action?: string;
  /** Splněno? Krok se posune sám, jakmile podmínka nastane. */
  awaits?: () => boolean;
  /** Odsazení záře od cíle. */
  padding?: number;
  /** Přednostní strana karty vůči cíli. */
  placement?: 'left' | 'right' | 'top' | 'bottom';
}

interface Rect { top: number; left: number; width: number; height: number; radius: number; }

interface GuidedTourProps {
  steps: TourStep[];
  index: number;
  onIndex: (index: number) => void;
  onClose: () => void;
}

const CARD_W = 420;
/** Odhad výšky karty, než se změří ta skutečná. */
const CARD_FALLBACK_H = 240;
const GAP = 26;
/** Místo u spodní hrany pro lištu kapitol. */
const RAIL_H = 74;

/** Prvky, které se nesmí zamykat — celoobrazovkové panely musí zůstat ovladatelné. */
const NEVER_LOCKED = ['staff-picker', 'notification-panel'];

/**
 * Na výkladovém kroku (bez úkolu) se cíl jen ukazuje, ale nejde na něj kliknout.
 * Bez toho by uživatel u výkladu o středovém kruhu mohl omylem odbavit přechod
 * do další fáze dřív, než na něj v nápovědě přijde řada.
 */
function useLockTarget(selector: string | undefined, locked: boolean) {
  useEffect(() => {
    if (!selector || !locked) return;
    if (NEVER_LOCKED.some(name => selector.includes(name))) return;
    let current: HTMLElement | null = null;
    let frame = 0;
    let stop = false;

    const tick = () => {
      if (stop) return;
      const found = (Array.from(document.querySelectorAll(selector)) as HTMLElement[])
        .find(node => {
          const box = node.getBoundingClientRect();
          return box.width > 0 && box.height > 0;
        }) ?? null;
      if (found !== current) {
        current?.classList.remove('tut-locked');
        found?.classList.add('tut-locked');
        current = found;
      }
      frame = window.requestAnimationFrame(tick);
    };

    tick();
    return () => {
      stop = true;
      window.cancelAnimationFrame(frame);
      current?.classList.remove('tut-locked');
    };
  }, [selector, locked]);
}

/** Sleduje pozici cíle — cíl se může hýbat (animace, otevření překryvu). */
function useTargetRect(selector: string | undefined, padding: number): Rect | null {
  const [rect, setRect] = useState<Rect | null>(null);

  useLayoutEffect(() => {
    // Zář se při změně cíle nejdřív zhasne. Bez toho zůstala svítit na prvku
    // z minulého kroku, když se nový cíl v daném rozložení nevykresluje.
    setRect(null);
    if (!selector) return;
    let frame = 0;
    let stop = false;

    const measure = () => {
      if (stop) return;
      // Stejný selektor sedí na mobilní i desktopové variantě téhož ovládání;
      // skrytá varianta má nulovou plochu, proto se bere první vykreslená.
      const el = (Array.from(document.querySelectorAll(selector)) as HTMLElement[])
        .find(node => {
          const box = node.getBoundingClientRect();
          return box.width > 0 && box.height > 0;
        });
      if (el) {
        const box = el.getBoundingClientRect();
        // Záře kopíruje zaoblení cíle — kruhové tlačítko zůstane kruhem,
        // karta kartou. Bez toho by se z každého většího prvku stala tobolka.
        const raw = window.getComputedStyle(el).borderTopLeftRadius || '0';
        const own = raw.includes('%')
          ? Math.min(box.width, box.height) / 2
          : parseFloat(raw) || 0;
        const radius = own > Math.min(box.width, box.height) / 2 - 1
          ? Math.min(box.width, box.height) / 2 + padding
          : own + padding;
        // Zabalené prvky (motion.button během animace) mají chvíli nulovou plochu.
        if (box.width > 0 && box.height > 0) {
          setRect(previous => {
            const next = {
              top: box.top - padding,
              left: box.left - padding,
              width: box.width + padding * 2,
              height: box.height + padding * 2,
              radius,
            };
            if (previous
              && Math.abs(previous.radius - next.radius) < 0.5
              && Math.abs(previous.top - next.top) < 0.5
              && Math.abs(previous.left - next.left) < 0.5
              && Math.abs(previous.width - next.width) < 0.5
              && Math.abs(previous.height - next.height) < 0.5) return previous;
            return next;
          });
        }
      } else {
        setRect(null);
      }
      frame = window.requestAnimationFrame(measure);
    };

    measure();
    return () => { stop = true; window.cancelAnimationFrame(frame); };
  }, [selector, padding]);

  return rect;
}

/** Karta se umístí tam, kde nezakryje cíl a celá se vejde do okna. */
function placeCard(rect: Rect | null, cardH: number, preferred?: TourStep['placement']) {
  if (typeof window === 'undefined') return { top: 0, left: 0 };
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  // Karta se nesmí dostat pod spodní hranu ani pod lištu kapitol.
  const minTop = GAP;
  const maxTop = Math.max(minTop, vh - cardH - GAP - RAIL_H);
  const clamp = (top: number, left: number) => ({
    top: Math.min(Math.max(minTop, top), maxTop),
    left: Math.min(Math.max(GAP, left), Math.max(GAP, vw - CARD_W - GAP)),
  });

  if (!rect) return clamp(vh / 2 - cardH / 2, vw / 2 - CARD_W / 2);

  const space = {
    right: vw - (rect.left + rect.width),
    left: rect.left,
    bottom: vh - (rect.top + rect.height) - RAIL_H,
    top: rect.top,
  };
  const order: Array<'right' | 'left' | 'bottom' | 'top'> = preferred
    ? ([preferred, 'right', 'left', 'bottom', 'top'] as const)
      .filter((value, i, all) => all.indexOf(value) === i) as never
    : (['right', 'left', 'bottom', 'top'] as const)
      .slice()
      .sort((a, b) => space[b] - space[a]);

  const side = order.find(candidate => (
    (candidate === 'right' || candidate === 'left')
      ? space[candidate] >= CARD_W + GAP
      : space[candidate] >= cardH + GAP
  )) ?? order[0];

  if (side === 'right') return clamp(rect.top + rect.height / 2 - cardH / 2, rect.left + rect.width + GAP);
  if (side === 'left') return clamp(rect.top + rect.height / 2 - cardH / 2, rect.left - CARD_W - GAP);
  if (side === 'bottom') return clamp(rect.top + rect.height + GAP, rect.left + rect.width / 2 - CARD_W / 2);
  return clamp(rect.top - cardH - GAP, rect.left + rect.width / 2 - CARD_W / 2);
}

export default function GuidedTour({ steps, index, onIndex, onClose }: GuidedTourProps) {
  useAppLanguage();
  const step = steps[index];
  const rect = useTargetRect(step?.target, step?.padding ?? 10);
  useLockTarget(step?.target, Boolean(step && !step.action));
  // Karta se měří, ne odhaduje — text má proměnlivou délku a při odhadu
  // vyšší karta přetekla přes spodní hranu obrazovky.
  const cardRef = useRef<HTMLDivElement>(null);
  const furthestRef = useRef(0);
  const [cardH, setCardH] = useState(CARD_FALLBACK_H);

  useLayoutEffect(() => {
    const el = cardRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const update = () => setCardH(el.getBoundingClientRect().height || CARD_FALLBACK_H);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [index]);
  const isLast = index === steps.length - 1;

  // Čekání na akci: krok se posune sám, ale jen když podmínka v okamžiku
  // vstupu do kroku ještě neplatila. Jinak by se přeskočil hned po zobrazení.
  const [armed, setArmed] = useState(false);
  const [satisfied, setSatisfied] = useState(false);

  useEffect(() => {
    setSatisfied(false);
    setArmed(step?.awaits ? !step.awaits() : false);
  }, [step]);

  useEffect(() => {
    if (!step?.awaits || !armed || satisfied) return;
    const timer = window.setInterval(() => {
      if (step.awaits?.()) setSatisfied(true);
    }, 120);
    return () => window.clearInterval(timer);
  }, [step, armed, satisfied]);

  // Klávesnice i lišta kapitol musí znát, jestli krok čeká na akci. Ref proto,
  // že efekt s posluchačem kláves se kvůli tomu nemá znovu navazovat.
  const blockedRef = useRef(false);

  const goNext = useCallback(() => {
    if (isLast) onClose();
    else onIndex(index + 1);
  }, [index, isLast, onClose, onIndex]);

  useEffect(() => {
    if (!satisfied) return;
    const timer = window.setTimeout(goNext, 780);
    return () => window.clearTimeout(timer);
  }, [satisfied, goNext]);

  // Cíl, který v daném rozložení neexistuje (prvek schovaný na úzké obrazovce,
  // vypnutý modul), se přeskočí — místo karty uprostřed prázdné obrazovky.
  useEffect(() => {
    if (!step?.target || rect) return;
    const timer = window.setTimeout(() => {
      const visible = Array.from(document.querySelectorAll(step.target as string))
        .some(node => {
          const box = (node as HTMLElement).getBoundingClientRect();
          return box.width > 0 && box.height > 0;
        });
      if (!visible) goNext();
    }, 1400);
    return () => window.clearTimeout(timer);
  }, [step, rect, goNext]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { onClose(); return; }
      if (event.key === 'ArrowRight') { event.preventDefault(); if (!blockedRef.current) goNext(); }
      if (event.key === 'ArrowLeft' && index > 0) { event.preventDefault(); onIndex(index - 1); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [goNext, index, onClose, onIndex]);

  if (!step) return null;

  const waiting = Boolean(step.awaits) && armed && !satisfied;
  blockedRef.current = waiting;
  // Cíl přes celou obrazovku (otevřený adresář personálu, panel notifikací)
  // se nezvýrazňuje — ztmavení by ho překrylo a rámeček by lemoval celé okno.
  // Zůstane jen vysvětlující karta a panel je plně čitelný.
  const fullScreenTarget = Boolean(rect)
    && rect.width >= window.innerWidth * 0.92
    && rect.height >= window.innerHeight * 0.92;
  const spot = fullScreenTarget ? null : rect;
  const position = placeCard(spot, cardH, step.placement);
  const chapters = steps.reduce<string[]>((list, item) => (
    list.includes(item.chapter) ? list : [...list, item.chapter]
  ), []);
  // Nejdál dosažený krok — dopředu se v liště kapitol skákat nedá.
  const reached = Math.max(index, furthestRef.current);
  furthestRef.current = reached;

  return (
    <div className="tut-root" role="region" aria-label={tr("Interaktivní nápověda")}>
      {tr(!fullScreenTarget && (
        <div
          className="tut-veil"
          data-full={spot ? undefined : 'true'}
          style={spot
            ? { top: spot.top, left: spot.left, width: spot.width, height: spot.height, ['--tut-radius' as string]: `${spot.radius}px` }
            : { top: '50%', left: '50%', width: 0, height: 0 }}
        />
      ))}

      {tr(spot && (
        <>
          <div
            className="tut-halo"
            style={{ top: spot.top, left: spot.left, width: spot.width, height: spot.height, ['--tut-radius' as string]: `${spot.radius}px` }}
          />
          {tr(waiting && (
            <div
              className="tut-tap"
              style={{
                top: spot.top + spot.height - 14,
                left: spot.left + spot.width - 14,
              }}
              aria-hidden
            >
              <MousePointerClick />
            </div>
          ))}
        </>
      ))}

      <button type="button" className="tut-close" onClick={onClose}>
        <X aria-hidden />{tr(" Ukončit nápovědu")}</button>

      <div
        ref={cardRef}
        className={spot ? 'tut-card app-dialog-surface' : 'tut-card tut-card--corner app-dialog-surface'}
        style={spot ? { top: position.top, left: position.left } : undefined}
        role="dialog"
        aria-live="polite"
        aria-label={tr(step.title)}
      >
        <div className="tut-card-top">
          <span className="tut-chapter"><i aria-hidden />{tr(step.chapter)}</span>
          <span className="tut-count">{tr(index + 1)} / {tr(steps.length)}</span>
        </div>

        <h3>{tr(step.title)}</h3>

        {tr(Array.isArray(step.body)
          ? <ul className="tut-list">{tr(step.body.map((line, i) => <li key={i}>{tr(line)}</li>))}</ul>
          : <p>{tr(step.body)}</p>)}

        {tr(step.action && (
          <div className={satisfied ? 'tut-do tut-done' : 'tut-do'}>
            {tr(satisfied ? <Check aria-hidden /> : <MousePointerClick aria-hidden />)}
            <span>{tr(satisfied ? 'Hotovo — pokračujeme dál.' : step.action)}</span>
          </div>
        ))}

        <div className="tut-actions">
          <button
            type="button"
            className="tut-btn tut-btn--ghost"
            onClick={() => onIndex(index - 1)}
            disabled={index === 0}
          >
            <ArrowLeft aria-hidden />{tr(" Zpět")}</button>
          <span className="tut-spacer" />
          {/* Krok s úkolem se nedá obejít — nápověda se posune, až ho uživatel
              opravdu provede. Tlačítko proto zůstává zamčené. */}
          <button
            type="button"
            className="tut-btn tut-btn--primary"
            onClick={goNext}
            disabled={waiting}
            title={tr(waiting ? 'Nejdřív proveďte úkol z nápovědy' : undefined)}
          >
            {tr(waiting ? 'Čekám na vás' : isLast ? 'Dokončit' : 'Další')}
            {tr(waiting ? <Lock aria-hidden /> : isLast ? <Check aria-hidden /> : <ArrowRight aria-hidden />)}
          </button>
        </div>
      </div>

      <nav className="tut-rail" aria-label={tr("Kapitoly nápovědy")}>
        {tr(chapters.map(chapter => {
          const first = steps.findIndex(item => item.chapter === chapter);
          const unlocked = first <= reached;
          return (
            <button
              key={chapter}
              type="button"
              data-active={chapter === step.chapter ? 'true' : undefined}
              data-locked={unlocked ? undefined : 'true'}
              disabled={!unlocked}
              title={tr(unlocked ? undefined : 'Kapitola se odemkne, až sem nápověda dojde')}
              onClick={() => onIndex(first)}
            >
              {tr(chapter)}
            </button>
          );
        }))}
        <span className="tut-rail-progress">{tr(index + 1)}/{tr(steps.length)}</span>
      </nav>
    </div>
  );
}
