/** Shared, non-secret contract for per-installation iOS notification preferences. */
export const PUSH_EVENTS = [
  ['hygiene_on', 'Aktivace hygienického režimu'], ['hygiene_off', 'Ukončení hygienického režimu'],
  ['patient_called', 'Zavolání pacienta'], ['patient_arrived', 'Příjezd pacienta'],
  ['pause_on', 'Začátek pauzy'], ['pause_off', 'Konec pauzy'],
  ['time_limit', 'Překročení předpokládaného konce'], ['phase_limit', 'Překročení délky fáze'],
  ['working_hours', 'Provoz po pracovní době'], ['expected_overtime', 'Očekávané překročení pracovní doby'],
  ['late_surgeon', 'Pozdní příchod operatéra'], ['late_anesthesiologist', 'Pozdní příchod ARO'],
  ['late_arrival', 'Pozdní příjezd z oddělení'], ['patient_not_ready', 'Nepřipravený pacient'],
  ['emergency_on', 'Aktivace stavu nouze'], ['emergency_off', 'Ukončení stavu nouze'],
  ['room_locked', 'Uzamčení sálu'], ['room_unlocked', 'Odemčení sálu'], ['room_message', 'Nová zpráva na sál'],
  ['other', 'Další provozní upozornění'],
] as const;
export type PushEventKind = typeof PUSH_EVENTS[number][0];
export const PUSH_TONES = [
  { id: 'default', label: 'Výchozí zvuk iPhonu', file: null },
  { id: 'chime', label: 'Jemný zvonek', file: 'medrox-chime.wav' },
  { id: 'double', label: 'Dvojitý tón', file: 'medrox-double.wav' },
  { id: 'signal', label: 'Krátký signál', file: 'medrox-signal.wav' },
] as const;
export type PushTone = typeof PUSH_TONES[number]['id'];
export interface PushRoomRule { roomId: string; phaseIds: string[]; events: PushEventKind[] }
export interface PushPreferences { version: 1; sound: boolean; tone?: PushTone; rules: PushRoomRule[] }
export const EMPTY_PUSH_PREFERENCES: PushPreferences = { version: 1, sound: true, rules: [] };
export const PUSH_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function validatePushPreferences(value: unknown, roomIds?: Set<string>, phaseIds?: Set<string>): PushPreferences {
  const p = value as PushPreferences;
  if (!p || p.version !== 1 || typeof p.sound !== 'boolean' || !Array.isArray(p.rules) || p.rules.length > 200) throw new Error('Neplatné nastavení upozornění.');
  if (p.tone !== undefined && !PUSH_TONES.some(tone => tone.id === p.tone)) throw new Error('Neplatné nastavení upozornění.');
  const seen = new Set<string>();
  const rules = p.rules.map(r => {
    if (!r || typeof r.roomId !== 'string' || !r.roomId || r.roomId.length > 200 || seen.has(r.roomId)
      || (roomIds && !roomIds.has(r.roomId)) || !Array.isArray(r.phaseIds) || r.phaseIds.length > 100
      || !r.phaseIds.every(id => typeof id === 'string' && id.length > 0 && id.length <= 200 && (!phaseIds || phaseIds.has(id)))
      || !Array.isArray(r.events) || r.events.length > PUSH_EVENTS.length
      || !r.events.every(kind => PUSH_EVENTS.some(([key]) => key === kind))) throw new Error('Vyberte platné sály, fáze a události tohoto zařízení.');
    seen.add(r.roomId);
    return { roomId: r.roomId, phaseIds: [...new Set(r.phaseIds)], events: [...new Set(r.events)] };
  });
  return { version: 1, sound: p.sound, ...(p.tone === undefined ? {} : { tone: p.tone }), rules };
}
export interface PushEvent { id: string; hospital_id: string; room_id: string; kind: string; phase_id?: string | null; label: string; room_name: string; created_at: string }
export function matchesPushPreference(p: PushPreferences, event: PushEvent): boolean {
  const rule = p.rules.find(r => r.roomId === event.room_id);
  return !!rule && (event.kind === 'phase' ? !!event.phase_id && rule.phaseIds.includes(event.phase_id) : rule.events.includes(event.kind as PushEventKind));
}
