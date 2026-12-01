'use client';
import { weekdayLabel } from '../lib/i18n/language';
// i18n-presentation-enabled
import { t, tr } from '../lib/i18n/translate';
import { getAppLocale, getAppLanguage } from '../lib/i18n/language';
import { useAppLanguage } from '../contexts/LanguageContext';


import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  CalendarDays,
  CalendarRange,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Flag,
  LockKeyhole,
  Layers3,
  Loader2,
  Plus,
  Palette,
  Printer,
  RefreshCw,
  Stethoscope,
  Wrench,
  X,
} from 'lucide-react';
import type { OperatingRoom } from '../types';
import type { DraftScheduleAssignment } from '../lib/operativity-planning';
import { useHospital } from '../contexts/HospitalContext';
import { useHospitalRealtime } from '../contexts/RealtimeContext';
import ModulePageHeading from './ModulePageHeading';
import LiveClock from './LiveClock';
import { AstraToneSwitch, useAstraTone } from './statistics/AstraAppearance';
import { OverviewMeasures, OverviewMeter } from './statistics/OverviewDayMetrics';
import controls from './alerts/alerts-dashboard.module.css';
import settingsStyles from './settings/desktop/settings-desktop.module.css';
import overviewStyles from './statistics/overview-calendar.module.css';
import './statistics/statistics-toolbar.css';
import './statistics/statistics-astra.css';
import './statistics/statistics-astra-dark.css';
import './statistics/statistics-glass.css';
import './planning/room-schedule-astra.css';
import {
  ROOM_SCHEDULE_SYSTEM_OPTIONS,
  roomSpecialtyColor,
  type RoomScheduleAllocationKind,
  type RoomScheduleDayPart,
} from '../lib/room-specialty';
import { getCzechPublicHoliday } from '../lib/czech-public-holidays';
import { loadOperativityPlanningYear } from '../lib/operativity-planning-client';
import { openOperativityPrintWindow, printOperativityDocumentInFrame } from '../lib/operativity-print';
import {
  buildRoomSchedulePrintHtml,
  ROOM_SCHEDULE_PRINT_SYSTEM_CODES,
  type RoomSchedulePrintScope,
  type RoomSchedulePrintSlot,
} from '../lib/room-schedule-print';

type ViewMode = 'week' | 'month' | 'year';
type RepeatMode = 'single' | 'month' | 'year';

interface Department {
  id: string;
  name: string;
  short_code: string;
  description: string | null;
  accent_color: string | null;
  is_active: boolean;
  sort_order: number;
}

interface Allocation {
  id: string;
  operating_room_id: string;
  department_id: string | null;
  allocation_date: string;
  day_part: RoomScheduleDayPart;
  allocation_kind: RoomScheduleAllocationKind;
  updated_at: string;
}

interface SelectedCell {
  roomId: string;
  date: string;
  dayPart: RoomScheduleDayPart;
  fromDraft?: boolean;
}

interface SchedulePaintDrag {
  source: Allocation;
  sourceDate: string;
  sourceParts: RoomScheduleDayPart[];
  targets: SelectedCell[];
  previous: Allocation[];
}

const WEEKDAYS = ['PO', 'ÚT', 'ST', 'ČT', 'PÁ', 'SO', 'NE'];
const DATE_FORMATTER = new Intl.DateTimeFormat(getAppLocale(), { day: 'numeric', month: 'long', year: 'numeric' });
const MONTH_FORMATTER = new Intl.DateTimeFormat(getAppLocale(), { month: 'long', year: 'numeric' });
const MONTH_NAME_FORMATTER = new Intl.DateTimeFormat(getAppLocale(), { month: 'long' });

function localDate(year: number, month: number, day: number) {
  return new Date(year, month, day, 12, 0, 0, 0);
}

function dateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function addDays(date: Date, amount: number) {
  const next = new Date(date);
  next.setDate(next.getDate() + amount);
  return next;
}

function startOfWeek(date: Date) {
  const day = date.getDay();
  return addDays(date, day === 0 ? -6 : 1 - day);
}

function daysInMonth(year: number, month: number) {
  return new Date(year, month + 1, 0).getDate();
}

function mondayOffset(year: number, month: number) {
  const day = localDate(year, month, 1).getDay();
  return day === 0 ? 6 : day - 1;
}

