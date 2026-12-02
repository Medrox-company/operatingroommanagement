import type { OperativityPlanningData, OperativityPlanningAllocation } from './operativity-planning';
import { loadRoomSpecialtySchedule } from './operativity-planning-client';

export interface PlanningSlot {
  roomId: string;
  date: string;
  dayPart: 'AM' | 'PM';
  departmentId: string | null;
  allocationKind: 'SPECIALTY' | null;
}
const keyOf = (slot: PlanningSlot) => `${slot.roomId}|${slot.date}|${slot.dayPart}`;
function validDate(date: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date))
    && new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) === date;
}
export function planningPublishRange(from: string, to: string, years: number[]) {
  return validDate(from) && validDate(to) && from <= to
    && years.includes(Number(from.slice(0, 4))) && years.includes(Number(to.slice(0, 4)))
    && Date.parse(to) - Date.parse(from) <= 365 * 86_400_000;
}
/** Only authenticated host identities are accepted from the isolated planner. */
export function readPlanningPublication(value: unknown, seed: OperativityPlanningData, from: string, to: string): PlanningSlot[] {
  if (!planningPublishRange(from, to, seed._medrox.years) || !Array.isArray(value)) throw new Error('Neplatné období rozpisu.');
  const rooms = new Set(seed.rooms.map(room => room.id));
  const specs = new Set(seed.specs.map(spec => spec.id));
  const days = (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1;
  if (value.length !== rooms.size * days * 2) throw new Error('Plánovač neposkytl úplný rozpis vybraného období.');
  const slots = new Map<string, PlanningSlot>();
  for (const item of value) {
    if (!item || typeof item !== 'object' || !rooms.has(item.roomId) || typeof item.date !== 'string'
      || !validDate(item.date) || item.date < from || item.date > to || !['AM', 'PM'].includes(item.dayPart)
      || !(item.departmentId === null || specs.has(item.departmentId))) throw new Error('Rozpis obsahuje neplatný sál nebo obor.');
    const slot: PlanningSlot = { roomId: item.roomId, date: item.date, dayPart: item.dayPart,
      departmentId: item.departmentId, allocationKind: item.departmentId ? 'SPECIALTY' : null };
    if (slots.has(keyOf(slot))) throw new Error('Rozpis obsahuje duplicitní přiřazení.');
    slots.set(keyOf(slot), slot);
  }
  return [...slots.values()];
}
/** Restrictions are managed separately: an empty draft must never clear a closure/service. */
export function planningPublicationChanges(slots: PlanningSlot[], existing: OperativityPlanningAllocation[]) {
  const current = new Map(existing.map(row => [`${row.operating_room_id}|${row.allocation_date}|${row.day_part}`, row]));
  return slots.filter(slot => {
    const row = current.get(keyOf(slot));
    if (row?.allocation_kind === 'CLOSED' || row?.allocation_kind === 'SERVICE') {
      if (slot.departmentId) throw new Error('Ve vybraném období je uzavření nebo servis. Vyřešte konflikt ve společném rozpisu.');
      return false;
    }
    return (row?.department_id ?? null) !== slot.departmentId;
  });
}
/** Reuses the tenant-scoped API. Writes are batched; interrupted saves are safe to retry. */
export async function savePlanningPublication(changes: PlanningSlot[], from: string, to: string, signal: AbortSignal, request: typeof fetch = fetch) {
  const groups = new Map<string, PlanningSlot[]>();
  for (const slot of changes) {
    const group = slot.departmentId ? `specialty:${slot.departmentId}` : `clear:${slot.roomId}:${slot.date}`;
    groups.set(group, [...(groups.get(group) ?? []), slot]);
  }
  let written = 0;
  try {
    for (const slots of groups.values()) {
      for (let offset = 0; offset < slots.length; offset += 400) {
        signal.throwIfAborted();
        const chunk = slots.slice(offset, offset + 400), first = chunk[0];
        const response = await request('/api/room-specialty-allocations', {
          method: first.departmentId ? 'PATCH' : 'PUT', signal, credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(first.departmentId ? {
            allocationKind: 'SPECIALTY', departmentId: first.departmentId,
            targets: chunk.map(({ roomId, date, dayPart }) => ({ roomId, date, dayPart })),
          } : { roomId: first.roomId, date: first.date, dayParts: chunk.map(slot => slot.dayPart), clear: true, repeat: 'single' }),
        });
        const body = await response.json().catch(() => null);
        if (!response.ok || body?.success !== true) throw new Error(body?.error || 'Server nepotvrdil uložení rozpisu.');
        written += chunk.length;
      }
    }
    const saved = await loadRoomSpecialtySchedule(`from=${from}&to=${to}`, signal, request);
    if (planningPublicationChanges(changes, saved.allocations).length) throw new Error('Kontrola uloženého rozpisu nesouhlasí s návrhem.');
    return saved;
  } catch (error) {
    throw new Error(`${written ? `Uloženo ${written} půldenních přiřazení; ukládání není dokončeno. ` : ''}${error instanceof Error ? error.message : 'Uložení selhalo.'} Návrh zůstává zachovaný; uložení můžete opakovat.`);
  }
}
