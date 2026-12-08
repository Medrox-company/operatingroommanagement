'use client';
// i18n-presentation-enabled
import { t, tr } from '../lib/i18n/translate';
import { getAppLocale, getAppLanguage } from '../lib/i18n/language';
import { useAppLanguage } from '../contexts/LanguageContext';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Bell, BellOff, Smartphone, Save, Trash2, Search, Check, ChevronDown, Activity, SlidersHorizontal, Clock3, ShieldCheck, Volume2, Monitor, Info, Loader2, Play, type LucideIcon } from 'lucide-react';
import { AlertsDashboard, type AlertRoom } from './alerts/AlertsDashboard';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { MobileHeader } from './mobile/MobileShell';
import { WatchPairingCard } from './WatchPairingCard';
import { useAuth, ROLE_LABELS } from '../contexts/AuthContext';
import { useHospital } from '../contexts/HospitalContext';
import { useWorkflowStatusesContext } from '../contexts/WorkflowStatusesContext';
import type { OperatingRoom } from '../types';
import { EMPTY_PUSH_PREFERENCES, PUSH_EVENTS, PUSH_TONES, type PushEventKind, type PushPreferences, type PushRoomRule, type PushTone } from '../lib/push-preferences';
import { disconnectIosPush, isNativeIosPush, readPushSettings, registerIosPush, savePushSettings, type PushDeviceSettings } from '../lib/ios-push-client';
import './push-notification-settings.css';
import './mobile/mobile-settings-orbit.css';
import './push-notification-ios.css';

type Category = 'phases' | 'operations' | 'timing' | 'safety';
const CATEGORIES: { id: Category; label: string; icon: LucideIcon; description: string; events: PushEventKind[] }[] = [
  { id: 'phases', label: 'Fáze výkonu', icon: Activity, description: 'Upozornit při přechodu sálu do vybrané fáze.', events: [] },
  { id: 'operations', label: 'Provoz sálu', icon: SlidersHorizontal, description: 'Hygienický režim, pohyb pacienta, pauzy a zprávy ze sálu.', events: ['hygiene_on', 'hygiene_off', 'patient_called', 'patient_arrived', 'pause_on', 'pause_off', 'room_message', 'other'] },
  { id: 'timing', label: 'Čas a zpoždění', icon: Clock3, description: 'Překročené limity a nahlášené zpoždění pacienta nebo týmu.', events: ['time_limit', 'phase_limit', 'working_hours', 'expected_overtime', 'late_surgeon', 'late_anesthesiologist', 'late_arrival', 'patient_not_ready'] },
  { id: 'safety', label: 'Bezpečnost', icon: ShieldCheck, description: 'Změny stavu nouze a uzamčení operačního sálu.', events: ['emergency_on', 'emergency_off', 'room_locked', 'room_unlocked'] },
];
const EVENT_LABELS = new Map<string, string>(PUSH_EVENTS);
const countLabel = (count: number, one: string, few: string, many: string) => `${count} ${count === 1 ? one : count > 1 && count < 5 ? few : many}`;
const normalize = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase(getAppLocale());

function PushTonePicker({ tone, disabled, onChange }: { tone?: PushTone; disabled: boolean; onChange: (tone: PushTone) => void }) {
  const player = useRef<HTMLAudioElement>(null);
  const [previewError, setPreviewError] = useState(false);
  const selected = PUSH_TONES.find(option => option.id === tone) ?? PUSH_TONES[0];
  useEffect(() => {
    const audio = player.current;
    return () => audio?.pause();
  }, [selected.file]);

  const preview = async () => {
    const audio = player.current;
    if (!audio) return;
    setPreviewError(false);
    try {
      audio.currentTime = 0;
      await audio.play();
    } catch {
      if (player.current === audio) setPreviewError(true);
    }
  };

  return <div className="push-tone-picker">
    <label>
      <span>{tr('Tón oznámení')}</span>
      <select value={selected.id} disabled={disabled} onChange={event => {
        const option = PUSH_TONES.find(item => item.id === event.target.value);
        if (!option) return;
        player.current?.pause();
        setPreviewError(false);
        onChange(option.id);
      }}>
        {PUSH_TONES.map(option => <option key={option.id} value={option.id}>{tr(option.label)}</option>)}
      </select>
    </label>
    {selected.file && <>
      <audio key={selected.file} ref={player} src={`/notification-sounds/${selected.file}`} preload="none" />
      <button type="button" className="push-button" disabled={disabled} onClick={() => void preview()}>
        <Play size={15} aria-hidden="true" />{tr('Přehrát ukázku')}
      </button>
    </>}
    {previewError && <p role="status">{tr('Ukázku zvuku se nepodařilo přehrát.')}</p>}
  </div>;
}

