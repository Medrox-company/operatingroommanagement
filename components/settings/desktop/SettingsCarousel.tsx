'use client';
import React, { useEffect, useRef, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { t, tr } from '../../../lib/i18n/translate';
import { getAppLanguage } from '../../../lib/i18n/language';
import { useAppLanguage } from '../../../contexts/LanguageContext';
import { carouselPlacement, wrapCarouselIndex } from '../../../lib/carousel-layout';
import { SettingsShell } from './SettingsShell';
import carouselStyles from '../../ui/carousel-layout.module.css';
import styles from './settings-desktop.module.css';

interface Item { id: string; title: string; description: string; icon: LucideIcon; accentColor: string }

/** Výchozí rozcestník Nastavení na počítači: karusel modulů s hlavičkou a vzhledem Statistik. */
export function SettingsCarousel({ items, activeIndex, onIndex, onOpen, viewToggle }: {
  /** Moduly přístupné přihlášenému uživateli. */
  items: Item[];
  activeIndex: number;
  onIndex: React.Dispatch<React.SetStateAction<number>>;
  onOpen: (id: string) => void;
  viewToggle: React.ReactNode;
}) {
  useAppLanguage();
  const [paused, setPaused] = useState(false);
  const pointerStartX = useRef<number | null>(null);
  const wheelLocked = useRef(false);
  const count = items.length;

  useEffect(() => {
    if (paused || count < 2 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const autoplay = window.setInterval(() => onIndex(current => (current + 1) % count), 5200);
    return () => window.clearInterval(autoplay);
  }, [paused, count, onIndex]);

  const goTo = (index: number) => { if (count > 0) onIndex(wrapCarouselIndex(index, count)); };

  return <div className={['app-module-shell settings-carousel-layout', styles.carousel].join(' ')}>
    <div className="app-module-content">
      <SettingsShell className={styles.carouselHost} kicker="SYSTEM CONFIGURATION" sections={[]} section="" onSection={() => {}} label="Moduly nastavení" tools={viewToggle}>
        <section
          data-settings-carousel
          className={['settings-carousel-stage', styles.stage, carouselStyles.stage].join(' ')}
          aria-label={tr('Moduly nastavení')}
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
          onFocusCapture={() => setPaused(true)}
          onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setPaused(false); }}
          onKeyDown={event => {
            const index = event.key === 'ArrowRight' ? activeIndex + 1 : event.key === 'ArrowLeft' ? activeIndex - 1
              : event.key === 'Home' ? 0 : event.key === 'End' ? count - 1 : null;
            if (index === null || count === 0) return;
            event.preventDefault();
            const target = wrapCarouselIndex(index, count);
            const card = event.currentTarget.querySelectorAll<HTMLButtonElement>('.settings-carousel-card')[target];
            onIndex(target);
            requestAnimationFrame(() => card?.focus({ preventScroll: true }));
          }}
          onWheel={event => {
            event.preventDefault();
            if (wheelLocked.current || Math.abs(event.deltaX) + Math.abs(event.deltaY) < 8) return;
            wheelLocked.current = true;
            goTo(activeIndex + ((event.deltaX || event.deltaY) > 0 ? 1 : -1));
            window.setTimeout(() => { wheelLocked.current = false; }, 520);
          }}
          onPointerDown={event => {
            if ((event.target as HTMLElement).closest('button')) return;
            pointerStartX.current = event.clientX;
          }}
          onPointerUp={event => {
            if (pointerStartX.current === null) return;
            const distance = event.clientX - pointerStartX.current;
            if (Math.abs(distance) > 45) goTo(activeIndex + (distance < 0 ? 1 : -1));
            pointerStartX.current = null;
          }}
          onPointerCancel={() => { pointerStartX.current = null; }}
        >
          {count === 0 && <p className={styles.carouselEmpty}>{tr('Nemáte přístup k žádnému modulu nastavení.')}</p>}
          <div className={['settings-carousel-card-frame', carouselStyles.frame].join(' ')}>
            {items.map(({ id, title, description, icon: Icon, accentColor }, index) => {
              const { depth, visible, style } = carouselPlacement(index, activeIndex, count);
              const isActive = depth === 0;
              return <button key={id} type="button"
                aria-label={t('{0} z {1}: {2}', tr(index + 1), tr(count), tr(title))}
                aria-current={isActive ? 'true' : undefined}
                aria-hidden={!visible}
                tabIndex={isActive ? 0 : -1}
                onClick={() => isActive ? onOpen(id) : goTo(index)}
                className={['settings-carousel-card', styles.slide, carouselStyles.motion].join(' ')}
                style={{
                  '--settings-accent': accentColor,
                  ...style,
                } as React.CSSProperties}>
                <span className={['settings-carousel-eyebrow', carouselStyles.eyebrow].join(' ')}>{tr('MODUL')}</span>
                <Icon className={['settings-carousel-icon', styles.slideIcon].join(' ')} strokeWidth={1.25} aria-hidden="true" />
                <span lang={getAppLanguage()} className={['settings-card-title', carouselStyles.title].join(' ')}>{tr(title)}</span>
                <span lang={getAppLanguage()} className={['settings-card-description', carouselStyles.description].join(' ')}>{tr(description)}</span>
              </button>;
            })}
          </div>
        </section>
      </SettingsShell>
    </div>
  </div>;
}
