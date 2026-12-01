'use client';
// i18n-presentation-enabled
import { t, tr } from '../lib/i18n/translate';
import { getAppLocale, getAppLanguage } from '../lib/i18n/language';
import { useAppLanguage } from '../contexts/LanguageContext';


import React, { useMemo, useState } from 'react';
import ModulePageHeading from './ModulePageHeading';
import OperationalThresholdsPanel from './OperationalThresholdsPanel';
import { StatusesDashboard, type StatusDraft, type StatusFilter } from './statuses/StatusesDashboard';
import { useMediaQuery } from '../hooks/useMediaQuery';
import * as RadixDialog from '@radix-ui/react-dialog';
import {
  Activity,
  BarChart3,
  CheckCircle2,
  Edit3,
  Loader2,
  Radio,
  Save,
  Search,
  LayoutGrid,
  List,
  ToggleLeft,
  ToggleRight,
  UserRoundCheck,
  UserRoundX,
  X,
} from 'lucide-react';
import {
  useWorkflowStatusesContext,
  type WorkflowStatus,
} from '../contexts/WorkflowStatusesContext';

const COLORS = {
  cyan: '#36D9EC',
  green: '#34D399',
  amber: '#FBBF24',
  red: '#FB7185',
  blue: '#38BDF8',
  violet: '#A78BFA',
};

const fieldClass =
  'h-11 w-full rounded-xl border border-white/[0.09] bg-white/[0.025] px-3.5 text-sm text-white outline-none transition-colors placeholder:text-white/20 focus:border-cyan-300/40';

const specialTypeLabel = (status: WorkflowStatus) => {
  switch (status.special_type) {
    case 'pause':
      return 'Pauza';
    case 'hygiene':
      return 'Hygiena';
    case 'patient_called':
      return 'Volání pacienta';
    case 'patient_arrived_tract':
      return 'Příjezd pacienta';
    default:
      return 'Ruční aktivace';
  }
};