export default function PushNotificationSettings({ rooms }: { rooms: OperatingRoom[] }) {
  useAppLanguage();
  const { user } = useAuth();
  const { activeHospitalId } = useHospital();
  const { workflowStatuses } = useWorkflowStatusesContext();
  const isMobileViewport = useMediaQuery('(max-width: 767px)');
  const native = isNativeIosPush();
  const [preferences, setPreferences] = useState<PushPreferences>(EMPTY_PUSH_PREFERENCES);
  const [device, setDevice] = useState<PushDeviceSettings | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const [dirty, setDirty] = useState(false);
  const [scope, setScope] = useState('');
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [activeRoomId, setActiveRoomId] = useState('');
  const [search, setSearch] = useState('');
  const [followedOnly, setFollowedOnly] = useState(false);
  // Retain this legacy state slot during live updates so unsaved preferences survive Fast Refresh.
  const [roomPickerOpen, setRoomPickerOpen] = useState(false);
  const editorRef = useRef<HTMLElement>(null);
  const currentScope = `${user?.id}:${activeHospitalId}`;
  const ready = scope === currentScope && device !== null;
  const hasEvents = preferences.rules.some(rule => rule.phaseIds.length || rule.events.length);
  const roomChoices = useMemo(() => [
    ...rooms.map(room => ({ id: room.id, name: room.name, department: room.department, available: true })),
    ...preferences.rules.filter(rule => !rooms.some(room => room.id === rule.roomId)).map(rule => ({ id: rule.roomId, name: 'Nedostupný sál', department: 'Sál již není v aktuálním seznamu', available: false })),
  ], [rooms, preferences.rules, getAppLanguage()]);
  const activeRoom = roomChoices.find(room => room.id === activeRoomId) || roomChoices.find(room => room.id === preferences.rules[0]?.roomId) || roomChoices[0];
  const activeRule = preferences.rules.find(rule => rule.roomId === activeRoom?.id);
  const visibleRooms = roomChoices.filter(room => (!followedOnly || preferences.rules.some(rule => rule.roomId === room.id)) && normalize(`${room.name} ${room.department}`).includes(normalize(search)));
  const selectedCount = (activeRule?.phaseIds.length || 0) + (activeRule?.events.length || 0);
  const selectedLabels = [
    ...(activeRule?.phaseIds || []).map(id => workflowStatuses.find(phase => phase.id === id)?.name || 'Dříve vybraná fáze'),
    ...(activeRule?.events || []).map(id => EVENT_LABELS.get(id) || id),
  ];
  const categoryCount = (id: Category) => id === 'phases' ? activeRule?.phaseIds.length || 0 : CATEGORIES.find(item => item.id === id)!.events.filter(event => activeRule?.events.includes(event)).length;
  const isCategorySelected = (category: typeof CATEGORIES[number]) => category.id === 'phases'
    ? workflowStatuses.length > 0 && workflowStatuses.every(phase => activeRule?.phaseIds.includes(phase.id))
    : category.events.every(event => activeRule?.events.includes(event));

  useEffect(() => {
    // A loaded form keeps its local edits when the development view refreshes.
    // Account/hospital changes remount this page through its parent scope key.
    if (scope === currentScope && device !== null) return;
    const controller = new AbortController();
    setBusy(true); setError(''); setSaved(''); setDevice(null); setPreferences(EMPTY_PUSH_PREFERENCES); setDirty(false); setScope(currentScope); setActiveRoomId('');
    void readPushSettings(controller.signal, { userId: user.id, hospitalId: activeHospitalId }).then(data => {
      if (!controller.signal.aborted) { setDevice(data); setPreferences(data.preferences); setActiveRoomId(data.preferences.rules[0]?.roomId || ''); }
    }).catch(reason => { if (!controller.signal.aborted) setError(reason.message); })
      .finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [currentScope, loadAttempt]);

  const change = (next: PushPreferences) => { setPreferences(next); setDirty(true); setSaved(''); setError(''); };
  const updateRule = (updates: Partial<PushRoomRule>) => {
    if (!activeRoom || !ready || busy) return;
    const rule: PushRoomRule = { roomId: activeRoom.id, phaseIds: [], events: [], ...activeRule, ...updates };
    change({ ...preferences, rules: activeRule ? preferences.rules.map(item => item.roomId === rule.roomId ? rule : item) : [...preferences.rules, rule] });
  };
  const toggleAll = (currentCategory: typeof CATEGORIES[number]) => {
    const allSelected = isCategorySelected(currentCategory);
    if (currentCategory.id === 'phases') {
      const ids = new Set(workflowStatuses.map(phase => phase.id));
      updateRule({ phaseIds: allSelected ? (activeRule?.phaseIds || []).filter(id => !ids.has(id)) : [...new Set([...(activeRule?.phaseIds || []), ...ids])] });
    } else {
      updateRule({ events: allSelected ? (activeRule?.events || []).filter(id => !currentCategory.events.includes(id)) : [...new Set([...(activeRule?.events || []), ...currentCategory.events])] });
    }
  };
  /** Hromadná změna v tabulce na počítači: jen přidá nebo odebere zvolené události, ostatní výběr sálů nechá. */
  const selectOptions = (roomIds: string[], category: string, options: string[], on: boolean) => {
    if (!ready || busy) return;
    const ids = new Set(roomIds.filter(id => rooms.some(room => room.id === id)));
    const edit = <T extends string>(current: T[]) => on ? [...new Set([...current, ...options as T[]])] : current.filter(id => !options.includes(id));
    const update = (rule: PushRoomRule): PushRoomRule => category === 'phases' ? { ...rule, phaseIds: edit(rule.phaseIds) } : { ...rule, events: edit(rule.events) };
    const known = new Set(preferences.rules.map(rule => rule.roomId));
    change({ ...preferences, rules: [
      // Sál bez jediné události není sledovaný, prázdné pravidlo proto nezůstává.
      ...preferences.rules.map(rule => ids.has(rule.roomId) ? update(rule) : rule).filter(rule => !ids.has(rule.roomId) || rule.phaseIds.length + rule.events.length > 0),
      ...(on ? [...ids].filter(id => !known.has(id)).map(id => update({ roomId: id, phaseIds: [], events: [] })) : []),
    ] });
  };
  const save = async (enable = device?.enabled || false) => {
    if (!ready) return;
    setBusy(true); setError(''); setSaved('');
    try {
      if (enable && !await registerIosPush(true)) throw new Error('Upozornění nejsou povolená. Povolte je v Nastavení iPhonu → Oznámení → Operatingroom Manager.');
      const next = await savePushSettings(preferences, enable, undefined, { userId: user.id, hospitalId: activeHospitalId });
      setDevice(next); setDirty(false);
      setSaved(enable ? next.configured ? 'Upozornění jsou zapnutá pro tento iPhone.' : 'Nastavení je uložené. Doručování čeká na aktivaci služby.' : 'Nastavení pro toto zařízení bylo uloženo.');
    } catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  };
  const disable = async () => {
    setBusy(true); setError('');
    try {
      if (native) await disconnectIosPush();
      const next = await savePushSettings(preferences, false, undefined, { userId: user.id, hospitalId: activeHospitalId });
      setDevice(next); setDirty(false); setSaved('Upozornění na tomto zařízení jsou vypnutá.');
    } catch (reason) { setError((reason as Error).message); } finally { setBusy(false); }
  };
  const selectRoom = (id: string) => {
    setActiveRoomId(id);

  };
  const deviceStatus = busy && !device ? 'Načítání…' : !device ? 'Nedostupné' : device.enabled ? device.configured ? 'Zapnuto' : 'Čeká na aktivaci' : 'Vypnuto';
  const deviceNote = !native ? 'Oznámení povolíte v iOS aplikaci. Výběr v prohlížeči platí pouze pro tento prohlížeč.' : !hasEvents ? 'Nejprve vyberte sál a události. Potom povolte oznámení na tomto iPhonu.' : !device?.configured ? 'Výběr si můžete uložit. Doručování bude dostupné po dokončení aktivace služby.' : 'Nastavení platí pro tento účet, nemocnici a iPhone.';
  const DeviceIcon = native ? Smartphone : Monitor;
  const tonePicker = native ? <PushTonePicker tone={preferences.tone} disabled={busy || !ready}
    onChange={tone => change({ ...preferences, tone })} /> : null;

  if (!isMobileViewport) {
    const alertRooms: AlertRoom[] = roomChoices.map(room => {
      const rule = preferences.rules.find(item => item.roomId === room.id);
      return { ...room, department: room.department ?? '', followed: Boolean(rule), selected: {
        phases: rule?.phaseIds ?? [], ...Object.fromEntries(CATEGORIES.slice(1).map(item => [item.id, item.events.filter(event => rule?.events.includes(event))])),
      } };
    });
    const shown = new Set(visibleRooms.map(room => room.id));
    return <AlertsDashboard allRooms={alertRooms} rooms={alertRooms.filter(room => shown.has(room.id))}
      categories={CATEGORIES.map(item => ({ id: item.id, label: item.label, description: item.description,
        note: item.id === 'timing' ? 'Pozdní příchody se oznamují po nahlášení na sále. Délka fáze vychází z nastavení nemocnice.' : undefined,
        options: item.id === 'phases' ? workflowStatuses.map(phase => ({ id: phase.id, label: phase.name, color: phase.accent_color })) : item.events.map(event => ({ id: event, label: EVENT_LABELS.get(event) ?? event })) }))}
      ready={ready} busy={busy} saving={Boolean(device)} error={error} saved={saved} dirty={dirty}
      search={search} onSearch={setSearch} followedOnly={followedOnly} onFollowedOnly={setFollowedOnly}
      activeRoomId={activeRoom?.id ?? null} onActiveRoom={setActiveRoomId} onSelect={selectOptions}
      onUnfollow={id => change({ ...preferences, rules: preferences.rules.filter(rule => rule.roomId !== id) })}
      onSave={() => void save()} onRevert={() => { if (device) { setPreferences(device.preferences); setDirty(false); setError(''); } }} onReload={() => setLoadAttempt(n => n + 1)}
      delivery={{ native, user: user?.name || String(tr('Osobní upozornění')), role: user && user.name !== ROLE_LABELS[user.role] ? ROLE_LABELS[user.role] : '', status: deviceStatus, enabled: Boolean(device?.enabled), sound: preferences.sound,
        canToggle: !busy && ready && (Boolean(device?.enabled) || hasEvents), note: deviceNote }}
      tonePicker={tonePicker} onSound={sound => change({ ...preferences, sound })} onDelivery={() => device?.enabled ? void disable() : void save(true)} />;
  }

  return <div className="push-settings-scroll push-ios-screen mobile-ios-screen m-dark">
    <div className="push-settings app-module-shell">
    <div className="push-layout app-module-content">
      <header className="push-page-heading">
        <div className="md:hidden"><MobileHeader title={tr("Upozornění")} /></div>
      </header>

      <div className="push-preferences">
      <div className="push-workspace">
        <div className="push-sidebar">
        <aside className="push-room-picker push-room-boxes m-unified-card" aria-labelledby="push-rooms-title">
          <h2 id="push-rooms-title">{tr("Operační sály")}</h2>
          <div className="push-room-browser" id="push-room-browser"><label className="push-search"><Search size={17} strokeWidth={1.7} /><input type="search" aria-label={tr("Hledat operační sál")} placeholder={tr("Najít sál nebo obor…")} value={search} onChange={event => setSearch(event.target.value)} /></label>
          <div className="push-room-filter" aria-label={tr("Filtrovat seznam sálů")}><button type="button" aria-pressed={!followedOnly} onClick={() => setFollowedOnly(false)}>{tr("Všechny")}</button><button type="button" aria-pressed={followedOnly} onClick={() => setFollowedOnly(true)}>{tr("Sledované ")}<span>{tr(preferences.rules.length)}</span></button></div>
          <ul className="push-room-list" aria-label={tr("Vybrat sál k nastavení")}>{visibleRooms.map(room => {
            return <li key={room.id}><button type="button" className={`push-room-item${activeRoom?.id === room.id ? ' is-active' : ''}`} aria-pressed={activeRoom?.id === room.id} aria-label={t("Nastavit upozornění: {0}", room.name)} onClick={() => selectRoom(room.id)}><span className="push-room-copy"><strong>{room.name}</strong></span></button></li>;
          })}</ul>
          {tr(visibleRooms.length === 0 && <div className="push-list-empty"><Search size={23} /><p>{tr(search ? 'Žádný sál neodpovídá hledání.' : 'Zatím nesledujete žádný sál.')}</p><button className="push-text-button" type="button" onClick={() => { setSearch(''); setFollowedOnly(false); }}>{tr("Zobrazit všechny sály")}</button></div>)}
          </div>
        </aside>

        </div>

        <details className="push-delivery">
          <summary><DeviceIcon size={20} strokeWidth={1.6} /><span>{tr("Doručování")}<small>{tr(native ? 'Tento iPhone' : 'Tento prohlížeč')} · {tr(deviceStatus)}</small></span><ChevronDown size={17} aria-hidden="true" /></summary>
      <section className="push-device m-unified-card" aria-label={tr("Nastavení zařízení")}>
        <div className="push-device-identity"><span className="push-icon-tile"><DeviceIcon size={23} strokeWidth={1.6} /></span><div><span className="push-eyebrow">{tr(native ? 'Tento iPhone' : 'Tento prohlížeč')}</span><h2>{tr(user?.name || 'Osobní upozornění')}</h2><p>{user && user.name !== ROLE_LABELS[user.role] ? ROLE_LABELS[user.role] : tr('Osobní nastavení oznámení')}</p></div></div>
        <div className="push-device-controls">
          <span className={`push-state${device?.enabled ? ' is-enabled' : ''}`}><span />{tr(deviceStatus)}</span>
          <label className="push-sound"><Volume2 size={18} strokeWidth={1.6} /><span>{tr("Zvuk")}</span><input type="checkbox" role="switch" aria-label={tr("Zvuk oznámení")} checked={preferences.sound} disabled={busy || !ready} onChange={event => change({ ...preferences, sound: event.target.checked })} /><span className="push-switch" aria-hidden="true" /></label>
          {tr(native && <button type="button" className="push-button push-button-primary" disabled={busy || !ready || (!device?.enabled && !hasEvents)} onClick={() => device?.enabled ? void disable() : void save(true)}>{tr(device?.enabled ? <BellOff size={16} /> : <Bell size={16} />)}{tr(device?.enabled ? 'Vypnout oznámení' : 'Povolit oznámení')}</button>)}
        </div>
        {tonePicker}
        <div className="push-device-note"><Info size={15} /><p>{tr(deviceNote)}</p></div>
        {tr(!busy && !device && error && <button type="button" className="push-button" onClick={() => setLoadAttempt(n => n + 1)}>{tr("Zkusit znovu načíst nastavení")}</button>)}
      </section>
        </details>

        <WatchPairingCard />

        <section ref={editorRef} tabIndex={-1} className="push-editor m-unified-card" aria-labelledby="push-editor-title">
          <h2 id="push-editor-title" className="sr-only">{tr("Upozornění pro ")}{tr(activeRoom?.name || 'operační sál')}</h2>
          {tr(activeRoom ? <>
            <div className="push-event-grid">
            {tr(CATEGORIES.map(currentCategory => {
              const category = currentCategory.id;
              const selected = categoryCount(category);
              const total = category === 'phases' ? workflowStatuses.length : currentCategory.events.length;
              return <section className="push-category-card" data-category={category} key={category} aria-labelledby={`push-category-${category}`}>
                <header className="push-card-heading">
                  <div className="push-card-symbol"><currentCategory.icon size={23} strokeWidth={1.5} aria-hidden="true" /><span>{tr(selected)} / {tr(total)}</span></div>
                  <h3 id={`push-category-${category}`}>{tr(currentCategory.label)}</h3>
                  <p>{tr(currentCategory.description)}</p>
                </header>
                <div className="push-group-heading"><span>{tr(selected ? countLabel(selected, 'vybraná událost', 'vybrané události', 'vybraných událostí') : 'Zatím bez výběru')}</span><button type="button" className="push-text-button" aria-label={t("{0}: {1}", tr(isCategorySelected(currentCategory) ? 'Zrušit výběr' : 'Vybrat vše'), tr(currentCategory.label))} disabled={busy || !ready || !activeRoom.available || (category === 'phases' && !workflowStatuses.length)} onClick={() => toggleAll(currentCategory)}>{tr(isCategorySelected(currentCategory) ? 'Zrušit výběr' : 'Vybrat vše')}</button></div>
              <fieldset className="push-options" disabled={busy || !ready || !activeRoom.available}><legend className="sr-only">{tr(currentCategory.label)}{tr(" pro ")}{tr(activeRoom.name)}</legend>
                {tr(category === 'phases' ? workflowStatuses.map(phase => <label className={`push-choice push-choice-phase${activeRule?.phaseIds.includes(phase.id) ? ' is-checked' : ''}`} key={phase.id}>
                  <span className="push-choice-copy"><span className="push-phase-dot" style={{ background: phase.accent_color }} /><strong>{tr(phase.name)}</strong></span>
                  <input type="checkbox" role="switch" aria-label={tr(phase.name)} checked={activeRule?.phaseIds.includes(phase.id) || false} onChange={event => updateRule({ phaseIds: event.target.checked ? [...(activeRule?.phaseIds || []), phase.id] : (activeRule?.phaseIds || []).filter(id => id !== phase.id) })} /><span className="push-choice-check" aria-hidden="true" />
                </label>) : currentCategory.events.map(kind => <label className={`push-choice${activeRule?.events.includes(kind) ? ' is-checked' : ''}`} key={kind}><span className="push-choice-copy"><strong>{tr(EVENT_LABELS.get(kind))}</strong></span><input type="checkbox" role="switch" aria-label={tr(EVENT_LABELS.get(kind))} checked={activeRule?.events.includes(kind) || false} onChange={event => updateRule({ events: event.target.checked ? [...(activeRule?.events || []), kind] : (activeRule?.events || []).filter(id => id !== kind) })} /><span className="push-choice-check" aria-hidden="true" /></label>))}
              </fieldset>
              {tr(category === 'timing' && <p className="push-context-note"><Info size={15} />{tr("Pozdní příchody se oznamují po nahlášení na sále. Délka fáze vychází z nastavení nemocnice.")}</p>)}
              {tr(category === 'phases' && workflowStatuses.length === 0 && <p className="push-context-note">{tr("Pro tuto nemocnici nejsou dostupné žádné fáze.")}</p>)}
              </section>;
            }))}
            </div>
            {tr(!activeRoom.available && <p className="push-context-note">{tr("Tento sál již není dostupný. Jeho odběr můžete odstranit níže.")}</p>)}
            {tr(activeRule && <details className="push-selection-summary">
              <summary><span>{tr(countLabel(selectedCount, 'vybraná událost', 'vybrané události', 'vybraných událostí'))}</span><ChevronDown size={15} aria-hidden="true" /></summary>
              {tr(selectedLabels.length ? <ul aria-label={tr("Vybrané události pro tento sál")}>{tr(selectedLabels.map((label, index) => <li key={`${index}:${label}`}><Check size={12} />{tr(label)}</li>))}</ul> : <p>{tr("Pro tento sál zatím nejsou vybrané žádné události.")}</p>)}
              <button type="button" className="push-text-button push-remove" disabled={busy || !ready} onClick={() => change({ ...preferences, rules: preferences.rules.filter(rule => rule.roomId !== activeRoom.id) })}><Trash2 size={14} />{tr("Zrušit sledování sálu")}</button>
            </details>)}
          </> : <div className="push-no-room"><Bell size={36} strokeWidth={1.2} /><h3>{tr("Zatím tu nejsou žádné sály")}</h3><p>{tr("Po přidání sálů nemocnice si zde nastavíte vlastní upozornění.")}</p></div>)}
        </section>

      </div>
      <footer className={`push-save m-unified-card${dirty ? ' has-changes' : ''}${error ? ' has-error' : ''}`}>
        <div className="push-save-status" aria-live="polite">{tr(busy ? <><Loader2 size={18} className="push-loading" /><span role="status">{tr(device ? 'Ukládám nastavení…' : 'Načítám nastavení…')}</span></> : error ? <><Info size={18} /><span role="alert" className="push-error">{tr(error)}</span></> : <><span className="push-save-indicator">{tr(dirty ? <span /> : <Check size={16} />)}</span><div><strong>{tr(dirty ? 'Neuložené změny' : saved ? 'Nastavení uloženo' : 'Vše je aktuální')}</strong><p>{tr(saved || (dirty ? 'Změny se projeví až po uložení.' : 'Na zamčené obrazovce jen sál a typ události.'))}</p></div></>)}</div>
        <button type="button" className="push-button push-button-primary" aria-label={tr("Uložit nastavení")} disabled={busy || !ready || !dirty} onClick={() => void save()}><Save size={17} /><span className="md:hidden">{tr("Uložit")}</span><span className="hidden md:inline">{tr("Uložit nastavení")}</span></button>
      </footer>
      </div>
    </div>
    </div>
  </div>;
}
