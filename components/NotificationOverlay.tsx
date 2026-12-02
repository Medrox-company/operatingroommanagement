'use client';
// i18n-presentation-enabled
import { tr } from '../lib/i18n/translate';
import { useAppLanguage } from '../contexts/LanguageContext';


import React, { useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { useTutorial } from '../contexts/TutorialContext';
import { stepConfirmationDisc } from './StepConfirmationOverlay';
import './mobile/mobile-room-notifications.css';
import {
  X,
  Loader2,
  Stethoscope,
  Activity,
  BedDouble,
  Truck,
  MessageSquare,
  Send,
} from 'lucide-react';

interface NotificationOverlayProps {
  isOpen: boolean;
  onClose: () => void;
  onSendNotification: (type: string, customReason?: string) => Promise<void>;
  roomName: string;
  enhancedHygiene?: boolean;
}

interface CustomReasonFormProps {
  onClose: () => void;
  onSubmit: (reason: string) => Promise<boolean>;
  loading: boolean;
}

const CustomReasonForm: React.FC<CustomReasonFormProps> = ({ onClose, onSubmit, loading }) => {
  const [reason, setReason] = useState('');

  const handleSubmit = async () => {
    if (reason.trim()) {
      if (await onSubmit(reason.trim())) setReason('');
    }
  };

  return (
    <div className="room-notification-reason room-notification-safe absolute inset-0 flex flex-col overflow-y-auto">
      <div className="mx-auto my-auto w-full max-w-md shrink-0">
        <h3 className="msc-title mb-2 text-2xl font-medium tracking-tight">{tr("Zadejte důvod")}</h3>
        <p className="step-confirm-muted mb-6 text-sm">{tr("Popište důvod notifikace pro management")}</p>
        <textarea
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          aria-label={tr("Zadejte důvod")}
          placeholder={tr("Napište důvod notifikace...")}
          className="mb-6 w-full resize-none rounded-2xl border border-[var(--dialog-line)] bg-[var(--dialog-field)] px-5 py-4 text-lg placeholder:text-[var(--dialog-muted)]"
          rows={4}
          autoFocus
        />
        <div className="msc-actions room-notification-form-actions">
          <button
            type="button"
            onClick={onClose}
            className="msc-box msc-box--cancel room-notification-form-action"
          >
            <span className="msc-box-icon" aria-hidden="true"><X /></span>
            <span className="msc-box-label">{tr("Zrušit")}</span>
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={!reason.trim() || loading}
            className="msc-box msc-box--confirm room-notification-form-action disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span className="msc-box-icon" aria-hidden="true">{loading ? <Loader2 /> : <Send />}</span>
            <span className="msc-box-label">{tr("Odeslat")}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

const NOTIFICATION_TYPES = [
  {
    id: 'notify_late_surgeon',
    label: 'Pozdní \npříchod \noperatéra',
    color: '#ef4444',
    Icon: Stethoscope,
  },
  {
    id: 'notify_late_anesthesiologist',
    label: 'Pozdní \npříchod \nARO',
    color: '#f97316',
    Icon: Activity,
  },
  {
    id: 'notify_patient_not_ready',
    label: 'Nepřipravený\npacient',
    color: '#eab308',
    Icon: BedDouble,
  },
  {
    id: 'notify_late_arrival',
    label: 'Pozdní \npříjezd z oddělení',
    color: '#3b82f6',
    Icon: Truck,
  },
  {
    id: 'notify_other',
    label: 'Jiný důvod',
    color: '#a855f7',
    Icon: MessageSquare,
  },
].map(notification => {
  const rgb = Number.parseInt(notification.color.slice(1), 16);
  return { ...notification, disc: stepConfirmationDisc(rgb >>> 16, (rgb >>> 8) & 255, rgb & 255) };
});

export default function NotificationOverlay({
  isOpen,
  onClose,
  onSendNotification,
  roomName,
  enhancedHygiene,
}: NotificationOverlayProps) {
  useAppLanguage();
  const { isTutorial } = useTutorial();
  const [loading, setLoading] = useState<string | null>(null);
  const [customReasonOpen, setCustomReasonOpen] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const opener = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleBack = (event: Event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (customReasonOpen) setCustomReasonOpen(false);
      else onClose();
    };
    window.addEventListener('nativeBackButton', handleBack, { capture: true });
    return () => window.removeEventListener('nativeBackButton', handleBack, { capture: true });
  }, [isOpen, customReasonOpen, onClose]);

  const handleSendNotification = async (typeId: string) => {
    setSendError(null);
    if (typeId === 'notify_other') {
      setCustomReasonOpen(true);
    } else {
      setLoading(typeId);
      try {
        await onSendNotification(typeId);
        onClose();
      } catch (error) {
        setSendError(error instanceof Error ? error.message : 'E-mailové odeslání nebylo potvrzeno.');
      } finally {
        setLoading(null);
      }
    }
  };

  const screen = (
    <Dialog.Content
      className="room-notifications-screen fixed inset-0 z-[300] overflow-hidden m-dark"
      data-hygiene={enhancedHygiene || undefined}
      data-tour="notification-panel"
      aria-describedby={undefined}
      onOpenAutoFocus={() => {
        opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      }}
      onCloseAutoFocus={(event) => {
        event.preventDefault();
        opener.current?.focus();
      }}
      onEscapeKeyDown={(event) => {
        if (customReasonOpen) {
          event.preventDefault();
          setCustomReasonOpen(false);
        }
      }}
    >
      <Dialog.Title className="sr-only">
        {tr(customReasonOpen ? 'Zadejte důvod' : 'Poslat notifikaci')}
      </Dialog.Title>
      {tr(isOpen && sendError && (
        <div role="alert" className="absolute left-1/2 top-[max(1rem,var(--safe-top))] z-30 w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 rounded-2xl border border-red-400/30 bg-[#17233F] p-4 text-sm text-white">
          <p>{tr(sendError)}</p>
          <button type="button" onClick={() => setSendError(null)} className="mt-2 text-xs underline">{tr("Zavřít upozornění")}</button>
        </div>
      ))}
      {!customReasonOpen && (
        <>
          <div className="room-notifications absolute inset-0 overflow-y-auto md:hidden">
            <div className="room-notifications-mobile-content">
              <button
                type="button"
                onClick={onClose}
                aria-label={tr("Zpět do detailu sálu")}
                className="notification-overlay-close absolute right-4 top-4 grid size-11 place-items-center rounded-xl border border-white/15 bg-white/5 text-white/75"
              >
                <X className="size-5" aria-hidden="true" />
              </button>
              <header className="room-notifications-mobile-title">
                <p className="msc-kicker">{tr("Poslat notifikaci")}</p>
                <h2 className="msc-title text-balance">{tr(roomName)}</h2>
              </header>

              <div className="msc-actions room-notifications-mobile-actions">
                {NOTIFICATION_TYPES.map(({ id, label, Icon, color }) => {
                  const isLoading = loading === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => handleSendNotification(id)}
                      disabled={loading !== null}
                      aria-busy={isLoading || undefined}
                      className="msc-box disabled:opacity-50"
                      style={{ '--msc-tint': color } as React.CSSProperties}
                    >
                      <span className="msc-box-icon" aria-hidden="true">
                        {isLoading ? <Loader2 /> : <Icon />}
                      </span>
                      <span className="msc-box-label text-balance">{tr(label.replace(/\s+/g, ' '))}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="notification-overlay-desktop room-notification-safe absolute inset-0 hidden flex-col overflow-y-auto md:flex">
            <button
              type="button"
              onClick={onClose}
              aria-label={tr("Zavřít")}
              className="notification-overlay-close notification-overlay-close--desktop absolute z-20 flex items-center justify-center rounded-2xl border border-white/10 bg-white/5 p-2 opacity-70 backdrop-blur-md transition-all hover:bg-white/10 hover:opacity-100 focus:outline-none focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-[#FBBF24]/60 focus-visible:ring-offset-2 focus-visible:ring-offset-black"
            >
              <X className="w-4 h-4 sm:w-5 sm:h-5 md:w-6 md:h-6 lg:w-8 lg:h-8 text-white/70" aria-hidden="true" />
            </button>

            <div className="notification-overlay-content my-auto flex w-full shrink-0 flex-col items-center">
              <header className="notification-overlay-title text-center">
                <p className="notification-overlay-kicker">
                  {tr("Poslat notifikaci")}
                </p>
                <h2 className="notification-overlay-heading text-balance">
                  {tr(roomName)}
                </h2>
              </header>

              {[NOTIFICATION_TYPES.slice(0, 3), NOTIFICATION_TYPES.slice(3)].map(row => (
                <div key={row[0].id} className="notification-overlay-row flex items-center justify-center">
                  {row.map(({ id, label, Icon, color, disc }) => {
                    const isLoading = loading === id;
                    const translatedLabel = tr(label).replace(/\s+/g, ' ');
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => handleSendNotification(id)}
                        disabled={loading !== null}
                        aria-busy={isLoading || undefined}
                        aria-label={translatedLabel}
                        className="notification-overlay-circle step-confirm-action-disc relative flex flex-col items-center justify-center rounded-full text-center disabled:opacity-50"
                        style={{
                          '--confirm-color': color,
                          backgroundImage: disc.fill,
                          boxShadow: disc.rim,
                        } as React.CSSProperties}
                      >
                        <span
                          className="notification-overlay-disc-hover pointer-events-none absolute inset-0 rounded-full"
                          style={{ backgroundImage: disc.hover }}
                          aria-hidden="true"
                        />
                        {isLoading ? (
                          <Loader2 className="notification-overlay-icon" strokeWidth={1.5} aria-hidden="true" />
                        ) : (
                          <Icon className="notification-overlay-icon" strokeWidth={1.5} aria-hidden="true" />
                        )}
                        <span className="notification-overlay-label text-balance">
                          {translatedLabel}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {customReasonOpen && <CustomReasonForm
        onClose={() => setCustomReasonOpen(false)}
        onSubmit={async (reason) => {
          setSendError(null);
          setLoading('notify_other');
          try {
            await onSendNotification('notify_other', reason);
            setCustomReasonOpen(false);
            onClose();
            return true;
          } catch (error) {
            setSendError(error instanceof Error ? error.message : 'E-mailové odeslání nebylo potvrzeno.');
            return false;
          } finally {
            setLoading(null);
          }
        }}
        loading={loading === 'notify_other'}
      />}
    </Dialog.Content>
  );

  return (
    <Dialog.Root modal={!isTutorial} open={isOpen} onOpenChange={open => { if (!open) onClose(); }}>
      {isTutorial ? screen : <Dialog.Portal>{screen}</Dialog.Portal>}
    </Dialog.Root>
  );
}
