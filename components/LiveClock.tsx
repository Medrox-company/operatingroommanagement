
// i18n-presentation-enabled
import { t, tr } from '../lib/i18n/translate';
import { getAppLocale, getAppLanguage } from '../lib/i18n/language';
import { useAppLanguage } from '../contexts/LanguageContext';
import React, { memo } from 'react';
import { useNowDate } from '../hooks/useSharedClock';

/**
 * LiveClock — samostatná komponenta s vlastním stavem, aby se aktualizace času
 * (každou sekundu) NEpropisovala do re-renderu celého AppContentu ani karet sálů.
 * Zobrazuje aktuální čas (HH:MM:SS) a datum v češtině.
 */
const LiveClock: React.FC<{ appearance?: 'standard' | 'tv' }> = ({ appearance = 'standard' }) => {
  useAppLanguage();
  // Sdílený tik celé aplikace — jeden interval místo vlastního,
  // a na skryté záložce se zastaví úplně.
  const now = useNowDate();

  const time = [now.getHours(), now.getMinutes(), now.getSeconds()]
    .map(value => String(value).padStart(2, '0'))
    .join(':');
  const date = now.toLocaleDateString(getAppLocale(), { weekday: 'short', day: 'numeric', month: 'long' });

  if (appearance === 'tv') {
    return (
      <time role="timer" aria-label={t("Aktuální čas: {0}", tr(time))} aria-live="off" dateTime={now.toISOString()}>
        {tr(time)}
      </time>
    );
  }

  return (
    <div className="module-live-clock hidden md:flex min-w-0 flex-col items-center justify-end leading-none select-none" role="timer" aria-label={t("Aktuální datum a čas: {0}, {1}", tr(date), tr(time))} aria-live="off">
      <span className="app-module-kicker mb-2 whitespace-nowrap opacity-60">
        {tr(date)}
      </span>
      <time className="app-module-title whitespace-nowrap tabular-nums" dateTime={now.toISOString()}>
        {tr(time)}
      </time>
    </div>
  );
};

export default memo(LiveClock);
