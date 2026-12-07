
// i18n-presentation-enabled
import { tr } from '../lib/i18n/translate';
import { getAppLocale, getAppLanguage } from '../lib/i18n/language';
import { useAppLanguage } from '../contexts/LanguageContext';
import React, { useEffect, useState } from 'react';
import './login-orbit.css';
import LanguageSwitcher from './i18n/LanguageSwitcher';
import './mobile/mobile-login-wheel.css';
import './login-entry.css';
import LoginEntryLogo from './LoginEntryLogo';
import * as HospitalMenu from '@radix-ui/react-dropdown-menu';
import { useAuth } from '../contexts/AuthContext';
import NativeGoogleAuthOverlay from './NativeGoogleAuthOverlay';
import {
  hasPendingNativeGoogleCallback,
  isNativeGoogleAuthPlatform,
  NATIVE_GOOGLE_CALLBACK_EVENT,
  resolveNativeGoogleHospitalId,
} from '../lib/auth/native-google-client';
import {
  consumeNativeHospitalSsoCallback,
  finishNativeHospitalSso,
  isNativeHospitalSsoPlatform,
  NATIVE_HOSPITAL_SSO_CALLBACK_EVENT,
  startNativeHospitalSso,
} from '../lib/auth/native-hospital-sso';
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BriefcaseBusiness,
  Building2,
  ChevronDown,
  Check,
  ClipboardList,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Shield,
  Stethoscope,
  type LucideIcon,
} from 'lucide-react';

interface LoginPageProps {
  onLoginSuccess?: () => void;
}

type QuickRoleId = 'admin' | 'aro' | 'cos' | 'management' | 'primar';
interface LoginHospital {
  id: string;
  hospital_name: string;
  hospital_short_name: string | null;
  hospital_sso_enabled?: boolean;
}

const HOSPITAL_SSO_ERROR = 'Přihlášení se nezdařilo.';
const HOSPITAL_SSO_DENIED = 'Tento účet nemá přístup do aplikace.';

/**
 * Role nabízené na přihlašovací stránce.
 *
 * Hesla tu schválně nejsou. Dřív se odsud přihlašovalo jedním kliknutím
 * s heslem zapsaným v kódu, jenže ten kód si stáhne každý návštěvník stránky.
 * Navíc má od scripts/22 každá role v každé nemocnici vlastní heslo, takže
 * jedna zapsaná hodnota už ani nemůže platit.
 *
 * Kliknutí na roli proto určí přihlašovací účet a vyžádá heslo.
 *
 * Superadministrátor tu není vůbec — přihlašuje se přes Google
 * s dvoufázovým ověřením.
 */
const QUICK_ROLES: Array<{
  id: QuickRoleId;
  label: string;
  email: string;
  icon: LucideIcon;
  tone: string;
}> = [
  { id: 'admin', label: 'Administrátor', email: 'admin@nemocnice.cz', icon: Shield, tone: '#D99C35' },
  { id: 'aro', label: 'ARO', email: 'aro@nemocnice.cz', icon: Activity, tone: '#24A8C8' },
  { id: 'cos', label: 'COS', email: 'cos@nemocnice.cz', icon: Stethoscope, tone: '#2AAE82' },
  { id: 'management', label: 'Management', email: 'management@nemocnice.cz', icon: BriefcaseBusiness, tone: '#8B7AD8' },
  { id: 'primar', label: 'Primariát', email: 'primar@nemocnice.cz', icon: ClipboardList, tone: '#C76F9B' },
];

const GoogleMark: React.FC<{ className?: string }> = ({ className }) => { useAppLanguage(); return (
  <svg viewBox="0 0 48 48" className={className} aria-hidden focusable="false">
    <path fill="currentColor" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <path fill="currentColor" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
    <path fill="currentColor" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
    <path fill="currentColor" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </svg>
); };

