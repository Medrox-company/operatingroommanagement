import type { OperatingRoom } from '../types';
import type { StatusHistoryRow } from './db';
import type { OperativityPlanningAllocation, OperativityPlanningDepartment } from './operativity-planning';
import { roomScheduleSlotAt, roomSpecialtyColor } from './room-specialty';
import { operationStartsInWorkingHours, type Period } from './statistics-room-activity';

/** Attribute each recorded start once, using the shared schedule at the start of the operation. */
export function countOperationsByScheduledSpecialty(
  rooms: OperatingRoom[], history: StatusHistoryRow[], period: Period,
  allocations: OperativityPlanningAllocation[], departments: OperativityPlanningDepartment[], now = new Date(),
) {
  const specialties = new Map(departments.map((department, index) => [department.id, {
    name: department.name, color: department.accent_color || roomSpecialtyColor(index),
  }]));
  const bySlot = new Map(allocations.filter(allocation => allocation.allocation_kind === 'SPECIALTY').map(allocation => [
    `${allocation.operating_room_id}|${allocation.allocation_date}|${allocation.day_part}`, allocation.department_id,
  ]));
  const historyByRoom = new Map<string, StatusHistoryRow[]>();
  for (const event of history) {
    if (event.event_type !== 'operation_start' && event.event_type !== 'operation_completed') continue;
    const events = historyByRoom.get(event.operating_room_id) ?? [];
    events.push(event);
    historyByRoom.set(event.operating_room_id, events);
  }
  const totals = new Map<string | null, { label: string; count: number; color?: string }>();
  for (const room of rooms) {
    for (const start of operationStartsInWorkingHours(room, historyByRoom.get(room.id) ?? [], period, now)) {
      const slot = roomScheduleSlotAt(start);
      const id = bySlot.get(`${room.id}|${slot.date}|${slot.dayPart}`) ?? null;
      const specialty = id ? specialties.get(id) : undefined;
      const key = specialty ? id : null;
      const entry = totals.get(key) ?? { label: specialty?.name ?? 'Bez oboru v rozpisu', count: 0, color: specialty?.color };
      entry.count += 1;
      totals.set(key, entry);
    }
  }
  return [...totals.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'cs'));
}