function brightenSpecialtyColor(color: string, amount = 0.18) {
  const match = /^#([0-9a-f]{6})$/i.exec(color);
  if (!match) return color;
  const value = Number.parseInt(match[1], 16);
  const channel = (shift: number) => Math.round(((value >> shift) & 255) + (255 - ((value >> shift) & 255)) * amount);
  return `#${[channel(16), channel(8), channel(0)].map(item => item.toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}

/** Barva písma na bloku oboru: černá na světlé barvě, bílá na tmavé (relativní jas WCAG). */
function slotInk(color: string) {
  const hex = /^#([0-9a-f]{6})/i.exec(color)?.[1];
  if (!hex) return '#0f2233';
  const channel = (index: number) => {
    const value = parseInt(hex.slice(index, index + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
  return luminance > 0.179 ? '#0f2233' : '#ffffff';
}

function repeatedDateKeys(startKey: string, repeat: RepeatMode) {
  const [year, month, day] = startKey.split('-').map(Number);
  const start = localDate(year, month - 1, day);
  if (repeat === 'single') return [startKey];
  const end = repeat === 'month'
    ? localDate(year, month, 0)
    : localDate(year, 11, 31);
  const keys: string[] = [];
  for (let cursor = start; cursor <= end && keys.length < 54; cursor = addDays(cursor, 7)) {
    keys.push(dateKey(cursor));
  }
  return keys;
}

const RoomSpecialtyScheduleManager: React.FC<{ rooms: OperatingRoom[]; onBackToDraft?: () => void; draftAssignment?: DraftScheduleAssignment }> = ({ rooms, onBackToDraft, draftAssignment }) => {
  useAppLanguage();
  const { activeHospitalId, activeHospital } = useHospital();
  const [view, setView] = useState<ViewMode>('week');
  const { tone, switchTone } = useAstraTone();
  const [anchorDate, setAnchorDate] = useState(() => draftAssignment ? new Date(`${draftAssignment.date}T12:00:00`) : new Date());
  const [selectedRoomId, setSelectedRoomId] = useState(draftAssignment?.roomId || rooms[0]?.id || '');
  const [departments, setDepartments] = useState<Department[]>([]);
  const [allocations, setAllocations] = useState<Allocation[]>([]);
  const [selectedCell, setSelectedCell] = useState<SelectedCell | null>(null);
  const [selectedDepartmentId, setSelectedDepartmentId] = useState<string | null>(null);
  const [selectedAllocationKind, setSelectedAllocationKind] = useState<RoomScheduleAllocationKind>('SPECIALTY');
  const [selectedDayParts, setSelectedDayParts] = useState<RoomScheduleDayPart[]>(['AM', 'PM']);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('single');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [migrationRequired, setMigrationRequired] = useState(false);
  const [showLegend, setShowLegend] = useState(false);
  const [paintPreview, setPaintPreview] = useState<Map<string, Allocation>>(() => new Map());
  const [printOpen, setPrintOpen] = useState(false);
  const [printView, setPrintView] = useState<ViewMode>('week');
  const [printScope, setPrintScope] = useState<RoomSchedulePrintScope>('all');
  const [printRoomId, setPrintRoomId] = useState('');
  const [loadedYear, setLoadedYear] = useState<number | null>(null);
  const [draftOpened, setDraftOpened] = useState(false);
  const paintDragRef = useRef<SchedulePaintDrag | null>(null);
  const loadControllerRef = useRef<AbortController | null>(null);

  const year = anchorDate.getFullYear();
  const selectedRoom = rooms.find(room => room.id === selectedRoomId) || rooms[0] || null;

  useEffect(() => {
    if (!selectedRoomId && rooms[0]) setSelectedRoomId(rooms[0].id);
    if (selectedRoomId && !rooms.some(room => room.id === selectedRoomId)) {
      setSelectedRoomId(rooms[0]?.id || '');
    }
  }, [rooms, selectedRoomId]);

  const loadYear = useCallback(async () => {
    // Novější načtení (jiný rok, obnovení po uložení) ruší starší, aby jeho
    // pozdní stránky nepřepsaly aktuální rozpis na obrazovce ani v tisku.
    loadControllerRef.current?.abort();
    if (!activeHospitalId) return;
    const controller = new AbortController();
    loadControllerRef.current = controller;
    setLoading(true);
    setError(null);
    try {
      // Rok mívá víc než 1000 půldenních bloků a server je vrací po stránkách.
      // Načítají se všechny, jinak by obrazovka i tisk ukázaly pozdější dny jako volné.
      const payload = await loadOperativityPlanningYear(year, controller.signal);
      if (controller.signal.aborted) return;
      setMigrationRequired(false);
      setDepartments(payload.departments as Department[]);
      setAllocations(payload.allocations as Allocation[]);
      setLoadedYear(year);
    } catch (loadError) {
      if (controller.signal.aborted) return;
      // Bez úspěšně načteného roku se netiskne: starší data by vypadala jako aktuální.
      setLoadedYear(null);
      setMigrationRequired((loadError as { migrationRequired?: boolean } | null)?.migrationRequired === true);
      setError(loadError instanceof Error ? loadError.message : 'Rozpis se nepodařilo načíst.');
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [activeHospitalId, year]);

  useEffect(() => {
    void loadYear();
    return () => loadControllerRef.current?.abort();
  }, [loadYear]);

  useEffect(() => {
    if (!selectedCell) return;
    const previousOverflow = document.body.style.overflow;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) setSelectedCell(null);
    };
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [saving, selectedCell]);

  useEffect(() => {
    if (!printOpen) return;
    const previousOverflow = document.body.style.overflow;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPrintOpen(false);
    };
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [printOpen]);

  useEffect(() => {
    const refresh = () => { void loadYear(); };
    window.addEventListener('operatingSpecialtiesChanged', refresh);
    return () => window.removeEventListener('operatingSpecialtiesChanged', refresh);
  }, [loadYear]);

  useHospitalRealtime('departments', () => {
    void loadYear();
  }, () => { void loadYear(); });

  const departmentMap = useMemo(() => new Map(departments.map((department, index) => [
    department.id,
    { ...department, color: brightenSpecialtyColor(department.accent_color || roomSpecialtyColor(index)) },
  ])), [departments, getAppLanguage()]);
  const activeDepartments = useMemo(() => departments.filter(department => department.is_active), [departments, getAppLanguage()]);

  const allocationMap = useMemo(() => new Map(
    allocations.map(allocation => [`${allocation.operating_room_id}|${allocation.allocation_date}|${allocation.day_part}`, allocation]),
  ), [allocations, getAppLanguage()]);
  useEffect(() => {
    if (!draftAssignment || draftOpened || loading || loadedYear !== year) return;
    const { roomId, date, part, departmentId } = draftAssignment;
    setSelectedCell({ roomId, date, dayPart: part === 'FULL_DAY' ? 'AM' : part, fromDraft: true });
    setSelectedDayParts(part === 'FULL_DAY' ? ['AM', 'PM'] : [part]);
    setSelectedDepartmentId(departmentMap.get(departmentId)?.is_active ? departmentId : null);
    setDraftOpened(true);
  }, [draftAssignment, draftOpened, loading, loadedYear, year, departmentMap]);
  const displayedAllocationMap = useMemo(() => {
    const displayed = new Map(allocationMap);
    paintPreview.forEach((allocation, key) => displayed.set(key, allocation));
    return displayed;
  }, [allocationMap, paintPreview, getAppLanguage()]);

  const beginSchedulePaint = (event: React.PointerEvent<HTMLButtonElement>, roomId: string, date: string, dayPart: RoomScheduleDayPart) => {
    if (event.button !== 2 || saving) return;
    const source = allocationMap.get(`${roomId}|${date}|${dayPart}`);
    if (!source) return;
    event.preventDefault();
    const otherPart: RoomScheduleDayPart = dayPart === 'AM' ? 'PM' : 'AM';
    const paired = allocationMap.get(`${roomId}|${date}|${otherPart}`);
    const sourceParts: RoomScheduleDayPart[] = paired
      && paired.allocation_kind === source.allocation_kind
      && paired.department_id === source.department_id
      ? ['AM', 'PM']
      : [dayPart];
    paintDragRef.current = { source, sourceDate: date, sourceParts, targets: [], previous: allocations };
    setPaintPreview(new Map());
  };

  const extendSchedulePaint = (event: React.PointerEvent<HTMLButtonElement>, roomId: string, targetDate: string) => {
    const drag = paintDragRef.current;
    if (!drag || drag.source.operating_room_id !== roomId || (event.buttons & 2) !== 2) return;
    event.preventDefault();
    const from = new Date(`${drag.sourceDate}T12:00:00`);
    const to = new Date(`${targetDate}T12:00:00`);
    const direction = from <= to ? 1 : -1;
    const targets: SelectedCell[] = [];
    for (let cursor = new Date(from); direction > 0 ? cursor <= to : cursor >= to; cursor = addDays(cursor, direction)) {
      const currentDate = dateKey(cursor);
      if (currentDate === drag.sourceDate) continue;
      drag.sourceParts.forEach(part => targets.push({ roomId, date: currentDate, dayPart: part }));
    }
    drag.targets = targets;
    const preview = new Map<string, Allocation>();
    targets.forEach(target => {
      const key = `${target.roomId}|${target.date}|${target.dayPart}`;
      preview.set(key, {
        ...drag.source,
        id: `paint-${key}`,
        allocation_date: target.date,
        day_part: target.dayPart,
        updated_at: new Date().toISOString(),
      });
    });
    setPaintPreview(preview);
  };

  const finishSchedulePaint = useCallback(async () => {
    const drag = paintDragRef.current;
    paintDragRef.current = null;
    if (!drag || drag.targets.length === 0) {
      setPaintPreview(new Map());
      return;
    }
    const uniqueTargets = Array.from(new Map(drag.targets.map(target => [`${target.roomId}|${target.date}|${target.dayPart}`, target])).values());
    setSaving(true);
    setError(null);
    setAllocations(current => {
      const affected = new Set(uniqueTargets.map(target => `${target.roomId}|${target.date}|${target.dayPart}`));
      const remaining = current.filter(item => !affected.has(`${item.operating_room_id}|${item.allocation_date}|${item.day_part}`));
      const optimistic = uniqueTargets.map(target => ({
        ...drag.source,
        id: `optimistic-paint-${target.roomId}-${target.date}-${target.dayPart}`,
        operating_room_id: target.roomId,
        allocation_date: target.date,
        day_part: target.dayPart,
        updated_at: new Date().toISOString(),
      }));
      return [...remaining, ...optimistic];
    });
    setPaintPreview(new Map());
    try {
      const response = await fetch('/api/room-specialty-allocations', {
        method: 'PATCH',
        credentials: 'include',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          departmentId: drag.source.department_id,
          allocationKind: drag.source.allocation_kind,
          targets: uniqueTargets,
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || 'Rozpis se nepodařilo hromadně uložit.');
      window.dispatchEvent(new CustomEvent('roomSpecialtyScheduleChanged'));
      await loadYear();
    } catch (saveError) {
      setAllocations(drag.previous);
      setError(saveError instanceof Error ? saveError.message : 'Rozpis se nepodařilo hromadně uložit.');
    } finally {
      setSaving(false);
    }
  }, [loadYear]);

  useEffect(() => {
    const finish = () => { void finishSchedulePaint(); };
    window.addEventListener('pointerup', finish);
    window.addEventListener('blur', finish);
    return () => {
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('blur', finish);
    };
  }, [finishSchedulePaint]);

  const assignedThisYear = allocations.length;
  const uniqueDepartments = new Set(allocations.map(item => item.department_id).filter(Boolean)).size;
  const coverage = rooms.length > 0
    ? Math.min(100, Math.round((allocations.length / (rooms.length * 365 * 2)) * 100))
    : 0;

  const weekStart = startOfWeek(anchorDate);
  const weekDates = Array.from({ length: 7 }, (_, index) => addDays(weekStart, index));
  const monthDays = daysInMonth(year, anchorDate.getMonth());

  const openAssignment = (roomId: string, date: string, dayPart: RoomScheduleDayPart) => {
    const current = allocationMap.get(`${roomId}|${date}|${dayPart}`);
    setSelectedCell({ roomId, date, dayPart });
    setSelectedDepartmentId(current?.department_id || null);
    setSelectedAllocationKind(current?.allocation_kind || 'SPECIALTY');
    setSelectedDayParts(['AM', 'PM']);
    setRepeatMode('single');
  };

  const saveAssignment = async (allocationKind: RoomScheduleAllocationKind | null, departmentId: string | null = null) => {
    if (!selectedCell || saving) return;
    setSaving(true);
    setError(null);
    const affectedDates = repeatedDateKeys(selectedCell.date, repeatMode);
    const affectedParts = selectedDayParts.length > 0 ? selectedDayParts : [selectedCell.dayPart];
    const previous = allocations;
    setAllocations(current => {
      const affected = new Set(affectedDates.flatMap(date => affectedParts.map(part => `${selectedCell.roomId}|${date}|${part}`)));
      const remaining = current.filter(item => !affected.has(`${item.operating_room_id}|${item.allocation_date}|${item.day_part}`));
      if (!allocationKind) return remaining;
      const optimistic = affectedDates.flatMap(date => affectedParts.map(dayPart => ({
        id: `optimistic-${selectedCell.roomId}-${date}-${dayPart}`,
        operating_room_id: selectedCell.roomId,
        department_id: allocationKind === 'SPECIALTY' ? departmentId : null,
        allocation_date: date,
        day_part: dayPart,
        allocation_kind: allocationKind,
        updated_at: new Date().toISOString(),
      })));
      return [...remaining, ...optimistic];
    });
    try {
      const response = await fetch('/api/room-specialty-allocations', {
        method: 'PUT',
        credentials: 'include',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          roomId: selectedCell.roomId,
          departmentId,
          allocationKind,
          clear: allocationKind === null,
          date: selectedCell.date,
          dayParts: affectedParts,
          repeat: repeatMode,
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || 'Rozpis se nepodařilo uložit.');
      setSelectedCell(null);
      window.dispatchEvent(new CustomEvent('roomSpecialtyScheduleChanged'));
      await loadYear();
    } catch (saveError) {
      setAllocations(previous);
      setError(saveError instanceof Error ? saveError.message : 'Rozpis se nepodařilo uložit.');
    } finally {
      setSaving(false);
    }
  };

  const movePeriod = (direction: -1 | 1) => {
    setAnchorDate(current => {
      if (view === 'week') return addDays(current, direction * 7);
      if (view === 'month') return localDate(current.getFullYear(), current.getMonth() + direction, 1);
      return localDate(current.getFullYear() + direction, current.getMonth(), 1);
    });
  };

  const periodTitle = view === 'week'
    ? `${DATE_FORMATTER.format(weekDates[0])} – ${DATE_FORMATTER.format(weekDates[6])}`
    : view === 'month'
      ? MONTH_FORMATTER.format(anchorDate)
      : String(year);

  // Tiskne se jen úspěšně načtený rok; aktivní obory nejsou podmínkou, uložená
  // přiřazení i provozní stavy (uzavřeno, servis) se tisknou i bez nich.
  const canPrint = !loading && !saving && loadedYear === year && rooms.length > 0;
  const printPeriods: Array<{ mode: ViewMode; title: string; label: string }> = [
    { mode: 'week', title: 'Týden', label: `${weekDates[0].getDate()}. ${weekDates[0].getMonth() + 1}. – ${weekDates[6].getDate()}. ${weekDates[6].getMonth() + 1}. ${weekDates[6].getFullYear()}` },
    { mode: 'month', title: 'Měsíc', label: MONTH_FORMATTER.format(anchorDate) },
    { mode: 'year', title: 'Rok', label: String(year) },
  ];
  const printDescription = printView === 'week'
    ? 'Tabulka sálů a dnů v týdnu. U každého dopoledního a odpoledního bloku je kód i název oboru.'
    : printView === 'month'
      ? printScope === 'all'
        ? 'Přehled všech sálů na jedné stránce: řádky jsou sály, sloupce dny měsíce.'
        : 'Kalendář měsíce pro vybraný sál s kódem a názvem oboru u každého bloku.'
      : printScope === 'all'
        ? 'Roční přehled po sálech, každý sál na samostatné stránce: řádky jsou měsíce, sloupce dny.'
        : 'Roční přehled vybraného sálu na jedné stránce: řádky jsou měsíce, sloupce dny.';

  const openPrintDialog = () => {
    setPrintView(view);
    setPrintScope(view === 'week' ? 'all' : 'selected');
    setPrintRoomId(selectedRoom?.id || rooms[0]?.id || '');
    setPrintOpen(true);
  };

  /** Tiskne uložený stav rozpisu, ne náhled rozpracovaného tažení. */
  const printSlot = (roomId: string, date: string, part: RoomScheduleDayPart): RoomSchedulePrintSlot | null => {
    const allocation = allocationMap.get(`${roomId}|${date}|${part}`);
    if (!allocation) return null;
    if (allocation.allocation_kind === 'CLOSED' || allocation.allocation_kind === 'SERVICE') {
      const option = ROOM_SCHEDULE_SYSTEM_OPTIONS[allocation.allocation_kind];
      return { code: ROOM_SCHEDULE_PRINT_SYSTEM_CODES[allocation.allocation_kind], name: option.name, color: option.color };
    }
    const department = allocation.department_id ? departmentMap.get(allocation.department_id) : null;
    return department
      ? { code: department.short_code || department.name, name: department.name, color: department.color }
      : { code: '?', name: 'Obor není v seznamu oborů', color: '#94A3B8' };
  };

  const printSchedule = () => {
    let html: string;
    try {
      html = buildRoomSchedulePrintHtml({
        hospitalName: activeHospital?.hospital_name || activeHospital?.hospital_short_name || 'Zdravotnické zařízení',
        view: printView,
        scope: printScope,
        anchor: anchorDate,
        loadedYear: year,
        rooms: rooms.map(room => ({ id: room.id, name: room.name, department: room.department })),
        selectedRoomId: printRoomId,
        slot: printSlot,
        generatedAt: new Date(),
      });
    } catch (printError) {
      setError(printError instanceof Error ? printError.message : 'Tiskový přehled se nepodařilo připravit.');
      setPrintOpen(false);
      return;
    }
    let opened = false;
    try { opened = openOperativityPrintWindow(html); } catch { opened = false; }
    if (!opened) {
      // Zablokované okno: stejný dokument se vytiskne přímo z této stránky.
      try { printOperativityDocumentInFrame(html); } catch {
        setError('Tisk se nepodařilo spustit. Povolte pro aplikaci otevírání oken a zkuste to znovu.');
      }
    }
    setPrintOpen(false);
  };

  const renderAllocation = (roomId: string, date: string, dayPart: RoomScheduleDayPart, compact = false) => {
    const allocation = displayedAllocationMap.get(`${roomId}|${date}|${dayPart}`);
    const display = allocation
      ? allocation.allocation_kind === 'SPECIALTY'
        ? allocation.department_id ? departmentMap.get(allocation.department_id) : null
        : ROOM_SCHEDULE_SYSTEM_OPTIONS[allocation.allocation_kind]
      : null;
    if (!display) {
      return (
        <div className="flex h-full min-h-0 items-center justify-center text-[color:var(--stats-muted)] opacity-60">
          <Plus className={compact ? 'h-2.5 w-2.5' : 'h-3.5 w-3.5'} />
        </div>
      );
    }
    const displayCode = 'short_code' in display ? display.short_code : display.name;
    const displayName = 'short_code' in display ? display.name : null;
    return (
      <div className="flex h-full min-w-0 items-center justify-center" title={tr(display.name)}>
        {tr(!compact && (
          <span className="block min-w-0 flex-1 text-center">
            <span className={['block break-words text-[14px] font-black uppercase leading-[1.05] tracking-[0.055em]', tone === 'dark' ? 'drop-shadow-sm' : ''].join(' ')}>
              {tr(displayCode)}
            </span>
            {tr(displayName && (
              <span className="mt-1 block break-words text-[9px] font-semibold leading-[1.15] opacity-90">
                {tr(displayName)}
              </span>
            ))}
          </span>
        ))}
      </div>
    );
  };

  const departmentForSlot = (roomId: string, date: string, dayPart: RoomScheduleDayPart) => {
    const allocation = displayedAllocationMap.get(`${roomId}|${date}|${dayPart}`);
    if (!allocation) return null;
    if (allocation.allocation_kind !== 'SPECIALTY') return ROOM_SCHEDULE_SYSTEM_OPTIONS[allocation.allocation_kind];
    return allocation.department_id ? departmentMap.get(allocation.department_id) : null;
  };

  // Světlý vzhled: plná barva oboru a čitelné písmo podle jasu barvy; tmavý vzhled beze změny.
  const filledSlotStyle = (color: string | undefined, strong = false): React.CSSProperties | undefined => color ? tone === 'light' ? ({
    backgroundColor: color,
    color: slotInk(color),
    boxShadow: 'inset 0 0 0 1px rgba(15,34,51,0.12)',
  }) : ({
    color: '#fff',
    backgroundColor: `${color}${strong ? '82' : '52'}`,
    boxShadow: strong
      ? `inset 0 0 0 1px ${color}E0, inset 0 1px 0 rgba(255,255,255,0.20)`
      : 'inset 0 0 0 1px rgba(255,255,255,0.13), inset 0 1px 0 rgba(255,255,255,0.11)',
  }) : undefined;

  const selectedCellHoliday = selectedCell
    ? getCzechPublicHoliday(new Date(`${selectedCell.date}T12:00:00`))
    : null;
  const selectedDepartment = selectedDepartmentId ? departmentMap.get(selectedDepartmentId) : null;
  const selectedAssignment = selectedAllocationKind === 'SPECIALTY'
    ? selectedDepartment
    : ROOM_SCHEDULE_SYSTEM_OPTIONS[selectedAllocationKind];
  const selectedAssignmentColor = selectedAssignment?.color ?? '#22D3EE';
  const selectedAssignmentCode = selectedAllocationKind === 'SPECIALTY' ? selectedDepartment?.short_code : null;
  const selectedDayLabel = selectedDayParts.length === 2
    ? 'Celý den'
    : selectedDayParts[0] === 'PM' ? 'Odpoledne' : 'Dopoledne';
  const draftConflicts = selectedCell?.fromDraft ? selectedDayParts.flatMap(part => {
    const existing = allocationMap.get(`${selectedCell.roomId}|${selectedCell.date}|${part}`);
    if (!existing || (existing.allocation_kind === selectedAllocationKind && existing.department_id === selectedDepartmentId)) return [];
    const name = existing.allocation_kind === 'SPECIALTY'
      ? departmentMap.get(existing.department_id ?? '')?.name ?? 'Obor není v seznamu oborů'
      : ROOM_SCHEDULE_SYSTEM_OPTIONS[existing.allocation_kind].name;
    return [{ part, name }];
  }) : [];

  return (
    <div className={[controls.host, settingsStyles.shell, 'min-h-full w-full pb-10'].join(' ')}>
    <div className={['statistics-module statistics-desktop w-full', tone === 'dark' ? controls.dark : ''].join(' ')} data-stats-design="astra" data-astra-tone={tone}>
      <header className="statistics-page-header">
        <ModulePageHeading showClock={false} icon={CalendarRange} kicker={tr("OR PLANNING")} title={tr("ROZPIS")} mutedTitle={tr("SÁLŮ")} />
        <div className="astra-header-nav">
          <nav className="stats-section-nav" aria-label={tr("Plánovací období")}>
            <div className="stats-section-tabs" role="tablist" aria-label={tr("Plánovací období")}>
              {(['week', 'month', 'year'] as ViewMode[]).map(mode => {
                const Icon = mode === 'week' ? CalendarDays : mode === 'month' ? CalendarRange : Layers3;
                return <button key={mode} type="button" role="tab" aria-selected={view === mode} tabIndex={view === mode ? 0 : -1} onClick={() => setView(mode)}
                  onKeyDown={event => {
                    const modes: ViewMode[] = ['week', 'month', 'year'];
                    const index = modes.indexOf(mode);
                    const next = event.key === 'ArrowRight' ? modes[(index + 1) % 3] : event.key === 'ArrowLeft' ? modes[(index + 2) % 3] : event.key === 'Home' ? modes[0] : event.key === 'End' ? modes[2] : null;
                    if (!next) return;
                    event.preventDefault();
                    setView(next);
                    event.currentTarget.parentElement?.querySelectorAll('button')[modes.indexOf(next)]?.focus();
                  }}><Icon aria-hidden="true" strokeWidth={1.7} /><span>{tr(mode === 'week' ? 'Týden' : mode === 'month' ? 'Měsíc' : 'Rok')}</span></button>;
              })}
            </div>
          </nav>
          <AstraToneSwitch tone={tone} onSwitch={switchTone} />
        </div>
        <LiveClock />
      </header>

      <div className="statistics-tabs stats-commandbar">
        <div className="stats-commandbar-filters">
          <div className="stats-day-title"><p>{tr("Rozpis sálů")} <span aria-hidden="true">/</span> <b>{tr("Společný rozpis")}</b></p><h2>{tr(periodTitle)}</h2></div>
        </div>
        <div className={[controls.save, 'room-schedule-actions'].join(' ')}>
          <div className="room-schedule-period" role="group" aria-label={tr("Plánovací období")}>
            <button type="button" onClick={() => movePeriod(-1)} aria-label={tr("Předchozí období")}><ChevronLeft className="h-4 w-4" aria-hidden="true" /></button>
            <button type="button" onClick={() => setAnchorDate(new Date())}>{tr("Dnes")}</button>
            <button type="button" onClick={() => movePeriod(1)} aria-label={tr("Následující období")}><ChevronRight className="h-4 w-4" aria-hidden="true" /></button>
          </div>
          {(view === 'month' || view === 'year') && (
            <select value={selectedRoom?.id || ''} onChange={event => setSelectedRoomId(event.target.value)} className="room-schedule-select" aria-label={tr("Vybrat operační sál")}>
              {rooms.map(room => <option key={room.id} value={room.id}>{room.name}</option>)}
            </select>
          )}
          {tr(activeDepartments.length > 0 && (
            <button type="button" onClick={() => setShowLegend(current => !current)} className={controls.secondary} aria-pressed={showLegend}
              aria-label={tr(showLegend ? 'Skrýt legendu operačních oborů' : 'Zobrazit legendu operačních oborů')} aria-expanded={showLegend} aria-controls="room-specialty-legend" title={tr("Legenda oborů")}>
              <Palette className="h-4 w-4" aria-hidden="true" />{tr("Legenda")}</button>
          ))}
          <button type="button" onClick={() => void loadYear()} disabled={loading} className={controls.secondary} aria-label={tr("Obnovit rozpis")} title={tr("Obnovit rozpis")}>
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" /></button>
          <button type="button" onClick={openPrintDialog} disabled={!canPrint} className={controls.secondary} title={tr("Vytisknout rozpis nebo ho uložit jako PDF")}>
            <Printer className="h-4 w-4" aria-hidden="true" />{tr("Tisk / PDF")}</button>
          {onBackToDraft && <button type="button" className={controls.primary} onClick={onBackToDraft}><ChevronLeft className="h-4 w-4" aria-hidden="true" />{tr('Zpět do rozpisu')}</button>}
        </div>
      </div>

      <div className="stats-tab-panel room-schedule-panel">
      <div className={overviewStyles.dayHeader}><OverviewMeasures inline className={settingsStyles.four} items={[
        { label: 'Operační sály', hint: 'Sály v rozpisu', icon: <Building2 size={17} />, value: rooms.length },
        { label: 'Aktivní obory', hint: 'Obory k přiřazení', icon: <Layers3 size={17} />, value: activeDepartments.length },
        { label: t('Přiřazení {0}', year), hint: 'Půldenní bloky v roce', icon: <CalendarDays size={17} />, value: loading && allocations.length === 0 ? '—' : assignedThisYear },
        { label: 'Roční pokrytí', hint: 'Podíl přiřazených bloků', icon: <CalendarRange size={17} />, value: loading && allocations.length === 0 ? '—' : `${coverage} %`,
          graphic: !(loading && allocations.length === 0) && <OverviewMeter percent={Number(coverage) || 0} label="Roční pokrytí" /> },
      ]} /></div>

      {tr(error && (
        <div className="mb-4 flex items-start gap-3 rounded-[14px] bg-[var(--astra-card)] shadow-[var(--astra-edge)] p-3.5 text-[color:var(--stats-text-strong)]">
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-[color:var(--color-warning)]" />
          <div>
            <p className="text-xs font-semibold">{tr(error)}</p>
            {tr(migrationRequired && <p className="mt-1 text-[10px] text-[color:var(--stats-muted)]">{tr("V Supabase SQL Editoru spusťte databázové migrace rozpisu 14 až 16.")}</p>)}
          </div>
        </div>
      ))}

      {tr(activeDepartments.length > 0 && showLegend && (
        <section id="room-specialty-legend" className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[14px] bg-[var(--astra-card)] shadow-[var(--astra-edge)] px-4 py-3">
          <span className="text-[9px] font-bold uppercase tracking-[0.13em] text-[color:var(--stats-muted)]">{tr("Legenda oborů")}</span>
          <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold text-[color:var(--color-warning)]">
            <Flag className="h-3 w-3 text-[color:var(--color-warning)]" aria-hidden="true" />
            {tr("Svátek · den pracovního klidu")}</span>
          {tr(Object.values(ROOM_SCHEDULE_SYSTEM_OPTIONS).map(option => (
            <span key={option.id} className="inline-flex items-center gap-1.5 text-[10px] font-semibold text-[color:var(--stats-text)]">
              <span className="h-2 w-2 rounded-full" style={{ background: option.color }} />
              {tr(option.name)}
            </span>
          )))}
          {tr(activeDepartments.map((department, index) => (
            <span key={department.id} className="inline-flex items-center gap-1.5 text-[10px] font-semibold text-[color:var(--stats-text)]">
              <span className="h-2 w-2 rounded-full" style={{ background: departmentMap.get(department.id)?.color || roomSpecialtyColor(index) }} />
              {tr(department.name)}
            </span>
          )))}
          {tr(uniqueDepartments > 0 && <span className="ml-auto text-[9px] font-semibold text-[color:var(--module-tool-active)]">{tr("Použito ")}{tr(uniqueDepartments)}{tr(" oborů")}</span>)}
        </section>
      ))}

      {error && departments.length === 0 ? null : loading && allocations.length === 0 ? (
        <div className="flex min-h-[360px] items-center justify-center rounded-[14px] bg-[var(--astra-card)] shadow-[var(--astra-edge)]">
          <Loader2 className="h-6 w-6 animate-spin text-[color:var(--module-tool-active)]" />
        </div>
      ) : rooms.length === 0 ? (
        <div className="flex min-h-[320px] flex-col items-center justify-center rounded-[14px] bg-[var(--astra-card)] shadow-[var(--astra-edge)] text-center">
          <Building2 className="h-8 w-8 text-[color:var(--stats-muted)]" />
          <p className="mt-3 text-sm font-semibold text-[color:var(--stats-text)]">{tr("Nejprve vytvořte alespoň jeden operační sál.")}</p>
        </div>
      ) : activeDepartments.length === 0 ? (
        <div className="flex min-h-[320px] flex-col items-center justify-center rounded-[14px] bg-[var(--astra-card)] shadow-[var(--astra-edge)] text-center">
          <Layers3 className="h-8 w-8 text-[color:var(--stats-muted)]" />
          <p className="mt-3 text-sm font-semibold text-[color:var(--stats-text)]">{tr("Nejsou založené žádné aktivní operační obory.")}</p>
          <p className="mt-1 text-xs text-[color:var(--stats-muted)]">{tr("Přidejte nebo aktivujte obor v Nastavení → Operační obory.")}</p>
        </div>
      ) : view === 'week' ? (
        <section className="overflow-hidden rounded-[14px] bg-[var(--astra-card)] shadow-[var(--astra-edge)]">
          <div className="flex flex-col justify-between gap-2 border-b border-[color:var(--stats-border)] px-4 py-3 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-[15px] font-semibold tracking-tight text-[color:var(--stats-text-strong)]">{tr("Týdenní rozpis sálů")}</h2>
              <p className="mt-0.5 text-[10px] text-[color:var(--stats-text)]">{tr("Kliknutím na blok upravíte obor nebo provozní stav")}</p>
            </div>
            <span className="text-[9px] font-semibold uppercase tracking-[0.13em] text-[color:var(--stats-muted)]">{tr("Pravým tažením kopírovat · DOP / ODP")}</span>
          </div>
          <div className="overflow-x-auto">
            <div className="min-w-[980px]">
              <div className="grid grid-cols-[220px_repeat(7,minmax(105px,1fr))] bg-transparent">
                <div className="flex items-end border-b border-r border-[color:var(--stats-border)] bg-[var(--stats-surface)] px-4 py-3 text-[9px] font-semibold uppercase tracking-[0.15em] text-[color:var(--stats-muted)]">{tr("Operační sál")}</div>
                {tr(weekDates.map((date, index) => {
                  const today = dateKey(date) === dateKey(new Date());
                  const holiday = getCzechPublicHoliday(date);
                  return (
                    <div
                      key={dateKey(date)}
                      title={tr(holiday?.name)}
                      className={`border-b border-r px-2 py-2.5 text-center ${holiday ? 'border-amber-300/[0.16] bg-amber-300/[0.075]' : today ? 'border-[color:var(--stats-border)] bg-[color-mix(in_srgb,var(--astra-brand)_12%,transparent)]' : 'border-[color:var(--stats-border)] bg-[var(--stats-surface)]'}`}
                    >
                      <p className={`text-[9px] font-semibold tracking-[0.12em] ${holiday ? 'text-[color:var(--color-warning)]' : today ? 'text-[color:var(--module-tool-active)]' : 'text-[color:var(--stats-muted)]'}`}>{weekdayLabel(WEEKDAYS[index])}</p>
                      <p className={`mt-1 text-[12px] font-semibold tabular-nums ${holiday ? 'text-[color:var(--color-warning)]' : 'text-[color:var(--stats-text-strong)]'}`}>{tr(date.getDate())}. {tr(date.getMonth() + 1)}.</p>
                      {tr(holiday && (
                        <p className="mt-1 flex items-center justify-center gap-1 text-[9px] font-bold uppercase tracking-[0.1em] text-[color:var(--color-warning)]">
                          <Flag className="h-2 w-2" aria-hidden="true" />
                          {tr("Svátek")}</p>
                      ))}
                    </div>
                  );
                }))}
                {rooms.map((room, roomIndex) => (
                  <React.Fragment key={room.id}>
                    <div className="flex min-w-0 items-center gap-3 border-b border-r border-[color:var(--stats-border)] bg-[var(--stats-surface)] px-4 py-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--astra-tile)] text-[9px] font-semibold tabular-nums text-[color:var(--module-tool-active)]">{tr(String(roomIndex + 1).padStart(2, '0'))}</span>
                      <div className="min-w-0">
                        <p className="break-words text-[12px] font-semibold leading-tight text-[color:var(--stats-text-strong)]">{room.name}</p>
                        <p className="mt-1 truncate text-[9px] font-medium uppercase tracking-[0.09em] text-[color:var(--stats-muted)]">{tr(room.department)}</p>
                      </div>
                    </div>
                    {weekDates.map(date => {
                      const key = dateKey(date);
                      const holiday = getCzechPublicHoliday(date);
                      return (
                        <div key={key} title={tr(holiday?.name)} className={['grid min-h-[76px] min-w-0 grid-cols-2 border-b border-r border-[color:var(--stats-border)]', holiday ? 'bg-amber-300/[0.025]' : 'bg-transparent'].join(' ')}>
                          {(['AM', 'PM'] as RoomScheduleDayPart[]).map(part => {
                            const department = departmentForSlot(room.id, key, part);
                            return (
                              <button
                                key={part}
                                type="button"
                                onClick={() => openAssignment(room.id, key, part)}
                                onPointerDown={event => beginSchedulePaint(event, room.id, key, part)}
                                onPointerEnter={event => extendSchedulePaint(event, room.id, key)}
                                onContextMenu={event => event.preventDefault()}
                                aria-label={t("Upravit rozpis: {0}, {1}, {2}{3}", room.name, tr(DATE_FORMATTER.format(date)), tr(holiday ? `${holiday.name}, ` : ''), tr(part === 'AM' ? 'dopoledne' : 'odpoledne'))}
                                className={['relative min-w-0 select-none bg-transparent px-1.5 py-2 text-left hover:bg-[var(--stats-surface-hover)] hover:brightness-110', part === 'AM' ? 'border-r border-[color:var(--stats-border)]' : ''].join(' ')}
                                style={filledSlotStyle(department?.color)}
                              >
                                <span className="absolute right-1 top-1 text-[9px] font-bold uppercase tracking-[0.08em] text-[color:var(--stats-muted)]">{tr(part === 'AM' ? 'DOP' : 'ODP')}</span>
                                <div className="h-full px-1 pt-2">{tr(renderAllocation(room.id, key, part))}</div>
                              </button>
                            );
                          })}
                        </div>
                      );
                    })}
                  </React.Fragment>
                ))}
              </div>
            </div>
          </div>
        </section>
      ) : view === 'month' && selectedRoom ? (
        <section className="rounded-[14px] bg-[var(--astra-card)] shadow-[var(--astra-edge)] p-3 sm:p-4">
          <div className="mb-3 flex items-center justify-between gap-3 border-b border-[color:var(--stats-border)] px-1 pb-3">
            <div>
              <p className="text-[9px] font-semibold uppercase tracking-[0.14em] text-[color:var(--module-tool-active)]">{tr("Měsíční plán")}</p>
              <h2 className="mt-1 text-[15px] font-semibold text-[color:var(--stats-text-strong)]">{tr(selectedRoom.name)}</h2>
            </div>
            <span className="text-[10px] font-semibold capitalize text-[color:var(--stats-muted)]">{tr(MONTH_FORMATTER.format(anchorDate))}</span>
          </div>
          <div className="grid grid-cols-7 gap-1.5">
            {tr(WEEKDAYS.map(day => <div key={day} className="py-2 text-center text-[9px] font-bold tracking-[0.12em] text-[color:var(--stats-muted)]">{weekdayLabel(day)}</div>))}
            {tr(Array.from({ length: mondayOffset(year, anchorDate.getMonth()) }, (_, index) => <div key={`empty-${index}`} />))}
            {tr(Array.from({ length: monthDays }, (_, index) => {
              const date = localDate(year, anchorDate.getMonth(), index + 1);
              const key = dateKey(date);
              const today = key === dateKey(new Date());
              const holiday = getCzechPublicHoliday(date);
              return (
                <div
                  key={key}
                  title={tr(holiday?.name)}
                  className={`relative min-h-[94px] overflow-hidden rounded-lg border p-1.5 ${holiday ? 'border-amber-300/[0.22] bg-amber-300/[0.065]' : today ? 'border-[color:var(--astra-brand)] bg-[color-mix(in_srgb,var(--astra-brand)_12%,transparent)]' : 'border-[color:var(--stats-border)] bg-[var(--stats-surface)]'}`}
                >
                  <span className={`px-1 text-[10px] font-bold tabular-nums ${holiday ? 'text-[color:var(--color-warning)]' : today ? 'text-[color:var(--module-tool-active)]' : 'text-[color:var(--stats-muted)]'}`}>{tr(index + 1)}</span>
                  {tr(holiday && <Flag className="absolute right-1.5 top-1.5 h-2.5 w-2.5 text-[color:var(--color-warning)]" aria-hidden="true" />)}
                  <div className="mt-1 grid h-[60px] grid-cols-2 gap-1">
                    {tr((['AM', 'PM'] as RoomScheduleDayPart[]).map(part => {
                      const department = departmentForSlot(selectedRoom.id, key, part);
                      return (
                        <button
                          key={part}
                          type="button"
                          onClick={() => openAssignment(selectedRoom.id, key, part)}
                          onPointerDown={event => beginSchedulePaint(event, selectedRoom.id, key, part)}
                          onPointerEnter={event => extendSchedulePaint(event, selectedRoom.id, key)}
                          onContextMenu={event => event.preventDefault()}
                          aria-label={t("Upravit rozpis: {0}, {1}, {2}{3}", tr(selectedRoom.name), tr(DATE_FORMATTER.format(date)), tr(holiday ? `${holiday.name}, ` : ''), tr(part === 'AM' ? 'dopoledne' : 'odpoledne'))}
                          className="relative min-w-0 select-none rounded-md bg-[var(--stats-surface)] px-1 py-1.5 text-left hover:brightness-110"
                          style={filledSlotStyle(department?.color)}
                        >
                          <span className="absolute right-1 top-1 text-[9px] font-bold text-[color:var(--stats-muted)]">{tr(part === 'AM' ? 'DOP' : 'ODP')}</span>
                          <div className="h-full px-0.5 pt-2">{tr(renderAllocation(selectedRoom.id, key, part))}</div>
                        </button>
                      );
                    }))}
                  </div>
                </div>
              );
            }))}
          </div>
        </section>
      ) : view === 'year' && selectedRoom ? (
        <section className="grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-3">
          {tr(Array.from({ length: 12 }, (_, month) => {
            const count = daysInMonth(year, month);
            const offset = mondayOffset(year, month);
            return (
              <div key={month} className="rounded-[14px] bg-[var(--astra-card)] shadow-[var(--astra-edge)] p-3">
                <button type="button" onClick={() => { setAnchorDate(localDate(year, month, 1)); setView('month'); }} className="mb-2.5 flex w-full items-center justify-between rounded-lg border border-[color:var(--stats-border)] bg-[var(--stats-surface)] px-3 py-2 text-left hover:bg-[var(--stats-surface-hover)]">
                  <span className="text-[11px] font-semibold capitalize text-[color:var(--stats-text-strong)]">{tr(MONTH_NAME_FORMATTER.format(localDate(year, month, 1)))}</span>
                  <ChevronRight className="h-3.5 w-3.5 text-[color:var(--stats-muted)]" />
                </button>
                <div className="grid grid-cols-7 gap-1">
                  {tr(WEEKDAYS.map(day => <span key={day} className="pb-1 text-center text-[9px] font-bold text-[color:var(--stats-muted)]">{weekdayLabel(day)}</span>))}
                  {tr(Array.from({ length: offset }, (_, index) => <span key={`empty-${index}`} />))}
                  {tr(Array.from({ length: count }, (_, index) => {
                    const date = localDate(year, month, index + 1);
                    const key = dateKey(date);
                    const holiday = getCzechPublicHoliday(date);
                    return (
                      <div key={key} title={tr(holiday?.name)} className={`relative grid aspect-square min-h-8 grid-cols-2 gap-px overflow-hidden rounded-[7px] ring-1 ring-inset ${holiday ? 'bg-amber-300/[0.10] ring-amber-300/30' : 'bg-[var(--stats-surface)] ring-[color:var(--stats-border)]'}`}>
                        <span className={['pointer-events-none absolute inset-x-0 top-0.5 z-10 text-center text-[9px] font-bold tabular-nums', holiday ? 'text-[color:var(--color-warning)]' : 'text-[color:var(--stats-text)]'].join(' ')}>{tr(index + 1)}</span>
                        {tr(holiday && <span className="pointer-events-none absolute right-1 top-1 z-10 h-1 w-1 rounded-full bg-amber-300" aria-hidden="true" />)}
                        {tr((['AM', 'PM'] as RoomScheduleDayPart[]).map(part => {
                          const department = departmentForSlot(selectedRoom.id, key, part);
                          return (
                            <button
                              key={part}
                              type="button"
                              onClick={() => openAssignment(selectedRoom.id, key, part)}
                              onPointerDown={event => beginSchedulePaint(event, selectedRoom.id, key, part)}
                              onPointerEnter={event => extendSchedulePaint(event, selectedRoom.id, key)}
                              onContextMenu={event => event.preventDefault()}
                              aria-label={t("Upravit rozpis: {0}, {1}, {2}{3}", tr(selectedRoom.name), tr(DATE_FORMATTER.format(date)), tr(holiday ? `${holiday.name}, ` : ''), tr(part === 'AM' ? 'dopoledne' : 'odpoledne'))}
                              className="select-none bg-[var(--stats-surface)] pt-2 transition-[filter] hover:brightness-110"
                              style={filledSlotStyle(department?.color, true)}
                              title={tr(department ? `${department.name} · ${part === 'AM' ? 'dopoledne' : 'odpoledne'}` : undefined)}
                            />
                          );
                        }))}
                      </div>
                    );
                  }))}
                </div>
              </div>
            );
          }))}
        </section>
      ) : null}

      </div>
      {printOpen && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center p-3 sm:p-5">
          <button type="button" tabIndex={-1} aria-label={tr("Zavřít tisk rozpisu")} className="staff-picker-backdrop absolute inset-0 cursor-default" onClick={() => setPrintOpen(false)} />
          <div role="dialog" aria-modal="true" aria-labelledby="room-schedule-print-title" className="staff-picker-dialog relative flex max-h-[calc(100dvh-1rem)] w-full max-w-xl flex-col overflow-hidden rounded-xl">
            <header className="staff-picker-header flex shrink-0 items-center justify-between gap-4 border-b border-white/[0.07] px-4 py-4 sm:px-5">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-cyan-300/20 bg-cyan-300/[0.08]">
                  <Printer className="h-5 w-5 text-cyan-200/80" strokeWidth={1.7} />
                </div>
                <div className="min-w-0">
                  <p className="mb-1 text-[9px] font-semibold uppercase tracking-[0.2em] text-cyan-300/65">{tr("Tisk a PDF")}</p>
                  <h2 id="room-schedule-print-title" className="truncate text-lg font-semibold tracking-tight text-white sm:text-xl">{tr("Tisk rozpisu sálů")}</h2>
                </div>
              </div>
              <button type="button" onClick={() => setPrintOpen(false)} className="staff-picker-icon-button flex h-11 w-11 shrink-0 items-center justify-center rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/40" aria-label={tr("Zavřít tisk rozpisu")}>
                <X className="h-4 w-4 text-white/65" />
              </button>
            </header>

            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
              <section aria-labelledby="room-schedule-print-period">
                <p id="room-schedule-print-period" className="mb-2 text-[9px] font-semibold uppercase tracking-[0.18em] text-white/55">{tr("Období")}</p>
                <div className="grid grid-cols-3 gap-2">
                  {tr(printPeriods.map(option => (
                    <button
                      key={option.mode}
                      type="button"
                      aria-pressed={printView === option.mode}
                      onClick={() => setPrintView(option.mode)}
                      className="app-dialog-choice min-h-14 rounded-lg border px-3 py-2 text-left transition-colors"
                    >
                      <span className="block text-[11px] font-bold">{tr(option.title)}</span>
                      <span className="mt-0.5 block text-[10px] capitalize text-white/55">{tr(option.label)}</span>
                    </button>
                  )))}
                </div>
              </section>

              <section aria-labelledby="room-schedule-print-rooms">
                <p id="room-schedule-print-rooms" className="mb-2 text-[9px] font-semibold uppercase tracking-[0.18em] text-white/55">{tr("Sály")}</p>
                <div className="grid grid-cols-2 gap-2">
                  {tr(([
                    ['all', 'Všechny sály', `${rooms.length} sálů`],
                    ['selected', 'Jeden sál', 'Výběr níže'],
                  ] as const).map(([scope, title, description]) => (
                    <button
                      key={scope}
                      type="button"
                      aria-pressed={printScope === scope}
                      onClick={() => setPrintScope(scope)}
                      className="app-dialog-choice min-h-14 rounded-lg border px-3 py-2 text-left transition-colors"
                    >
                      <span className="block text-[11px] font-bold">{tr(title)}</span>
                      <span className="mt-0.5 block text-[10px] text-white/55">{tr(description)}</span>
                    </button>
                  )))}
                </div>
                {printScope === 'selected' && (
                  <select
                    value={printRoomId}
                    onChange={event => setPrintRoomId(event.target.value)}
                    className="mt-2 h-11 w-full rounded-lg border border-white/[0.07] bg-[#10182a] px-3 text-[11px] font-semibold text-white/85 outline-none focus-visible:border-cyan-300/30 focus-visible:ring-2 focus-visible:ring-cyan-300/20"
                    aria-label={tr("Sál pro tisk")}
                  >
                    {rooms.map(room => <option key={room.id} value={room.id}>{room.name}</option>)}
                  </select>
                )}
              </section>

              <div className="rounded-lg border border-white/[0.07] bg-white/[0.03] px-3 py-2.5 text-[11px] leading-relaxed text-white/70">
                <p>{tr(printDescription)}</p>
                <p className="mt-1 text-white/55">{tr("Tiskne se A4 na šířku ve světlých barvách. Pro PDF zvolte v dialogu tisku „Uložit jako PDF“.")}</p>
              </div>
            </div>

            <footer className="staff-picker-footer flex shrink-0 gap-2 border-t border-white/[0.07] px-4 py-3 sm:justify-end sm:px-5">
              <button type="button" onClick={() => setPrintOpen(false)} className="h-11 flex-1 rounded-md px-4 text-[9px] font-semibold uppercase tracking-[0.1em] text-white/60 transition-colors hover:bg-white/5 hover:text-white/80 sm:flex-none">{tr("Zrušit")}</button>
              <button type="button" onClick={printSchedule} autoFocus className="app-dialog-primary flex h-11 flex-1 items-center justify-center gap-2 rounded-md px-5 text-[9px] font-bold uppercase tracking-[0.08em] transition-colors sm:flex-none">
                <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                {tr("Otevřít tisk / PDF")}</button>
            </footer>
          </div>
        </div>
      )}

      {tr(selectedCell && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center p-3 sm:p-5">
          <button type="button" tabIndex={-1} aria-label={tr("Zavřít rozpis sálu")} className="staff-picker-backdrop absolute inset-0 cursor-default" onClick={() => { if (!saving) setSelectedCell(null); }} />
          <div role="dialog" aria-modal="true" aria-labelledby="room-specialty-dialog-title" className="staff-picker-dialog room-schedule-dialog relative flex max-h-[calc(100dvh-1rem)] w-full max-w-4xl flex-col overflow-hidden rounded-xl">
            <header className="staff-picker-header flex shrink-0 items-center justify-between gap-4 border-b border-white/[0.07] px-4 py-4 sm:px-5">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-cyan-300/20 bg-cyan-300/[0.08]">
                  <CalendarRange className="h-5 w-5 text-cyan-200/80" strokeWidth={1.7} />
                </div>
                <div className="min-w-0">
                  <p className="mb-1 text-[9px] font-semibold uppercase tracking-[0.2em] text-cyan-300/65">{tr("Přiřazení rozpisu sálu")}</p>
                  <h2 id="room-specialty-dialog-title" className="truncate text-lg font-semibold tracking-tight text-white sm:text-xl">{tr(rooms.find(room => room.id === selectedCell.roomId)?.name)}</h2>
                </div>
              </div>
              <button type="button" onClick={() => setSelectedCell(null)} disabled={saving} className="staff-picker-icon-button flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/60 disabled:opacity-40" aria-label={tr("Zavřít rozpis sálu")}>
                <X className="h-4 w-4 text-white/65" />
              </button>
            </header>

            <div className="staff-picker-current-bar flex shrink-0 items-center gap-3 px-4 py-3 sm:px-5">
              <div className="flex h-10 min-w-10 shrink-0 items-center justify-center rounded-md border px-2 text-[11px] font-black tracking-[0.05em]" style={{ color: selectedAssignmentColor, borderColor: `${selectedAssignmentColor}72`, background: `${selectedAssignmentColor}30` }}>
                {tr(selectedAssignmentCode || <Stethoscope className="h-4 w-4" strokeWidth={1.8} />)}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-white/38">{tr("Aktuální volba · ")}{tr(selectedDayLabel)}</p>
                <p className="mt-0.5 truncate text-sm font-semibold text-white/90">{tr(selectedAssignment?.name || 'Vyberte operační obor')}</p>
              </div>
              <div className="hidden text-right sm:block">
                <p className="text-xs font-semibold capitalize text-white/75">{tr(DATE_FORMATTER.format(new Date(`${selectedCell.date}T12:00:00`)))}</p>
                <p className="mt-0.5 text-[8px] uppercase tracking-[0.12em] text-white/30">{tr("Plánovaný provoz")}</p>
              </div>
            </div>

            <div className="room-schedule-dialog-body min-h-0 flex-1 overflow-hidden p-3 sm:p-4">
              {selectedCell.fromDraft && (
                <div className="mb-3 rounded-lg border border-cyan-300/20 bg-cyan-300/10 px-3 py-2 text-xs">
                  <p>{tr('Přiřazení z návrhu se zobrazí na dashboardu a časové ose po uložení zde.')}</p>
                  {draftConflicts.length > 0 && <p className="mt-1 text-amber-200">{tr('Uložením nahradíte tato přiřazení:')}{' '}
                    {draftConflicts.map(({ part, name }) => `${tr(part === 'AM' ? 'Dopoledne' : 'Odpoledne')}: ${name}`).join(' · ')}
                  </p>}
                </div>
              )}
              {tr(selectedCellHoliday && (
                <div className="mb-3 flex items-start gap-2.5 rounded-lg border border-amber-300/[0.16] bg-amber-300/[0.055] px-3 py-2 text-[9px] font-semibold leading-relaxed text-amber-100/80">
                  <Flag className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
                  <span>{tr(selectedCellHoliday.name)}<span className="ml-1.5 text-amber-200/45">· {tr(selectedCellHoliday.kind === 'state' ? 'státní svátek' : 'ostatní svátek')}</span></span>
                </div>
              ))}

              <div className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <section className="overflow-hidden rounded-lg border border-white/[0.07] bg-white/[0.07]">
                    <div className="flex items-center justify-between bg-[#0c1325]/90 px-3 py-2">
                      <p className="text-[9px] font-semibold uppercase tracking-[0.18em] text-white/40">{tr("Část dne")}</p>
                      <p className="text-[8px] text-white/25">{tr("Jeden nebo oba bloky")}</p>
                    </div>
                    <div className="grid grid-cols-3 gap-px">
                      {tr(([
                        { parts: ['AM'] as RoomScheduleDayPart[], title: 'Dopoledne', description: 'DOP' },
                        { parts: ['PM'] as RoomScheduleDayPart[], title: 'Odpoledne', description: 'ODP' },
                        { parts: ['AM', 'PM'] as RoomScheduleDayPart[], title: 'Celý den', description: 'DOP + ODP' },
                      ]).map(option => {
                        const active = option.parts.length === selectedDayParts.length && option.parts.every(part => selectedDayParts.includes(part));
                        return (
                          <button key={option.description} type="button" aria-pressed={active} onClick={() => setSelectedDayParts(option.parts)} className="app-dialog-choice min-h-13 px-2.5 py-2 text-left transition-colors focus-visible:z-10">
                            <span className="block truncate text-[10px] font-bold">{tr(option.title)}</span>
                            <span className="mt-0.5 block text-[8px] font-semibold tracking-[0.12em] text-white/30">{tr(option.description)}</span>
                          </button>
                        );
                      }))}
                    </div>
                  </section>

                  <section className="overflow-hidden rounded-lg border border-white/[0.07] bg-white/[0.07]">
                    <div className="flex items-center justify-between bg-[#0c1325]/90 px-3 py-2">
                      <p className="text-[9px] font-semibold uppercase tracking-[0.18em] text-white/40">{tr("Provozní stav sálu")}</p>
                      <p className="text-[8px] text-white/25">{tr("Mimo běžný provoz")}</p>
                    </div>
                    <div className="staff-picker-grid grid grid-cols-2 gap-px">
                    {tr(([
                      ['CLOSED', ROOM_SCHEDULE_SYSTEM_OPTIONS.CLOSED, LockKeyhole],
                      ['SERVICE', ROOM_SCHEDULE_SYSTEM_OPTIONS.SERVICE, Wrench],
                    ] as const).map(([kind, option, Icon]) => {
                      const active = selectedAllocationKind === kind;
                      return (
                        <button key={kind} type="button" onClick={() => { setSelectedAllocationKind(kind); setSelectedDepartmentId(null); }} className={`flex min-h-14 items-center gap-2.5 px-3 py-2 text-left transition-colors hover:bg-white/[0.055] focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-300/60 ${active ? 'bg-white/[0.055]' : 'bg-[#0c1325]/90'}`}>
                          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md border" style={{ color: option.color, borderColor: `${option.color}58`, background: `${option.color}22` }}><Icon className="h-3.5 w-3.5" /></span>
                          <span className={`min-w-0 truncate text-[10px] font-semibold ${active ? 'text-white' : 'text-white/68'}`}>{tr(option.name)}</span>
                          {tr(active && <Check className="ml-auto h-3.5 w-3.5 shrink-0" style={{ color: option.color }} />)}
                        </button>
                      );
                    }))}
                    </div>
                  </section>
                </div>

                  <section className="overflow-hidden rounded-lg border border-white/[0.07] bg-white/[0.07]">
                    <div className="flex items-center justify-between bg-[#0c1325]/90 px-3 py-2">
                      <p className="text-[9px] font-semibold uppercase tracking-[0.18em] text-white/40">{tr("Operační obor")}</p>
                      <p className="text-[9px] text-white/28">{tr(activeDepartments.length)}{tr(" aktivních")}</p>
                    </div>
                    {tr(activeDepartments.length > 0 ? (
                      <div role="radiogroup" aria-label={tr("Vybrat operační obor")} className="grid grid-cols-2 gap-px bg-white/[0.07] sm:grid-cols-3 lg:grid-cols-5">
                        {tr(activeDepartments.map((department, index) => {
                          const color = departmentMap.get(department.id)?.color || roomSpecialtyColor(index);
                          const active = selectedAllocationKind === 'SPECIALTY' && selectedDepartmentId === department.id;
                          return (
                            <button
                              key={department.id}
                              type="button"
                              role="radio"
                              aria-checked={active}
                              aria-label={t("{0} — {1}", tr(department.short_code), tr(department.name))}
                              title={t("{0}{1}", tr(department.name), tr(department.description ? ` · ${department.description}` : ''))}
                              onClick={() => { setSelectedAllocationKind('SPECIALTY'); setSelectedDepartmentId(department.id); }}
                              className="group relative min-h-[52px] min-w-0 px-2.5 py-2 text-left transition-[filter,box-shadow,background-color] hover:brightness-110 focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-300/70"
                              style={{
                                backgroundColor: `${color}${active ? '82' : '52'}`,
                                boxShadow: active
                                  ? `inset 0 0 0 1px ${color}E0, inset 0 1px 0 rgba(255,255,255,0.20)`
                                  : 'inset 0 1px 0 rgba(255,255,255,0.13)',
                              }}
                            >
                              <span className="flex items-start justify-between gap-2">
                                <span className="block min-w-0">
                                  <span className="block text-[10px] font-black uppercase leading-none tracking-[0.08em] text-white">
                                    {tr(department.short_code)}
                                  </span>
                                  <span className="mt-1 block whitespace-normal break-words text-[9px] font-semibold leading-[1.25] text-white/90">
                                    {tr(department.name)}
                                  </span>
                                </span>
                                <span
                                  aria-hidden="true"
                                  className={`mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full border transition-colors ${active ? 'border-white/80 bg-white text-slate-900' : 'border-white/40 bg-white/10 text-transparent group-hover:border-white/65'}`}
                                >
                                  <Check className="h-2.5 w-2.5" strokeWidth={3} />
                                </span>
                              </span>
                            </button>
                          );
                        }))}
                      </div>
                    ) : (
                      <div className="flex h-14 items-center justify-center bg-[#0c1325]/90 text-[9px] font-semibold text-white/35">{tr("Nejsou dostupné žádné aktivní obory")}</div>
                    ))}
                  </section>

                  <section className="overflow-hidden rounded-lg border border-white/[0.07] bg-white/[0.07]">
                    <div className="bg-[#0c1325]/90 px-3 py-2"><p className="text-[9px] font-semibold uppercase tracking-[0.18em] text-white/40">{tr("Platnost přiřazení")}</p></div>
                    <div className="grid grid-cols-3 gap-px">
                      {tr(([
                        ['single', 'Tento den', 'Jednorázově'],
                        ['month', 'Do konce měsíce', 'Každý týden'],
                        ['year', 'Do konce roku', 'Každý týden'],
                      ] as const).map(([mode, title, description]) => (
                        <button key={mode} type="button" onClick={() => setRepeatMode(mode)} className={`min-h-14 px-2.5 py-2 text-left transition-colors focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-violet-300/60 ${repeatMode === mode ? 'bg-violet-300/[0.14]' : 'bg-[#0c1325]/90 hover:bg-white/[0.055]'}`}><span className={`block text-[10px] font-bold leading-tight ${repeatMode === mode ? 'text-violet-100' : 'text-white/65'}`}>{tr(title)}</span><span className="mt-0.5 block text-[8px] text-white/30">{tr(description)}</span></button>
                      )))}
                    </div>
                  </section>
              </div>
            </div>

            <footer className="staff-picker-footer flex shrink-0 flex-col-reverse gap-2 border-t border-white/[0.07] px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
              <button type="button" onClick={() => void saveAssignment(null)} disabled={saving || !selectedDayParts.some(part => allocationMap.has(`${selectedCell.roomId}|${selectedCell.date}|${part}`))} className="h-10 rounded-md border border-red-500/15 px-4 text-[9px] font-semibold uppercase tracking-[0.1em] text-red-300/65 transition-colors hover:bg-red-500/[0.07] disabled:cursor-not-allowed disabled:opacity-25">{tr("Odebrat přiřazení")}</button>
              <div className="flex gap-2">
                <button type="button" onClick={() => setSelectedCell(null)} disabled={saving} className="h-10 flex-1 rounded-md px-4 text-[9px] font-semibold uppercase tracking-[0.1em] text-white/45 transition-colors hover:bg-white/5 hover:text-white/75 sm:flex-none">{tr("Zrušit")}</button>
                <button type="button" onClick={() => void saveAssignment(selectedAllocationKind, selectedDepartmentId)} disabled={saving || (selectedAllocationKind === 'SPECIALTY' && !selectedDepartmentId)} className="app-dialog-primary flex h-10 flex-1 items-center justify-center gap-2 rounded-md px-5 text-[9px] font-bold uppercase tracking-[0.08em] transition-colors disabled:cursor-not-allowed sm:flex-none">{tr(saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />)}{tr(draftConflicts.length > 0 ? 'Nahradit přiřazení' : 'Uložit rozpis')}</button>
              </div>
            </footer>
          </div>
        </div>
      ))}
    </div>
    </div>
  );
};

export default RoomSpecialtyScheduleManager;
