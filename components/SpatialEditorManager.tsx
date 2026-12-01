'use client';
// i18n-presentation-enabled
import { tr } from '../lib/i18n/translate';
import { getAppLocale, getAppLanguage } from '../lib/i18n/language';
import { useAppLanguage } from '../contexts/LanguageContext';


import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Cuboid,
  FilePlus2,
  RefreshCw,
  Save,
  Trash2,
  WandSparkles,
} from 'lucide-react';
import type { OperatingRoom } from '../types';
import ModulePageHeading from './ModulePageHeading';
import { useHospital } from '../contexts/HospitalContext';
import { useSpatialProject } from '../hooks/useSpatialProject';
import { useConfirm } from './ui/ConfirmDialog';
import { toast } from './ui/toast';
import {
  autoLinkSpatialRooms,
  createDefaultSpatialProject,
  type BuildingProject,
} from '../lib/spatial-project';
import {
  mountEditor,
  type EditorHandle,
} from '../vendor/orms-spatial-editor/src/editor.js';
import './spatial/spatial-editor-theme.css';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { SettingsBar, SettingsShell } from './settings/desktop/SettingsShell';
import desktopControls from './alerts/alerts-dashboard.module.css';
import desktopStyles from './settings/desktop/settings-desktop.module.css';

function EditorCanvas({
  initialProject,
  externalRooms,
  onChange,
  onHandle,
}: {
  initialProject: BuildingProject;
  externalRooms: Array<{ id: string; name: string }>;
  onChange: (project: BuildingProject) => void;
  onHandle: (handle: EditorHandle | null) => void;
}) {
  useAppLanguage();
  const rootRef = useRef<HTMLDivElement>(null);
  const initialRef = useRef(initialProject);
  const onChangeRef = useRef(onChange);
  const onHandleRef = useRef(onHandle);
  onChangeRef.current = onChange;
  onHandleRef.current = onHandle;

  useEffect(() => {
    if (!rootRef.current) return;
    const handle = mountEditor(rootRef.current, {
      project: initialRef.current,
      externalRooms,
      storageKey: null,
      onChange: (project) => onChangeRef.current(project),
    });
    onHandleRef.current(handle);
    return () => {
      onHandleRef.current(null);
      handle.dispose();
    };
  }, []);

  return <div ref={rootRef} className="spatial-editor-host h-full w-full" />;
}

