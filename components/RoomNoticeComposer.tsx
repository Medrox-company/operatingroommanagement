'use client';
// i18n-presentation-enabled
import { tr } from '../lib/i18n/translate';
import { useAppLanguage } from '../contexts/LanguageContext';


import React, { useId, useState } from 'react';
import { motion } from 'framer-motion';
import { Megaphone, X, Send, Loader2, Check } from 'lucide-react';
import { OperatingRoom } from '../types';
import './mobile/mobile-notice-composer.css';

interface Props {
  rooms: OperatingRoom[];
  targetRoomId?: string;
  onClose: () => void;
  onSend: (roomIds: string[], message: string) => Promise<void> | void;
}

const RoomNoticeComposer: React.FC<Props> = ({ rooms, targetRoomId, onClose, onSend }) => {
  useAppLanguage();
  const sorted = [...rooms].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const singleRoom = targetRoomId !== undefined;
  const targetRoom = singleRoom ? rooms.find(room => room.id === targetRoomId) : undefined;
  // A room-specific message can never inherit the bulk recipient selection.
  const recipientIds = singleRoom ? (targetRoom ? [targetRoom.id] : []) : [...selected];
  const messageId = useId();
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);

  const allSelected = sorted.length > 0 && selected.size === sorted.length;
  const canSend = recipientIds.length > 0 && message.trim().length > 0 && !sending;

  const toggleRoom = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    setSelected((prev) => (prev.size === sorted.length ? new Set() : new Set(sorted.map((r) => r.id))));
  };

  const handleSend = async () => {
    if (!canSend) return;
    setSending(true);
    try {
      await onSend(recipientIds, message.trim());
      onClose();
    } finally {
      setSending(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="room-notice-backdrop app-dialog-backdrop fixed inset-0 z-[200] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 16 }}
        onClick={(e) => e.stopPropagation()}
        className="room-notice-dialog app-dialog-surface relative max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-lg p-6 overflow-y-auto"
      >
        {/* Header */}
        <div className="relative flex items-start justify-between gap-3 mb-5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="room-notice-icon grid size-11 shrink-0 place-items-center rounded-xl" aria-hidden>
              <Megaphone className="size-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-lg font-bold text-white truncate">{tr("Zpráva na sál")}</h2>
              <p className="text-xs text-white/60 mt-0.5 break-words">{tr(singleRoom ? targetRoom?.name || 'Sál již není dostupný' : 'Zobrazí se jako popup v detailu vybraných sálů')}</p>
            </div>
          </div>
          <button onClick={onClose} aria-label={tr("Zavřít zprávu")} className="app-dialog-close p-2 rounded-lg transition-colors shrink-0">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="relative space-y-4">
          {/* Výběr sálů (více možností) */}
          {tr(!singleRoom && <div>
            <div className="flex items-center justify-between mb-1.5">
              <span id={`${messageId}-rooms`} className="text-xs font-semibold uppercase tracking-wider text-[var(--dialog-muted)]">
                {tr("Operační sály ")}{tr(selected.size > 0 && <span className="text-[var(--dialog-accent-ink)]">· {tr(selected.size)}</span>)}
              </span>
              <button
                type="button"
                onClick={toggleAll}
                className="room-notice-select-all text-xs font-semibold"
              >
                {tr(allSelected ? 'Zrušit výběr' : 'Vybrat vše')}
              </button>
            </div>
            <div role="group" aria-labelledby={`${messageId}-rooms`} className="grid grid-cols-2 gap-2 p-0.5">
              {tr(sorted.map((r) => {
                const on = selected.has(r.id);
                return (
                  <button
                    key={r.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggleRoom(r.id)}
                    className="room-notice-room app-dialog-choice flex min-h-11 min-w-0 items-center gap-2 rounded-lg border px-3 py-2 text-left transition-colors"
                  >
                    <span className="room-notice-check grid size-4 shrink-0 place-items-center rounded-sm" aria-hidden>
                      {on && <Check className="size-3" strokeWidth={2.5} />}
                    </span>
                    <span className="min-w-0 text-sm font-medium leading-tight [overflow-wrap:anywhere]">{r.name}</span>
                  </button>
                );
              }))}
            </div>
          </div>)}

          {/* Zpráva */}
          <div>
            <label htmlFor={messageId} className="block text-xs font-semibold uppercase tracking-wider text-white/50 mb-1.5">{tr("Zpráva")}</label>
            <textarea
              id={messageId}
              autoFocus={singleRoom}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={4}
              maxLength={500}
              placeholder={tr("Napište informační zprávu pro daný sál…")}
              className="room-notice-message w-full resize-none rounded-lg border px-3 py-2.5 leading-relaxed transition-colors"
            />
            <div className="mt-1 text-right text-[10px] text-white/30 tabular-nums">{tr(message.length)}/500</div>
          </div>
        </div>

        {/* Patička */}
        <div className="relative mt-5 flex justify-end gap-2.5">
          <button
            onClick={onClose}
            className="room-notice-action room-notice-cancel rounded-lg border px-4 py-2.5 text-sm font-semibold transition-colors"
          >
            {tr("Zrušit")}</button>
          <button
            onClick={handleSend}
            disabled={!canSend}
            className="room-notice-action app-dialog-primary flex items-center gap-2 rounded-lg border px-5 py-2.5 text-sm font-semibold transition-colors"
          >
            {tr(sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />)}
            {tr("Odeslat")}</button>
        </div>
      </motion.div>
    </motion.div>
  );
};

export default RoomNoticeComposer;