/** Karta statusu ve stejném jazyce jako karty modulů v Nastavení. */
const StatusCard: React.FC<{
  status: WorkflowStatus;
  saving: boolean;
  compact?: boolean;
  onEdit: () => void;
  onToggleActive: () => void;
  onToggleStatistics: () => void;
}> = ({ status, saving, compact = false, onEdit, onToggleActive, onToggleStatistics }) => {
  useAppLanguage();
  const accent = status.accent_color || COLORS.cyan;
  const order = status.is_special ? 'S' : String((status.sort_order ?? 0) + 1).padStart(2, '0');

  return (
    <article
      className={`relative flex h-full flex-col overflow-hidden rounded-xl border border-white/[0.06] bg-white/[0.025] py-3.5 pl-5 pr-4 transition-colors ${status.is_active ? 'hover:bg-white/[0.04]' : 'opacity-55 hover:opacity-80'}`}
      style={{ boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.025)' }}
    >
      <span className="absolute inset-y-0 left-0 w-[3px]" style={{ backgroundColor: `${accent}88` }} />

      <div className="flex items-center gap-3.5">
        {/* Pevná velikost dlaždice — pořadí i „S“ zabírají stejné místo. */}
        <span
          className="flex h-11 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border px-1 text-[12px] font-black leading-none tracking-[0.02em]"
          style={{ borderColor: `${accent}58`, backgroundColor: `${accent}1f`, color: accent }}
        >
          <span className="truncate">{tr(order)}</span>
        </span>

        <div className="min-w-0 flex-1">
          <h3 className="truncate text-[15px] font-bold leading-tight text-white/90">{tr(status.name)}</h3>
          <p className="mt-1 flex items-center gap-1.5 text-[9px] font-semibold uppercase tracking-[0.14em] text-white/30">
            <span
              className="inline-block h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: status.is_active ? COLORS.green : 'rgba(255,255,255,0.22)' }}
            />
            {tr(status.is_active ? 'Aktivní' : 'Neaktivní')}
            <span className="text-white/16">·</span>
            {tr(status.is_special ? 'Speciální' : 'Workflow')}
            <span className="text-white/16">·</span>
            {tr(status.is_special
              ? <span className="text-white/44">{tr("tlačítkem")}</span>
              : <><span className="tabular-nums text-white/44">{tr(status.default_duration_minutes || 0)}</span>{tr(" min")}</>)}
          </p>
        </div>

        <div className="flex shrink-0 gap-1.5">
          <button
            type="button"
            onClick={onToggleStatistics}
            disabled={saving}
            aria-label={tr(status.include_in_statistics ? `Vyřadit ${status.name} ze statistik` : `Zahrnout ${status.name} do statistik`)}
            title={tr(status.include_in_statistics ? 'Ve statistikách — kliknutím vyřadit' : 'Mimo statistiky — kliknutím zahrnout')}
            className={`grid h-8 w-8 place-items-center rounded-lg border transition-colors disabled:cursor-default ${status.include_in_statistics ? 'border-amber-200/[0.16] text-amber-200/70 hover:bg-amber-300/[0.08] hover:text-amber-100' : 'border-white/[0.065] text-white/28 hover:bg-white/[0.06] hover:text-white/70'}`}
          >
            <BarChart3 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onToggleActive}
            disabled={saving}
            aria-label={tr(status.is_active ? `Deaktivovat ${status.name}` : `Aktivovat ${status.name}`)}
            title={tr(status.is_active ? 'Deaktivovat status' : 'Aktivovat status')}
            className={`grid h-8 w-8 place-items-center rounded-lg border transition-colors disabled:cursor-default ${status.is_active ? 'border-emerald-200/[0.14] text-emerald-200/70 hover:bg-emerald-300/[0.08] hover:text-emerald-200' : 'border-white/[0.065] text-white/34 hover:bg-white/[0.06] hover:text-white/75'}`}
          >
            {tr(status.is_active ? <UserRoundCheck className="h-3.5 w-3.5" /> : <UserRoundX className="h-3.5 w-3.5" />)}
          </button>
          <button
            type="button"
            onClick={onEdit}
            aria-label={t("Upravit {0}", tr(status.name))}
            title={tr("Upravit status")}
            className="grid h-8 w-8 place-items-center rounded-lg border border-white/[0.065] text-white/42 transition-colors hover:bg-white/[0.06] hover:text-white/80"
          >
            <Edit3 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {tr(!compact && (
        <p className="mt-auto min-h-[30px] pt-3 text-[11.5px] leading-[15px] text-white/42 line-clamp-2">
          {tr(status.description || (status.is_special ? specialTypeLabel(status) : 'Bez doplňujícího popisu'))}
        </p>
      ))}
    </article>
  );
};

