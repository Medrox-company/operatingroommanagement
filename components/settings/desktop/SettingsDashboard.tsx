'use client';
import React from 'react';
import { ArrowRight, Building2, GalleryHorizontalEnd, LayoutGrid, Search, SlidersHorizontal, UserCog, Users, type LucideIcon } from 'lucide-react';
import { tr } from '../../../lib/i18n/translate';
import { useAppLanguage } from '../../../contexts/LanguageContext';
import { ROLE_LABELS, useAuth } from '../../../contexts/AuthContext';
import { useHospital } from '../../../contexts/HospitalContext';
import controls from '../../alerts/alerts-dashboard.module.css';
import financeStyles from '../../statistics/finance-dashboard.module.css';
import { SettingsBar, SettingsBody, SettingsShell, SideCard, SideNotes } from './SettingsShell';
import styles from './settings-desktop.module.css';

type Group = 'all' | 'provoz' | 'personal' | 'system';
interface Item { id: string; group: Exclude<Group, 'all'>; title: string; description: string; icon: LucideIcon }

const SECTIONS: { id: Group; label: string; title: string; icon: LucideIcon }[] = [
  { id: 'all', label: 'Vše', title: 'Moduly nastavení', icon: LayoutGrid },
  { id: 'provoz', label: 'Provoz', title: 'Moduly provozu', icon: Building2 },
  { id: 'personal', label: 'Personál', title: 'Moduly personálu', icon: Users },
  { id: 'system', label: 'Systém', title: 'Moduly systému', icon: SlidersHorizontal },
];
const GROUPS = SECTIONS.filter(item => item.id !== 'all');

/** Rozcestník Nastavení na počítači ve vzhledu Statistik. Moduly bez oprávnění sem nepřijdou. */
export function SettingsDashboard({ items, visible, group, onGroup, query, onQuery, onOpen, onCarousel }: {
  /** Moduly přístupné přihlášenému uživateli. */
  items: Item[];
  /** Moduly po hledání a výběru oblasti. */
  visible: Item[];
  group: Group;
  onGroup: (group: Group) => void;
  query: string;
  onQuery: (query: string) => void;
  onOpen: (id: string) => void;
  onCarousel: () => void;
}) {
  useAppLanguage();
  const { user, modules } = useAuth();
  const { activeHospital } = useHospital();
  const current = SECTIONS.find(item => item.id === group)!;
  const off = (modules ?? []).filter(module => !module.is_enabled);
  const count = (id: Group) => items.filter(item => id === 'all' || item.group === id).length;
  return <SettingsShell kicker="SYSTEM CONFIGURATION" sections={SECTIONS} section={group} onSection={id => onGroup(id as Group)} label="Kategorie modulů">
    <SettingsBar crumb={current.label} title={current.title}
      actions={<><label className={controls.search}><Search size={15} aria-hidden="true" /><input type="search" aria-label={tr('Hledat modul nastavení')} placeholder={tr('Hledat modul')} value={query} onChange={event => onQuery(event.target.value)} /></label><button type="button" className={controls.secondary} aria-label={tr('Zobrazit jako karusel')} onClick={onCarousel}><GalleryHorizontalEnd size={15} aria-hidden="true" />{tr('Karusel')}</button></>} />
    <SettingsBody section={group} label="Moduly nastavení" sideLabel="Souhrn nastavení" side={<>
      <SideCard icon={UserCog} title="Vaše přihlášení" text="Určuje, které moduly vidíte">
        <dl>
          <div><dt>{tr('Uživatel')}</dt><dd>{user?.name || '—'}</dd></div>
          <div><dt>{tr('Role')}</dt><dd>{user?.role ? tr(ROLE_LABELS[user.role] ?? user.role) : '—'}</dd></div>
          <div><dt>{tr('Zařízení')}</dt><dd>{activeHospital?.hospital_name || '—'}</dd></div>
        </dl>
      </SideCard>
      <SideCard icon={LayoutGrid} title="Přístupné moduly" text="Podle oprávnění vaší role">
        <dl>
          {GROUPS.map(item => <div key={item.id}><dt>{tr(item.label)}</dt><dd>{count(item.id)}</dd></div>)}
          <div><dt>{tr('Celkem')}</dt><dd>{count('all')}</dd></div>
        </dl>
      </SideCard>
      {(modules?.length ?? 0) > 0 && <SideNotes title="Stav aplikace" items={[off.length > 0
        ? { tone: 'warn', title: 'Vypnuté moduly aplikace', text: off.map(module => tr(module.name)).join(', ') }
        : { tone: 'good', title: 'Moduly aplikace', text: 'Všechny moduly aplikace jsou zapnuté.' }]} />}
    </>}>
      {visible.length === 0 ? <div className={financeStyles.status}><p>{tr(items.length === 0 ? 'Nemáte přístup k žádnému modulu nastavení.' : 'Žádný modul neodpovídá filtru.')}</p></div>
        : GROUPS.filter(item => visible.some(module => module.group === item.id)).map(item => {
          const members = visible.filter(module => module.group === item.id);
          return <section key={item.id} className={styles.group} aria-label={tr(item.label)}>
            <h3>{tr(item.label)}<span>{members.length}</span></h3>
            <div className={styles.modules}>{members.map(({ id, title, description, icon: Icon }) => <button key={id} type="button" className={styles.module} onClick={() => onOpen(id)}>
              <span className={styles.moduleHead}><span className={controls.tile} aria-hidden="true"><Icon size={17} strokeWidth={1.8} /></span><b>{tr(title)}</b></span>
              <span className={styles.moduleText}>{tr(description)}</span>
              <span className={styles.moduleFoot}>{tr('Otevřít')}<ArrowRight size={14} aria-hidden="true" /></span>
            </button>)}</div>
          </section>;
        })}
    </SettingsBody>
  </SettingsShell>;
}