export default function SpatialEditorManager({ rooms }: { rooms: OperatingRoom[] }) {
  useAppLanguage();
  const { activeHospitalId, activeHospital } = useHospital();
  const { project, storedProject, revision, updatedAt, isLoading, error, save, remove, reload } = useSpatialProject(rooms);
  const confirm = useConfirm();
  const [draft, setDraft] = useState<BuildingProject | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const editorRef = useRef<EditorHandle | null>(null);
  const isMobileViewport = useMediaQuery('(max-width: 767px)');
  const externalRooms = useMemo(() => rooms.map(({ id, name }) => ({ id, name })), [rooms, getAppLanguage()]);
  const externalRoomsKey = JSON.stringify(externalRooms);
  const editorKey = `${activeHospitalId || 'none'}:${revision}:${project.id}:${externalRoomsKey}`;

  useEffect(() => {
    setDraft(project);
    setDirty(false);
    setMessage(null);
  }, [activeHospitalId, project, revision]);

  const current = draft ?? project;
  const hasProject = Boolean(storedProject) || dirty;

  const replaceProject = (next: BuildingProject, notice: string) => {
    setDraft(next);
    setDirty(true);
    setMessage(notice);
    editorRef.current?.setProject(next);
  };

  const handleSave = async () => {
    if (!draft || saving) return;
    setSaving(true);
    setMessage(null);
    try {
      await save(draft, revision);
      setDirty(false);
      setMessage('Dispozice byla bezpečně uložena do databáze.');
    } catch (saveError) {
      setMessage(saveError instanceof Error ? saveError.message : 'Dispozici se nepodařilo uložit.');
    } finally {
      setSaving(false);
    }
  };

  const handleAutoLink = () => replaceProject(
    autoLinkSpatialRooms(current, rooms),
    'Vazby byly doplněny. Zkontrolujte je a dispozici uložte.',
  );

  const handleReset = () => replaceProject(
    createDefaultSpatialProject(rooms, activeHospitalId, activeHospital?.hospital_name),
    'Byla připravena nová výchozí dispozice. Změna zatím není uložená.',
  );

  const handleReload = async () => {
    await reload();
    setDirty(false);
    setMessage('Načtena poslední uložená verze.');
  };

  const handleDelete = async () => {
    if (saving || deleting || !hasProject) return;
    const accepted = await confirm(tr({
      title: 'Odstranit operační blok?',
      description: 'Odstraní se celá 3D dispozice včetně pater, místností, stěn a vybavení. Provozní data sálů ani výkony se nezmění.',
      confirmLabel: 'Odstranit blok',
      cancelLabel: 'Ponechat',
      danger: true,
    }));
    if (!accepted) return;

    setDeleting(true);
    setMessage(null);
    try {
      if (storedProject) await remove(revision);
      setDraft(project);
      setDirty(false);
      setMessage('Operační blok byl odstraněn. Provozní data sálů zůstala zachována.');
      toast.success(tr('Operační blok byl odstraněn'));
    } catch (deleteError) {
      const failure = deleteError instanceof Error ? deleteError.message : 'Operační blok se nepodařilo odstranit.';
      setMessage(failure);
      toast.error(tr(failure));
    } finally {
      setDeleting(false);
    }
  };

  const editorFrame = (
      <section className="spatial-editor-frame" aria-label={tr("Prostorový editor")} aria-busy={isLoading}>
        {tr(isLoading ? (
          <div className="spatial-editor-loading"><RefreshCw className="animate-spin" aria-hidden="true" /><span>{tr("Načítám prostorový editor…")}</span></div>
        ) : hasProject ? (
          <EditorCanvas
            key={editorKey}
            initialProject={current}
            externalRooms={externalRooms}
            onChange={(next) => {
              setDraft(next);
              setDirty(true);
              setMessage(null);
            }}
            onHandle={(handle) => { editorRef.current = handle; }}
          />
        ) : (
          <div className="spatial-editor-empty-state">
            <span><Cuboid /></span>
            <h2>{tr("Operační blok není vytvořen")}</h2>
            <p>{tr("Založte novou 3D dispozici. Sály se připraví z aktuálního zařízení a následně je můžete prostorově upravit.")}</p>
            <button type="button" onClick={handleReset}>
              <FilePlus2 />
              {tr("Vytvořit operační blok")}</button>
          </div>
        ))}
      </section>
  );

  /* Na počítači hlavička a lišta ve vzhledu Statistik; editor zůstává stejný. */
  if (!isMobileViewport) {
    const busy = isLoading || saving || deleting;
    return (
      <SettingsShell kicker="SPATIAL CONTROL" icon={Cuboid} title="3D" mutedTitle="DISPOZICE" label="3D dispozice" sections={[]} section="" onSection={() => undefined}>
        <SettingsBar crumb="3D dispozice" title="Editor dispozice"
          filters={<p className={desktopStyles.spatialStatus} data-state={error ? 'error' : dirty ? 'dirty' : 'saved'} role="status" aria-live="polite">{tr(isLoading ? 'Načítám uloženou dispozici…' : message || error?.message || (dirty ? 'Dispozice obsahuje neuložené změny.' : hasProject ? 'Dispozice je uložena.' : 'Operační blok není vytvořen.'))}</p>}
          actions={<>
            <button type="button" className={desktopControls.secondary} onClick={handleAutoLink} disabled={!hasProject || rooms.length === 0 || busy}><WandSparkles size={15} aria-hidden="true" />{tr('Doplnit vazby')}</button>
            <button type="button" className={desktopControls.secondary} onClick={handleReset} disabled={busy}><FilePlus2 size={15} aria-hidden="true" />{tr('Nová dispozice')}</button>
            <button type="button" className={desktopControls.secondary} onClick={handleReload} disabled={busy}><RefreshCw size={15} className={isLoading ? 'animate-spin' : undefined} aria-hidden="true" />{tr('Načíst uloženou')}</button>
            <button type="button" className={[desktopControls.secondary, desktopStyles.danger].join(' ')} onClick={handleDelete} disabled={!hasProject || busy}>{deleting ? <RefreshCw size={15} className="animate-spin" aria-hidden="true" /> : <Trash2 size={15} aria-hidden="true" />}{tr(deleting ? 'Odstraňuji…' : 'Odstranit blok')}</button>
            <button type="button" className={desktopControls.primary} onClick={handleSave} disabled={!dirty || saving || deleting || isLoading}
              title={tr(hasProject && updatedAt && !dirty ? `Uloženo ${new Date(updatedAt).toLocaleString(getAppLocale())}` : 'Uložit dispozici')}>
              {saving ? <RefreshCw size={15} className="animate-spin" aria-hidden="true" /> : dirty || !hasProject ? <Save size={15} aria-hidden="true" /> : <Check size={15} aria-hidden="true" />}{tr(saving ? 'Ukládám…' : dirty || !hasProject ? 'Uložit' : 'Uloženo')}
            </button>
          </>} />
        <div className={['spatial-settings-module', desktopStyles.spatialFrame].join(' ')}>{editorFrame}</div>
      </SettingsShell>
    );
  }

  return (
    <div className="spatial-settings-module min-h-full w-full pb-8 font-sans">
      <header className="mb-7">
        <ModulePageHeading
          icon={Cuboid}
          kicker={tr("SPATIAL CONTROL")}
          title={tr("3D")}
          mutedTitle={tr("DISPOZICE")}
        />
      </header>

      <section className="spatial-editor-commandbar" aria-label={tr("Ovládání 3D dispozice")}>
        <div className="spatial-editor-commandbar-copy">
          <h2>{tr("Editor dispozice")}</h2>
          <p className="spatial-editor-status" data-state={error ? 'error' : dirty ? 'dirty' : 'saved'} role="status" aria-live="polite">
            {tr(isLoading ? 'Načítám uloženou dispozici…' : message || error?.message || (dirty ? 'Dispozice obsahuje neuložené změny.' : hasProject ? 'Dispozice je uložena.' : 'Operační blok není vytvořen.'))}
          </p>
        </div>
        <div className="spatial-editor-icon-bar" role="group" aria-label={tr("Akce 3D dispozice")}>
          <button type="button" onClick={handleAutoLink} disabled={!hasProject || rooms.length === 0 || isLoading || saving || deleting} className="spatial-editor-icon-action" aria-label={tr("Doplnit vazby")} title={tr("Doplnit vazby")}>
            <WandSparkles />
            <span>{tr("Doplnit vazby")}</span>
          </button>
          <button type="button" onClick={handleReset} disabled={isLoading || saving || deleting} className="spatial-editor-icon-action" aria-label={tr("Nová dispozice")} title={tr("Nová dispozice")}>
            <FilePlus2 />
            <span>{tr("Nová dispozice")}</span>
          </button>
          <button
            type="button"
            onClick={handleDelete}
            disabled={!hasProject || isLoading || saving || deleting}
            className="spatial-editor-icon-action is-danger"
            aria-label={tr(deleting ? 'Odstraňuji operační blok' : 'Odstranit operační blok')}
            title={tr("Odstranit operační blok")}
          >
            {tr(deleting ? <RefreshCw className="animate-spin" /> : <Trash2 />)}
            <span>{tr(deleting ? 'Odstraňuji…' : 'Odstranit blok')}</span>
          </button>
          <button type="button" onClick={handleReload} disabled={isLoading || saving || deleting} className="spatial-editor-icon-action" aria-label={tr("Načíst uloženou dispozici")} title={tr("Načíst uloženou dispozici")}>
            <RefreshCw className={isLoading ? 'animate-spin' : ''} />
            <span>{tr("Načíst uloženou")}</span>
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={!dirty || saving || deleting || isLoading}
            className={`spatial-editor-icon-action ${dirty ? 'is-active' : hasProject ? 'is-saved' : ''}`}
            aria-label={tr(saving ? 'Ukládám dispozici' : dirty ? 'Uložit dispozici' : hasProject ? 'Dispozice je uložena' : 'Operační blok není vytvořen')}
            title={tr(saving ? 'Ukládám dispozici' : dirty ? 'Uložit dispozici' : hasProject && updatedAt ? `Uloženo ${new Date(updatedAt).toLocaleString(getAppLocale())}` : hasProject ? 'Dispozice je uložena' : 'Operační blok není vytvořen')}
          >
            {tr(saving ? <RefreshCw className="animate-spin" /> : dirty || !hasProject ? <Save /> : <Check />)}
            <span>{tr(saving ? 'Ukládám…' : dirty || !hasProject ? 'Uložit' : 'Uloženo')}</span>
          </button>
        </div>
      </section>

      {editorFrame}
    </div>
  );
}
