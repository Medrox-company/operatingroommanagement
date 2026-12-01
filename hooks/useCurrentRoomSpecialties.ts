'use client';

import { useMemo } from 'react';
import { useNowMsAtGranularity } from './useSharedClock';
import { useRoomSpecialtySchedule } from './useRoomSpecialtySchedule';
import {
  ROOM_SCHEDULE_SYSTEM_OPTIONS,
  roomScheduleSlotAt,
  roomSpecialtyColor,
  type CurrentRoomSpecialty,
  type RoomScheduleDayPart,
} from '../lib/room-specialty';

export function useCurrentRoomSpecialties() {
  const now = useNowMsAtGranularity(60_000);
  const { date } = useMemo(() => roomScheduleSlotAt(new Date(now)), [now]);
  const { data, loading, error } = useRoomSpecialtySchedule(date, date, true, 60_000);

  const currentByRoom = useMemo(() => {
    const departments = data?.departments ?? [];
    const departmentMap = new Map(departments.map((department, index) => [department.id, {
      ...department,
      color: department.accent_color || roomSpecialtyColor(index),
    }]));
    const slotsByRoom = new Map<string, Partial<Record<RoomScheduleDayPart, CurrentRoomSpecialty>>>();
    for (const allocation of data?.allocations ?? []) {
      const display = allocation.allocation_kind === 'SPECIALTY'
        ? allocation.department_id ? departmentMap.get(allocation.department_id) : null
        : allocation.allocation_kind ? ROOM_SCHEDULE_SYSTEM_OPTIONS[allocation.allocation_kind] : null;
      if (!display) continue;
      const roomSlots = slotsByRoom.get(allocation.operating_room_id) ?? {};
      roomSlots[allocation.day_part] = {
        departmentId: display.id,
        name: display.name,
        shortCode: 'short_code' in display
          ? display.short_code || display.name
          : allocation.allocation_kind === 'CLOSED' ? 'UZAVŘENO' : 'SERVIS',
        color: display.color,
        dayPart: allocation.day_part,
      };
      slotsByRoom.set(allocation.operating_room_id, roomSlots);
    }

    const result = new Map<string, CurrentRoomSpecialty[]>();
    slotsByRoom.forEach((slots, roomId) => {
      if (slots.AM && slots.PM && slots.AM.departmentId === slots.PM.departmentId) {
        result.set(roomId, [{ ...slots.AM, dayPart: 'FULL_DAY' }]);
        return;
      }
      result.set(roomId, [slots.AM, slots.PM].filter((item): item is CurrentRoomSpecialty => Boolean(item)));
    });
    return result;
  }, [data]);

  return { currentByRoom, scheduleLoading: loading, scheduleUnavailable: Boolean(error && !data) };
}