const StatusesManager: React.FC = () => {
  useAppLanguage();
  const isMobileViewport = useMediaQuery('(max-width: 767px)');
  const { statuses, loading, error: contextError, updateStatus, refreshStatuses } = useWorkflowStatusesContext();
  const [editingData, setEditingData] = useState<StatusDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusView, setStatusView] = useState<'cards' | 'list'>('cards');

  /** Přepínač zobrazení ve společném stylu hlaviček modulů. */
  const statusViewToggle = (
    <div className="module-header-tools flex items-center gap-1">
      {tr(([
        ['cards', 'Karty', LayoutGrid],
        ['list', 'Seznam', List],
      ] as const).map(([value, label, Icon]) => (
        <button
          key={value}
          type="button"
          onClick={() => setStatusView(value)}
          aria-pressed={statusView === value}
          title={t("Zobrazit jako {0}", tr(label.toLocaleLowerCase(getAppLocale())))}
          aria-label={t("Zobrazit jako {0}", tr(label.toLocaleLowerCase(getAppLocale())))}
          className="module-header-tool"
        >
          <Icon strokeWidth={1.65} aria-hidden="true" />
          <span className="module-header-label">{tr(label)}</span>
        </button>
      )))}
    </div>
  );

  const sortedStatuses = useMemo(
    () => [...statuses].sort((a, b) => {
      if (a.is_special !== b.is_special) return a.is_special ? 1 : -1;
      return (a.sort_order ?? 0) - (b.sort_order ?? 0);
    }),
    [statuses, getAppLanguage()],
  );

  const stats = useMemo(() => {
    const active = statuses.filter(status => status.is_active);
    return {
      total: statuses.length,
      active: active.length,
      inactive: statuses.length - active.length,
      statistics: statuses.filter(status => status.include_in_statistics).length,
      special: statuses.filter(status => status.is_special).length,
    };
  }, [statuses, getAppLanguage()]);

  const filteredStatuses = useMemo(() => {
    const query = searchQuery.trim().toLocaleLowerCase(getAppLocale());
    return sortedStatuses.filter(status => {
      const matchesFilter =
        filter === 'all'
        || (filter === 'active' && status.is_active)
        || (filter === 'inactive' && !status.is_active)
        || (filter === 'special' && status.is_special);
      const haystack = [
        status.name,
        status.description,
        status.special_type,
        status.is_special ? 'speciální tlačítko' : 'workflow',
      ].filter(Boolean).join(' ').toLocaleLowerCase(getAppLocale());
      return matchesFilter && (!query || haystack.includes(query));
    });
  }, [filter, searchQuery, sortedStatuses, getAppLanguage()]);

  const handleEdit = (status: WorkflowStatus) => {
    setEditingData({
      id: status.id,
      name: status.name,
      description: status.description || '',
      accent_color: status.accent_color,
      default_duration_minutes: status.default_duration_minutes || 0,
      include_in_statistics: status.include_in_statistics ?? true,
      is_active: status.is_active,
    });
    setError(null);
  };

  const handleCancel = () => {
    setEditingData(null);
    setError(null);
  };

  const handleSave = async () => {
    if (!editingData) return;

    setSaving(true);
    setError(null);
    const draft = editingData;

    try {
      setEditingData(null);
      await updateStatus(draft.id, {
        name: draft.name,
        description: draft.description,
        color: draft.accent_color,
        default_duration: draft.default_duration_minutes,
        count_in_statistics: draft.include_in_statistics,
        is_active: draft.is_active,
      });
    } catch (saveError) {
      setError('Nepodařilo se uložit změny statusu.');
      console.error('Error saving status:', saveError);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (status: WorkflowStatus) => {
    try {
      await updateStatus(status.id, { is_active: !status.is_active });
    } catch (toggleError) {
      console.error('Error toggling status:', toggleError);
    }
  };

  const handleToggleStatistics = async (status: WorkflowStatus) => {
    try {
      await updateStatus(status.id, { count_in_statistics: !status.include_in_statistics });
    } catch (toggleError) {
      console.error('Error toggling statistics:', toggleError);
    }
  };

  const editingStatus = editingData
    ? statuses.find(status => status.id === editingData.id)
    : null;

  if (!isMobileViewport) return (
    <StatusesDashboard
      statuses={sortedStatuses}
      visible={filteredStatuses}
      loading={loading}
      saving={saving}
      error={error}
      loadError={Boolean(contextError) && statuses.length === 0}
      filter={filter}
      onFilter={setFilter}
      search={searchQuery}
      onSearch={setSearchQuery}
      onReload={() => void refreshStatuses()}
      onToggleActive={status => void handleToggleActive(status)}
      onToggleStatistics={status => void handleToggleStatistics(status)}
      onEdit={handleEdit}
      draft={editingData}
      onDraft={setEditingData}
      onSaveDraft={() => void handleSave()}
      onCancelDraft={handleCancel}
    />
  );

  return (
    <div className="statistics-module min-h-full w-full pb-10 font-sans">
      <header className="mb-7">
        <ModulePageHeading
          icon={Activity}
          kicker={tr("WORKFLOW CONTROL")}
          title={tr("SPRÁVA")}
          mutedTitle={tr("STATUSŮ")}
          actions={statusViewToggle}
        />
      </header>

      <OperationalThresholdsPanel />

      {/* Stejná lišta jako v Rozpisu sálů a Operačních oborech. */}
      <section className="admin-toolbar hide-scrollbar mb-4 overflow-x-auto rounded-xl border border-white/[0.06] bg-white/[0.025] p-3">
        <div className="flex min-w-max items-center gap-2.5">
          {tr(([
            { label: 'Celkem statusů', value: stats.total, suffix: 'statusů', icon: Activity, color: COLORS.cyan },
            { label: 'Aktivní', value: stats.active, suffix: 'statusů', icon: UserRoundCheck, color: COLORS.green },
            { label: 'Neaktivní', value: stats.inactive, suffix: 'statusů', icon: UserRoundX, color: stats.inactive ? COLORS.amber : COLORS.green },
            { label: 'Ve statistikách', value: stats.statistics, suffix: 'statusů', icon: BarChart3, color: COLORS.blue },
            { label: 'Speciální', value: stats.special, suffix: 'tlačítek', icon: Radio, color: COLORS.violet },
          ] as const).map(({ label, value, suffix, icon: Icon, color }) => (
            <div key={label} className="relative flex h-[68px] w-[112px] shrink-0 items-center overflow-hidden rounded-lg border border-white/[0.05] bg-black/10 px-3 py-2.5 2xl:w-[128px]">
              <div className="flex w-full items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-[8px] font-semibold uppercase tracking-[0.08em] text-white/38" title={tr(label)}>{tr(label)}</p>
                  <div className="mt-1.5 flex items-baseline gap-1">
                    <span className="text-[22px] font-light leading-none tabular-nums text-white/95">{tr(value)}</span>
                    <span className="text-[8px] font-medium text-white/28">{tr(suffix)}</span>
                  </div>
                </div>
                <Icon className="h-4 w-4 shrink-0" style={{ color }} strokeWidth={1.5} />
              </div>
            </div>
          )))}

          <div className="ml-1 h-10 w-px shrink-0 bg-white/[0.07]" aria-hidden="true" />

          <div className="w-[104px] shrink-0">
            <h2 className="text-[11px] font-semibold leading-tight text-white/92">{tr("Workflow statusů")}</h2>
            <p className="mt-1 text-[8px] leading-tight text-white/38">{tr("Fáze operací")}</p>
          </div>

          <div className="grid shrink-0 grid-cols-4 rounded-lg border border-white/[0.055] bg-white/[0.025] p-0.5">
            {tr(([
              ['all', 'Všechny'],
              ['active', 'Aktivní'],
              ['inactive', 'Neaktivní'],
              ['special', 'Speciální'],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setFilter(id)}
                aria-pressed={filter === id}
                className={`h-8 rounded-md px-3 text-[8px] font-semibold uppercase tracking-[0.08em] ${filter === id ? 'bg-white/[0.09] text-cyan-200' : 'text-white/38 hover:text-white/70'}`}
              >
                {tr(label)}
              </button>
            )))}
          </div>

          <label className="flex h-10 w-[190px] shrink-0 items-center gap-2 rounded-lg border border-white/[0.055] bg-black/10 px-3">
            <Search className="h-4 w-4 shrink-0 text-white/30" />
            <input
              type="search"
              value={searchQuery}
              onChange={event => setSearchQuery(event.target.value)}
              placeholder={tr("Hledat status")}
              aria-label={tr("Hledat ve statusech")}
              className="min-w-0 flex-1 bg-transparent text-[11px] font-semibold text-white/88 outline-none placeholder:font-normal placeholder:text-white/28"
            />
          </label>
        </div>
      </section>

      {tr(error && (
        <div className="mb-4 flex items-center gap-3 rounded-2xl border border-red-300/20 bg-red-300/[0.06] p-3 text-red-200">
          <X className="h-4 w-4 shrink-0" />
          <p className="text-xs font-medium">{tr(error)}</p>
          <button type="button" onClick={() => setError(null)} className="ml-auto text-red-200/60 hover:text-red-100">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}

      {tr(loading ? (
        <section className="flex min-h-[320px] flex-col items-center justify-center gap-3 rounded-xl border border-white/[0.06] bg-white/[0.025]">
          <Loader2 className="h-7 w-7 animate-spin text-cyan-300/70" />
          <p className="text-xs text-white/35">{tr("Načítám workflow statusy…")}</p>
        </section>
      ) : filteredStatuses.length === 0 ? (
        <section className="flex min-h-[320px] flex-col items-center justify-center rounded-xl border border-white/[0.06] bg-white/[0.025] px-6 text-center">
          <Activity className="mb-3 h-9 w-9 text-white/16" />
          <p className="text-sm font-semibold text-white/45">
            {tr(statuses.length === 0 ? 'Zatím nejsou dostupné žádné workflow statusy' : 'Filtru neodpovídá žádný status')}
          </p>
          <p className="mt-1 text-xs text-white/25">{tr("Upravte filtr nebo hledaný výraz.")}</p>
        </section>
      ) : (
        <section className={`grid gap-2.5 ${statusView === 'cards' ? 'xl:grid-cols-2' : ''}`}>
          {tr(filteredStatuses.map(status => (
            <StatusCard
              key={status.id}
              status={status}
              saving={saving}
              compact={statusView === 'list'}
              onEdit={() => handleEdit(status)}
              onToggleActive={() => void handleToggleActive(status)}
              onToggleStatistics={() => void handleToggleStatistics(status)}
            />
          )))}
        </section>
      ))}

      <RadixDialog.Root open={!!editingData} onOpenChange={open => { if (!open) handleCancel(); }}>
        <RadixDialog.Portal>
          <RadixDialog.Overlay className="app-dialog-backdrop fixed inset-0 z-[200]" />
          <RadixDialog.Content
            className="app-dialog-surface fixed left-1/2 top-1/2 z-[201] max-h-[92dvh] w-[calc(100vw-1.5rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[26px] p-4 font-sans outline-none sm:p-6"
          >
            {tr(editingData && (
              <>
                <div className="mb-5 flex items-start justify-between gap-4 border-b border-white/[0.07] pb-4">
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
                      style={{
                        color: editingData.accent_color,
                        background: `${editingData.accent_color}14`,
                        border: `1px solid ${editingData.accent_color}25`,
                      }}
                    >
                      <Edit3 className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[9px] font-bold uppercase tracking-[0.22em]" style={{ color: editingData.accent_color }}>
                        {tr(editingStatus?.is_special ? 'Speciální status' : 'Workflow status')}
                      </p>
                      <RadixDialog.Title className="mt-1 truncate text-lg font-bold text-white">
                        {tr(editingData.name)}
                      </RadixDialog.Title>
                      <RadixDialog.Description className="sr-only">
                        {tr("Upravit název, barvu, dobu trvání a nastavení statusu.")}</RadixDialog.Description>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleCancel}
                    aria-label={tr("Zavřít")}
                    className="app-dialog-close flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className="text-[9px] font-bold uppercase tracking-[0.16em] text-white/38">{tr("Název")}</span>
                    <input
                      type="text"
                      value={editingData.name}
                      onChange={event => setEditingData({ ...editingData, name: event.target.value })}
                      className={`${fieldClass} mt-1.5`}
                    />
                  </label>

                  <label className="block">
                    <span className="text-[9px] font-bold uppercase tracking-[0.16em] text-white/38">{tr("Barva")}</span>
                    <div className="mt-1.5 flex gap-2">
                      <input
                        type="color"
                        value={editingData.accent_color}
                        onChange={event => setEditingData({ ...editingData, accent_color: event.target.value })}
                        aria-label={tr("Barva statusu")}
                        className="h-11 w-12 shrink-0 cursor-pointer rounded-xl border border-white/[0.09] bg-white/[0.025] p-1"
                      />
                      <input
                        type="text"
                        value={editingData.accent_color}
                        onChange={event => setEditingData({ ...editingData, accent_color: event.target.value })}
                        className={`${fieldClass} font-mono`}
                      />
                    </div>
                  </label>
                </div>

                {tr(!editingStatus?.is_special && (
                  <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="block">
                      <span className="text-[9px] font-bold uppercase tracking-[0.16em] text-white/38">{tr("Výchozí trvání (min)")}</span>
                      <input
                        type="number"
                        min="0"
                        value={editingData.default_duration_minutes}
                        onChange={event => setEditingData({
                          ...editingData,
                          default_duration_minutes: parseInt(event.target.value, 10) || 0,
                        })}
                        className={`${fieldClass} mt-1.5`}
                      />
                    </label>
                    <label className="block">
                      <span className="text-[9px] font-bold uppercase tracking-[0.16em] text-white/38">{tr("Popis")}</span>
                      <input
                        type="text"
                        value={editingData.description}
                        onChange={event => setEditingData({ ...editingData, description: event.target.value })}
                        placeholder={tr("Volitelný popis…")}
                        className={`${fieldClass} mt-1.5`}
                      />
                    </label>
                  </div>
                ))}

                <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setEditingData({ ...editingData, is_active: !editingData.is_active })}
                    className="flex items-center justify-between rounded-2xl border border-white/[0.08] bg-white/[0.025] px-3.5 py-3 text-left"
                  >
                    <span>
                      <span className="block text-xs font-semibold text-white/72">{tr("Aktivní status")}</span>
                      <span className="mt-0.5 block text-[9px] text-white/30">{tr("Dostupný v operačním workflow")}</span>
                    </span>
                    {tr(editingData.is_active
                      ? <ToggleRight className="h-5 w-5 text-emerald-300" />
                      : <ToggleLeft className="h-5 w-5 text-white/28" />)}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingData({
                      ...editingData,
                      include_in_statistics: !editingData.include_in_statistics,
                    })}
                    className="flex items-center justify-between rounded-2xl border border-white/[0.08] bg-white/[0.025] px-3.5 py-3 text-left"
                  >
                    <span>
                      <span className="block text-xs font-semibold text-white/72">{tr("Započítat do statistik")}</span>
                      <span className="mt-0.5 block text-[9px] text-white/30">{tr("Zahrnout do analytických přehledů")}</span>
                    </span>
                    {tr(editingData.include_in_statistics
                      ? <CheckCircle2 className="h-5 w-5 text-amber-300" />
                      : <BarChart3 className="h-5 w-5 text-white/28" />)}
                  </button>
                </div>

                <div className="mt-5 flex gap-2 border-t border-white/[0.07] pt-4">
                  <button
                    type="button"
                    onClick={handleSave}
                    disabled={saving || !editingData.name.trim()}
                    className="app-dialog-primary flex h-11 flex-1 items-center justify-center gap-2 rounded-xl px-4 text-xs font-bold transition-colors disabled:cursor-not-allowed"
                  >
                    {tr(saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />)}
                    {tr("Uložit status")}</button>
                  <button
                    type="button"
                    onClick={handleCancel}
                    className="flex h-11 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.025] px-4 text-xs font-semibold text-white/50"
                  >
                    {tr("Zrušit")}</button>
                </div>
              </>
            ))}
          </RadixDialog.Content>
        </RadixDialog.Portal>
      </RadixDialog.Root>
    </div>
  );
};

export default StatusesManager;
