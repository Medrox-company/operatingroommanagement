'use client';
import React from 'react';
import { useAppLanguage } from '../../contexts/LanguageContext';
import { APP_LANGUAGES, setAppLanguage, type AppLanguage } from '../../lib/i18n/language';
import { tr } from '../../lib/i18n/translate';
import './language-switcher.css';

const names = { cs: 'Čeština', en: 'English', de: 'Deutsch' };
function Flag({ language }: { language: AppLanguage }) {
  return <svg className="app-language-flag" viewBox="0 0 30 30" aria-hidden="true" focusable="false">
    {language === 'cs' ? <>
      <path fill="#fff" d="M0 0h30v30H0z" />
      <path fill="#d7141a" d="M0 15h30v15H0z" />
      <path fill="#11457e" d="M0 0l17 15L0 30z" />
    </> : language === 'en' ? <>
      <path fill="#012169" d="M0 0h30v30H0z" />
      <path stroke="#fff" strokeWidth="6" d="m0 0 30 30M30 0 0 30" />
      <path stroke="#c8102e" strokeWidth="2" d="m0 0 30 30M30 0 0 30" />
      <path stroke="#fff" strokeWidth="9" d="M15 0v30M0 15h30" />
      <path stroke="#c8102e" strokeWidth="5" d="M15 0v30M0 15h30" />
    </> : <>
      <path fill="#151515" d="M0 0h30v10H0z" />
      <path fill="#d00" d="M0 10h30v10H0z" />
      <path fill="#ffce00" d="M0 20h30v10H0z" />
    </>}
  </svg>;
}

export default function LanguageSwitcher({ placement = 'footer' }: { placement?: 'footer' | 'login' }) {
  const language = useAppLanguage();
  return <div className={`app-language-switch app-language-switch--${placement}`} role="group" aria-label={tr('Jazyk aplikace')}>
    {APP_LANGUAGES.map(value => <button className="app-language-button" key={value} type="button" lang={value}
      aria-label={names[value]} title={names[value]} aria-pressed={value === language} onClick={() => setAppLanguage(value)}>
      <Flag language={value} />
    </button>)}
  </div>;
}
