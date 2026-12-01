'use client';
// i18n-presentation-enabled
import { tr } from '../../lib/i18n/translate';
import { useAppLanguage } from '../../contexts/LanguageContext';


import React from 'react';
import { TrendingUp, TrendingDown } from 'lucide-react';
import { OperatingRoom, RoomStatus } from '../../types';
import '../mobile/mobile-statistics.css';
import { isRoomBusyByStep } from '../../lib/statistics-room-activity';
import { C } from './statistics-theme';

// Get status color based on currentStepIndex (primary) or fallback to RoomStatus for cleaning/maintenance
export function roomStatusColor(r: OperatingRoom): string {
  if (r.status === RoomStatus.CLEANING) return C.accent;
  if (r.status === RoomStatus.MAINTENANCE) return C.faint;
  return isRoomBusyByStep(r) ? C.orange : C.green;
}

// Get status label based on currentStepIndex (primary) or fallback to RoomStatus for cleaning/maintenance
export function roomStatusLabel(r: OperatingRoom): string {
  if (r.status === RoomStatus.CLEANING) return 'Úklid';
  if (r.status === RoomStatus.MAINTENANCE) return 'Údržba';
  return isRoomBusyByStep(r) ? 'Obsazeno' : 'Volné';
}

export type RoomStateKind = 'free' | 'busy' | 'locked' | 'paused' | 'emergency' | 'cleaning' | 'maintenance';

/** Aktuální stav sálu. Pořadí i barvy nouze, uzamčení a pauzy jsou stejné jako na kartě sálu. */
export function roomCurrentState(r: OperatingRoom): { kind: RoomStateKind; label: string; color: string } {
  if (r.isEmergency) return { kind: 'emergency', label: 'Nouzový stav', color: '#FF3B30' };
  if (r.isLocked) return { kind: 'locked', label: 'Uzamčeno', color: '#FBBF24' };
  if (r.isPaused) return { kind: 'paused', label: 'Pauza', color: '#22D3EE' };
  const kind = r.status === RoomStatus.CLEANING ? 'cleaning'
    : r.status === RoomStatus.MAINTENANCE ? 'maintenance'
    : isRoomBusyByStep(r) ? 'busy' : 'free';
  return { kind, label: roomStatusLabel(r), color: roomStatusColor(r) };
}

// Legacy functions for backwards compatibility (some places still use RoomStatus enum directly)
export function statusColor(s:RoomStatus){
  if(s===RoomStatus.BUSY)     return C.orange;
  if(s===RoomStatus.FREE)     return C.green;
  if(s===RoomStatus.CLEANING) return C.accent;
  return C.faint;
}

export function statusLabel(s:RoomStatus){
  if(s===RoomStatus.BUSY)     return 'Obsazeno';
  if(s===RoomStatus.FREE)     return 'Volné';
  if(s===RoomStatus.CLEANING) return 'Úklid';
  return 'Údržba';
}

// ── Card primitive ────────────────────────────────────────────────────────────
export function Card({children,className='',style={}}:{children:React.ReactNode;className?:string;style?:React.CSSProperties}){
  useAppLanguage();
  return(
    <div className={`statistics-card rounded-xl ${className}`} style={{background:C.surface,border:`1px solid ${C.border}`,...style}}>
      {tr(children)}
    </div>
  );
}

export function SectionLabel({children}:{children:React.ReactNode}){
  useAppLanguage();
  return <p className="statistics-section-label text-[11px] font-semibold uppercase tracking-[0.1em] mb-4" style={{color:C.muted}}>{tr(children)}</p>;
}

export function EmptyState({title,desc}:{title:string;desc:string}){
  useAppLanguage();
  return (
    <div className="h-40 flex flex-col items-center justify-center text-center px-4">
      <p className="text-sm font-semibold" style={{color:C.text}}>{tr(title)}</p>
      <p className="text-xs mt-1" style={{color:C.muted}}>{tr(desc)}</p>
    </div>
  );
}

export function TrendBadge({v}:{v:number}){
  useAppLanguage();
  if(v>0) return(
    <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded" style={{background:`${C.green}18`,color:C.green}}>
      <TrendingUp className="w-3 h-3"/>+{tr(v)}%
    </span>
  );
  if(v<0) return(
    <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded" style={{background:`${C.red}18`,color:C.red}}>
      <TrendingDown className="w-3 h-3"/>{tr(v)}%
    </span>
  );
  return <span className="text-[10px]" style={{color:C.ghost}}>—</span>;
}