const LoginPage: React.FC<LoginPageProps> = ({ onLoginSuccess }) => {
  useAppLanguage();
  const { login } = useAuth();
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hospitals, setHospitals] = useState<LoginHospital[]>([]);
  // The server and the browser must start with the same value. Reading
  // localStorage here leaves the server-rendered role buttons disabled while
  // the first browser render expects them to be enabled, so React cannot
  // safely hydrate their `disabled` attribute. The hospital-loading effect
  // below restores the persisted value after mount.
  const [selectedHospitalId, setSelectedHospitalId] = useState('');
  const [hospitalsLoading, setHospitalsLoading] = useState(true);
  const [googleEnabled, setGoogleEnabled] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [nativeGoogleOpen, setNativeGoogleOpen] = useState(false);
  const [selectedRole, setSelectedRole] = useState<QuickRoleId | null>(null);
  const [hospitalSsoLaunching, setHospitalSsoLaunching] = useState(false);
  const [hospitalSsoCompleting, setHospitalSsoCompleting] = useState(false);
  const hospitalSsoEnabled = hospitals.some(hospital =>
    hospital.id === selectedHospitalId && hospital.hospital_sso_enabled === true
  );
  const hospitalSsoBusy = hospitalSsoLaunching || hospitalSsoCompleting;

  /** Údaje právě vybrané role — používá je rozbalený řádek s heslem. */
  const activeRole = QUICK_ROLES.find(role => role.id === selectedRole) ?? null;

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const page = document.querySelector<HTMLElement>('.mobile-login-wheel-page');
    if (!page) return;

    // Mobile keyboards can shrink only the visual viewport, leaving dvh unchanged.
    // Resize this login shell, not the document or the desktop layout. Preserve zoom.
    const syncViewport = () => {
      if (viewport.scale !== 1) return;
      page.style.setProperty('--login-viewport-height', `${viewport.height}px`);
      page.style.setProperty('--login-viewport-top', `${viewport.offsetTop}px`);
    };
    syncViewport();
    viewport.addEventListener('resize', syncViewport);
    viewport.addEventListener('scroll', syncViewport);
    return () => {
      viewport.removeEventListener('resize', syncViewport);
      viewport.removeEventListener('scroll', syncViewport);
      page.style.removeProperty('--login-viewport-height');
      page.style.removeProperty('--login-viewport-top');
    };
  }, []);

  useEffect(() => {

    // A system-browser callback can cold-start the WebView. In that case the
    // callback was persisted by mobile/main.tsx before React mounted.
    if (!isNativeGoogleAuthPlatform()) return;

    const resumeNativeGoogle = () => setNativeGoogleOpen(true);
    window.addEventListener(NATIVE_GOOGLE_CALLBACK_EVENT, resumeNativeGoogle);
    // Subscribe before checking storage so a callback arriving between these
    // two operations cannot be missed during an iOS cold start.
    if (hasPendingNativeGoogleCallback()) resumeNativeGoogle();
    return () => window.removeEventListener(NATIVE_GOOGLE_CALLBACK_EVENT, resumeNativeGoogle);
  }, []);

  useEffect(() => {
    if (!isNativeHospitalSsoPlatform()) {
      const restoreButton = (event: PageTransitionEvent) => {
        if (event.persisted) setHospitalSsoLaunching(false);
      };
      window.addEventListener('pageshow', restoreButton);
      return () => window.removeEventListener('pageshow', restoreButton);
    }

    const resumeHospitalSso = async () => {
      const callback = consumeNativeHospitalSsoCallback();
      if (!callback) return;
      setSelectedHospitalId(callback.attempt.hospitalId);
      setError(null);
      setHospitalSsoCompleting(true);
      const result = await finishNativeHospitalSso(callback);
      if (result === 'success') {
        window.location.reload();
        return;
      }
      setError(result === 'denied' ? HOSPITAL_SSO_DENIED : HOSPITAL_SSO_ERROR);
      setHospitalSsoCompleting(false);
    };

    window.addEventListener(NATIVE_HOSPITAL_SSO_CALLBACK_EVENT, resumeHospitalSso);
    void resumeHospitalSso();
    return () => window.removeEventListener(NATIVE_HOSPITAL_SSO_CALLBACK_EVENT, resumeHospitalSso);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch('/api/auth/google/config', { cache: 'no-store' });
        const json = await response.json().catch(() => ({}));
        if (!cancelled) setGoogleEnabled(json?.enabled === true);
      } catch {
        // Když se konfigurace nenačte, tlačítko se prostě nenabídne.
      }
    })();
    return () => { cancelled = true; };
  }, []);

  /**
   * Přesměruje na Google. Zbytek (dvoufázové ověření, vystavení session)
   * dořeší návratová stránka /prihlaseni/spravce.
   */
  const handleGoogleLogin = async () => {
    setError(null);
    if (!selectedHospitalId) {
      setError('Vyberte zdravotnické zařízení');
      return;
    }

    // Keep the existing web redirect flow exactly as-is. Only Capacitor iOS
    // opens the provider in the system browser and finishes in the overlay.
    if (isNativeGoogleAuthPlatform()) {
      setNativeGoogleOpen(true);
      return;
    }

    setGoogleLoading(true);
    try {
      const { getGoogleAuthClient, getGoogleRedirectUrl } = await import('../lib/auth/google-client');
      const supabase = getGoogleAuthClient();
      if (!supabase) {
        setError('Přihlášení přes Google není dostupné.');
        setGoogleLoading(false);
        return;
      }

      // Návratová stránka běží mimo tento komponent, zařízení jí předáme takhle.
      localStorage.setItem('orm-active-hospital', selectedHospitalId);

      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: getGoogleRedirectUrl(),
          queryParams: { prompt: 'select_account' },
        },
      });

      if (oauthError) {
        setError('Přesměrování na Google se nezdařilo.');
        setGoogleLoading(false);
      }
      // Při úspěchu prohlížeč odchází na Google, stav už se nemění.
    } catch {
      setError('Přihlášení přes Google není dostupné.');
      setGoogleLoading(false);
    }
  };

  const handleHospitalSso = async () => {
    if (!hospitalSsoEnabled || hospitalSsoBusy || isLoading || googleLoading) return;
    setError(null);
    setHospitalSsoLaunching(true);
    try {
      if (isNativeHospitalSsoPlatform()) {
        await startNativeHospitalSso(selectedHospitalId);
        setHospitalSsoLaunching(false);
      } else {
        const query = new URLSearchParams({ hospitalId: selectedHospitalId });
        window.location.assign(`/api/auth/hospital-sso/start?${query}`);
      }
    } catch {
      setError(HOSPITAL_SSO_ERROR);
      setHospitalSsoLaunching(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    const loginUrl = new URL(window.location.href);
    const ssoStatus = loginUrl.searchParams.get('hospitalSso');
    const returnedFromSso = ssoStatus === 'failed' || ssoStatus === 'denied';
    const callbackHospitalId = returnedFromSso ? loginUrl.searchParams.get('hospitalId') : null;

    void (async () => {
      try {
        const response = await fetch('/api/hospitals', { cache: 'no-store' });
        const json = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(json.error || 'Nemocnice nelze načíst');

        const next = Array.isArray(json.hospitals) ? json.hospitals as LoginHospital[] : [];
        if (cancelled) return;

        setHospitals(next);
        // Storage access can be blocked by browser privacy settings. The
        // resolver handles that case and keeps the successfully loaded
        // hospital list usable instead of turning it into a login error.
        const stored = resolveNativeGoogleHospitalId('');
        const primaryHospital = next.find(item =>
          item.hospital_short_name?.trim().toLocaleLowerCase(getAppLocale()) === 'knl'
          || item.hospital_name.toLocaleLowerCase(getAppLocale()).includes('krajská nemocnice liberec')
        );
        setSelectedHospitalId(current =>
          (next.some(item => item.id === callbackHospitalId) ? callbackHospitalId! : '')
          || (next.some(item => item.id === current) ? current : '')
          || (next.some(item => item.id === stored) ? stored! : '')
          || primaryHospital?.id
          || next[0]?.id
          || ''
        );
      } catch (cause) {
        if (!cancelled) setError(cause instanceof Error ? cause.message : 'Nemocnice nelze načíst');
      } finally {
        if (!cancelled) {
          setHospitalsLoading(false);
          if (returnedFromSso) {
            loginUrl.searchParams.delete('hospitalSso');
            loginUrl.searchParams.delete('hospitalId');
            window.history.replaceState(window.history.state, '', loginUrl);
            setError(ssoStatus === 'denied' ? HOSPITAL_SSO_DENIED : HOSPITAL_SSO_ERROR);
          }
        }
      }
    })();

    return () => { cancelled = true; };
  }, []);

  const submitCredentials = async (mail: string, pwd: string) => {
    setError(null);
    if (!selectedHospitalId) {
      setError('Vyberte zdravotnické zařízení');
      return false;
    }

    setIsLoading(true);
    const result = await login(mail, pwd, selectedHospitalId);
    setIsLoading(false);

    if (result.success) {
      onLoginSuccess?.();
    } else {
      setError(result.error || 'Přihlášení se nezdařilo');
    }

    return result.success;
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!activeRole || !password || isLoading || hospitalSsoBusy) return;
    void submitCredentials(activeRole.email, password);
  };

  /** Návrat k výběru role — z tlačítka, z klávesy Escape i opětovným klikem na dlaždici. */
  const resetQuickRole = () => {
    setSelectedRole(null);
    setPassword('');
    setShowPassword(false);
    setError(null);
  };

  /**
   * Výběr role určí přihlašovací účet a zpřístupní pouze pole hesla.
   * Heslo se liší podle zvoleného zařízení, takže ho nelze předvyplnit.
   */
  const handleRoleSelect = (roleId: QuickRoleId, passwordFieldId = 'mobile-role-password') => {
    const role = QUICK_ROLES.find(item => item.id === roleId);
    if (!role) return;

    setError(null);
    setPassword('');
    setShowPassword(false);
    setSelectedRole(roleId);

    window.setTimeout(() => {
      const field = document.getElementById(passwordFieldId);
      (field as HTMLInputElement | null)?.focus();
    }, 60);
  };

  const returnToEntryRoles = () => {
    const roleId = selectedRole;
    resetQuickRole();
    if (roleId) window.setTimeout(() => document.getElementById(`entry-role-${roleId}`)?.focus(), 0);
  };

  const renderGoogleButton = (variant: 'mobile' | 'desktop') => {
    if (!googleEnabled) return null;

    const base = variant === 'mobile'
      ? 'mobile-login-google flex h-[54px] w-full items-center justify-center gap-2.5 rounded-full text-[14px] font-extrabold'
      : 'entry-google';

    return (
      <button
        type="button"
        onClick={() => void handleGoogleLogin()}
        disabled={googleLoading || isLoading || hospitalSsoBusy || !selectedHospitalId}
        className={`${base} disabled:cursor-not-allowed disabled:opacity-45`}
      >
        {tr(googleLoading
          ? <Loader2 className="h-4 w-4 animate-spin" />
          : <GoogleMark className="h-[18px] w-[18px]" />)}
        <span>{tr('Přihlášení superadministrátora')}</span>
      </button>
    );
  };

  const renderHospitalSsoButton = (variant: 'mobile' | 'desktop') => {
    if (!hospitalSsoEnabled) return null;

    const base = variant === 'mobile'
      ? 'mobile-login-sso flex w-full items-center justify-center'
      : 'entry-sso';

    return (
      <button
        type="button"
        onClick={() => void handleHospitalSso()}
        disabled={hospitalSsoBusy || isLoading || googleLoading || nativeGoogleOpen}
        aria-busy={hospitalSsoBusy}
        className={`${base} disabled:opacity-45`}
      >
        {hospitalSsoBusy
          ? <Loader2 className="animate-spin" aria-hidden="true" />
          : <Building2 strokeWidth={1.6} aria-hidden="true" />}
        <span>{tr('Přihlásit se účtem nemocnice')}</span>
      </button>
    );
  };

  const renderHospitalPicker = (id: string, className: string) => {
    const selectedHospital = hospitals.find(hospital => hospital.id === selectedHospitalId);
    return (
      <HospitalMenu.Root>
        <HospitalMenu.Trigger asChild>
          <button id={id} type="button" aria-describedby={`${id}-value`} disabled={hospitalsLoading || hospitalSsoBusy || hospitals.length === 0}
            className={`login-hospital-trigger ${className}`}>
            <Building2 aria-hidden="true" className="login-hospital-leading" strokeWidth={1.6} />
            <span id={`${id}-value`}>{hospitalsLoading ? tr('Načítání zařízení…') : selectedHospital?.hospital_name || tr('Žádné zařízení není dostupné')}</span>
            {tr(hospitalsLoading ? <Loader2 aria-hidden="true" className="animate-spin" /> : <ChevronDown aria-hidden="true" />)}
          </button>
        </HospitalMenu.Trigger>
        <HospitalMenu.Portal>
          <HospitalMenu.Content className="login-hospital-menu" data-entry-menu={id === 'desktop-role-hospital' || undefined} align="start" sideOffset={8} collisionPadding={16} aria-label={tr("Zdravotnické zařízení")}>
            <HospitalMenu.Label className="login-hospital-menu-title">{tr("Vyberte zdravotnické zařízení")}</HospitalMenu.Label>
            <HospitalMenu.RadioGroup value={selectedHospitalId} onValueChange={value => { setSelectedHospitalId(value); setError(null); }} data-picker-id={id}>
              {hospitals.map(hospital => (
                <HospitalMenu.RadioItem key={hospital.id} value={hospital.id} className="login-hospital-option" textValue={hospital.hospital_name}>
                  <Building2 aria-hidden="true" size={20} strokeWidth={1.5} />
                  <span>{hospital.hospital_name}{hospital.hospital_short_name && <small>{hospital.hospital_short_name}</small>}</span>
                  <HospitalMenu.ItemIndicator><Check size={18} aria-hidden="true" /></HospitalMenu.ItemIndicator>
                </HospitalMenu.RadioItem>
              ))}
            </HospitalMenu.RadioGroup>
          </HospitalMenu.Content>
        </HospitalMenu.Portal>
      </HospitalMenu.Root>
    );
  };

  return (
    <>
    <NativeGoogleAuthOverlay
      open={nativeGoogleOpen}
      hospitalId={selectedHospitalId}
      onClose={() => setNativeGoogleOpen(false)}
      onAuthenticated={() => {
        setGoogleLoading(true);
        // /api/auth/google issued the HttpOnly application cookie. Reloading
        // lets AuthProvider bootstrap from /api/auth/me without exposing it.
        window.location.reload();
      }}
    />
    <div className="login-orbit mobile-login-page mobile-login-wheel-page relative min-h-[100dvh] w-full overflow-x-hidden md:hidden" data-role-selected={selectedRole ? 'true' : undefined}>
      <div aria-hidden className="login-aurora-flow mobile-login-aurora pointer-events-none fixed" />
      <div aria-hidden className="login-aurora-vignette mobile-login-vignette pointer-events-none fixed inset-0" />

      {tr(selectedRole && (
        <button
          type="button"
          onClick={resetQuickRole}
          className="mobile-login-theme-toggle fixed left-5 z-30 inline-flex h-11 items-center gap-2 rounded-2xl px-3.5 text-[10px] font-extrabold uppercase tracking-[0.16em]"
          style={{ top: 'max(18px, env(safe-area-inset-top))' }}
        >
          <ArrowLeft className="h-4 w-4" />
          {tr("Zpět")}</button>
      ))}

      <main className="mobile-login-main relative z-10 mx-auto flex min-h-[100dvh] w-full max-w-[460px] flex-col">
        <header className="mobile-login-header">
          <h1 className="mobile-login-brand" aria-label={tr("Operating Room")}>
            <span className="mobile-login-brand-mark" aria-hidden="true" />
            <span className="mobile-login-brand-copy">{tr("Operating")}<br />{tr("Room")}</span>
          </h1>
        </header>

        <section className="mobile-login-content">
          {tr(error && (
            <div role="alert" className="mobile-login-error mb-5 flex items-start gap-2.5 rounded-2xl px-4 py-3.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="text-[12px] font-semibold leading-snug">{tr(error)}</span>
            </div>
          ))}

          {selectedRole && (
            <form onSubmit={handleSubmit} className="mobile-login-password-panel space-y-4">
              <div className="mobile-login-selected-role">
                <span className="login-role-icon" aria-hidden="true">
                  {tr(activeRole && <activeRole.icon className="h-6 w-6" strokeWidth={2} />)}
                </span>
                <div className="min-w-0">
                  <p className="mobile-login-label">{tr("Přihlášení jako")}</p>
                  <p className="mobile-login-selected-title">{tr(activeRole?.label)}</p>
                  <p className="mobile-login-selected-hospital">{hospitals.find(hospital => hospital.id === selectedHospitalId)?.hospital_name}</p>
                </div>
              </div>
              <div>
                <label htmlFor="mobile-role-password" className="mobile-login-label mb-2.5 block">{tr("Heslo")}</label>
                <div className="relative">
                  <Lock className="mobile-login-field-icon pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2" strokeWidth={1.8} />
                  <input
                    id="mobile-role-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={event => setPassword(event.target.value)}
                    placeholder={tr("Zadejte heslo")}
                    required
                    className="mobile-login-field h-[58px] w-full rounded-[17px] pl-12 pr-12 text-[15px] font-semibold"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(value => !value)}
                    className="mobile-login-field-icon mobile-login-password-toggle absolute right-1.5 top-1/2 -translate-y-1/2"
                    aria-label={tr(showPassword ? 'Skrýt heslo' : 'Zobrazit heslo')}
                  >
                    {tr(showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />)}
                  </button>
                </div>
              </div>
              <button
                type="submit"
                disabled={isLoading || !password || !selectedHospitalId}
                className="mobile-login-submit flex h-[58px] w-full items-center justify-center gap-2 rounded-full text-[16px] font-extrabold disabled:cursor-not-allowed disabled:opacity-50"
              >
                {tr(isLoading ? <><Loader2 className="h-5 w-5 animate-spin" />{tr(" Přihlašování…")}</> : 'Přihlásit se')}
              </button>
            </form>
          )}

          {tr(!selectedRole && (
            <div className="mobile-login-roles-section" role="group" aria-label={tr("Vyberte svou roli")}>
              <div className="mobile-login-role-wheel">
                <img className="mobile-login-wheel-art" src="/images/mobile-login-role-wheel.webp" width="960" height="960" alt="" aria-hidden="true" decoding="async" />
                <span className="mobile-login-wheel-light" aria-hidden="true">
                  <svg className="mobile-login-wheel-light-art" viewBox="0 0 960 960" width="960" height="960" focusable="false">
                    <defs>
                      <radialGradient id="mobile-login-wheel-outer-gradient" gradientUnits="userSpaceOnUse" cx="480" cy="480" r="679">
                        <stop offset=".47" stopColor="white" stopOpacity="0" />
                        <stop offset=".58" stopColor="white" />
                      </radialGradient>
                      <mask id="mobile-login-wheel-outer-mask" maskUnits="userSpaceOnUse" maskContentUnits="userSpaceOnUse" x="0" y="0" width="960" height="960">
                        <rect width="960" height="960" fill="url(#mobile-login-wheel-outer-gradient)" />
                      </mask>
                      <linearGradient id="mobile-login-wheel-sweep-gradient" gradientUnits="userSpaceOnUse" x1="480" y1="0" x2="960" y2="480">
                        <stop offset="0" stopColor="white" stopOpacity="0" />
                        <stop offset=".3" stopColor="white" stopOpacity=".15" />
                        <stop offset=".72" stopColor="white" />
                        <stop offset=".84" stopColor="white" />
                        <stop offset="1" stopColor="white" stopOpacity="0" />
                      </linearGradient>
                      <mask id="mobile-login-wheel-sweep-mask" maskUnits="userSpaceOnUse" maskContentUnits="userSpaceOnUse" x="0" y="0" width="960" height="960">
                        <g className="mobile-login-wheel-light-sweep">
                          <path d="M480 480V-480L1440 480Z" fill="url(#mobile-login-wheel-sweep-gradient)" />
                        </g>
                      </mask>
                      <filter id="mobile-login-wheel-edge" x="-5%" y="-5%" width="110%" height="110%" colorInterpolationFilters="sRGB">
                        <feComponentTransfer in="SourceAlpha" result="silhouette">
                          <feFuncA type="linear" slope="4" intercept="-1.2" />
                        </feComponentTransfer>
                        <feMorphology in="silhouette" operator="erode" radius="3" result="inset" />
                        <feComposite in="silhouette" in2="inset" operator="out" result="edge" />
                        <feGaussianBlur in="edge" stdDeviation=".65" result="soft-edge" />
                        <feFlood floodColor="#E6FAFF" />
                        <feComposite in2="soft-edge" operator="in" />
                      </filter>
                    </defs>
                    <g mask="url(#mobile-login-wheel-outer-mask)">
                      <g mask="url(#mobile-login-wheel-sweep-mask)">
                        <image href="/images/mobile-login-role-wheel.webp" width="960" height="960" filter="url(#mobile-login-wheel-edge)" />
                      </g>
                    </g>
                  </svg>
                </span>
                <span className="mobile-login-wheel-center mobile-login-brand-mark" aria-hidden="true" />
                {tr(QUICK_ROLES.map(role => {
                  const Icon = role.icon;
                  return (
                    <button
                      key={role.id}
                      type="button"
                      onClick={() => handleRoleSelect(role.id)}
                      disabled={isLoading || !selectedHospitalId || hospitalSsoBusy}
                      className="mobile-login-wheel-role disabled:opacity-40"
                      data-role={role.id}
                      aria-label={tr(role.label)}
                    >
                      <span className="login-role-icon" aria-hidden="true">
                        <Icon className="h-6 w-6" strokeWidth={2} />
                      </span>
                      <span className="mobile-login-role-label">{tr(role.id === 'admin' ? 'Admin' : role.label)}</span>
                    </button>
                  );
                }))}
              </div>
            </div>
          ))}

          {tr(!selectedRole && <div className="mobile-login-hospital-section">
            <label htmlFor="login-hospital" className="sr-only">{tr("Zdravotnické zařízení")}</label>
            {tr(renderHospitalPicker('login-hospital', 'mobile-login-field w-full disabled:opacity-50'))}
          </div>)}

          {(googleEnabled || hospitalSsoEnabled) && !selectedRole && (
            <div className="mobile-login-system">
              {renderHospitalSsoButton('mobile')}
              {googleEnabled && (
                <>
                  <div className="mb-4 flex items-center gap-3">
                    <span className="mobile-login-divider h-px flex-1" />
                    <span className="mobile-login-label">{tr("Správa systému")}</span>
                    <span className="mobile-login-divider h-px flex-1" />
                  </div>
                  {renderGoogleButton('mobile')}
                </>
              )}
            </div>
          )}
        </section>

        <footer className="mobile-login-powered-by">
          <LanguageSwitcher placement="login" />
          <span className="mobile-login-powered-caption">{tr("Powered by")}</span>
          <span className="mobile-login-powered-brand">{tr("Medrox")}</span>
          <span className="mobile-login-powered-country">{tr("Czech Republic and Canada")}</span>
        </footer>

      </main>
    </div>

    <div className="login-desktop-page app-module-background login-entry md:flex">
      <header className="entry-header">
        <div className="entry-brand" aria-label="OperatingRoom">
          <span className="entry-symbol" aria-hidden="true" />
          <span>Operating<span className="entry-brand-light">Room</span></span>
        </div>
        <LanguageSwitcher placement="login" />
      </header>

      <main className="entry-main">
        <h1 id="entry-title" className="sr-only">{tr('Správa operačních sálů')}</h1>
        <LoginEntryLogo />

        <section className="entry-access" aria-labelledby="entry-title">
          <label htmlFor="desktop-role-hospital" className="sr-only">{tr("Zdravotnické zařízení")}</label>
          {renderHospitalPicker('desktop-role-hospital', 'entry-hospital')}
          <div className="entry-auth-stage">
            <div className="entry-role-step" data-active={activeRole?.id} inert={!activeRole}>
              <div className="entry-role-identity">
                {activeRole && (
                  <button type="button" className="login-role-tile entry-role" onClick={returnToEntryRoles}
                    disabled={isLoading || !selectedHospitalId} aria-pressed="true" aria-label={tr(activeRole.label)}
                    aria-controls="entry-role-credentials">
                    <activeRole.icon aria-hidden="true" />
                    <span className="entry-role-label">
                      <span className="entry-role-kicker" aria-hidden="true">{tr('Přihlášení jako')}</span>
                      {tr(activeRole.label)}
                    </span>
                    <Check className="entry-role-check" aria-hidden="true" />
                  </button>
                )}
              </div>
              {activeRole && error && <p role="alert" className="entry-error"><AlertCircle size={16} aria-hidden="true" />{tr(error)}</p>}
              <div id="entry-role-credentials" className="login-password-reveal entry-password" data-open={selectedRole ? 'true' : undefined}
                aria-hidden={selectedRole ? undefined : true}>
                <form onSubmit={handleSubmit}>
                  <label className="entry-label" htmlFor="desktop-role-password">{tr('Heslo')}</label>
                  <div className="entry-field">
                    <input id="desktop-role-password" type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)}
                      onKeyDown={event => { if (event.key === 'Escape') returnToEntryRoles(); }}
                      placeholder={tr('Zadejte heslo')} required={Boolean(selectedRole)} />
                    <button type="button" onClick={() => setShowPassword(value => !value)}
                      aria-label={tr(showPassword ? 'Skrýt heslo' : 'Zobrazit heslo')}>
                      {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                    </button>
                  </div>
                  <div className="entry-credential-actions">
                    <button type="button" className="entry-back" onClick={returnToEntryRoles}>
                      <ArrowLeft size={14} />
                      <span>{tr('Zvolit jinou roli')}</span>
                    </button>
                    <button className="entry-submit" type="submit" disabled={isLoading || !password || !selectedHospitalId}>
                      <span>{tr(isLoading ? 'Přihlašování…' : 'Přihlásit se')}</span>
                      {isLoading ? <Loader2 size={16} className="animate-spin" /> : <ArrowRight size={16} />}
                    </button>
                  </div>
                </form>
              </div>
            </div>
            <div className="entry-role-picker" inert={Boolean(activeRole)}>
              <h2 id="entry-role-heading" className="sr-only">{tr('Vyberte svou roli')}</h2>
              <div className="entry-roles" role="group" aria-labelledby="entry-role-heading">
                {QUICK_ROLES.map(role => {
                  const Icon = role.icon;
                  return (
                    <button key={role.id} id={`entry-role-${role.id}`} type="button" className="login-role-tile entry-role"
                      onClick={() => handleRoleSelect(role.id, 'desktop-role-password')}
                      disabled={isLoading || !selectedHospitalId || hospitalSsoBusy} aria-pressed="false" aria-label={tr(role.label)}
                      aria-controls="entry-role-credentials">
                      <Icon aria-hidden="true" />
                      <span className="entry-role-label">{tr(role.label)}</span>
                    </button>
                  );
                })}
              </div>
              {!activeRole && error && <p role="alert" className="entry-error"><AlertCircle size={16} aria-hidden="true" />{tr(error)}</p>}
              {renderHospitalSsoButton('desktop')}
              {googleEnabled && (
                <div className="entry-system">
                  <p className="entry-system-label">{tr('Správa systému')}</p>
                  {renderGoogleButton('desktop')}
                </div>
              )}
            </div>
          </div>
        </section>
      </main>

      <footer className="entry-footer">
        {tr('Powered by')} Medrox - {tr('Czech Republic and Canada')}
      </footer>
    </div>
    </>
  );
};

export default LoginPage;
