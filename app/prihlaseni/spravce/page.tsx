'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, KeyRound, Loader2, ShieldCheck, Smartphone } from 'lucide-react';
import LoginEntryLogo from '../../../components/LoginEntryLogo';
import '../../../components/login-entry.css';
import { getGoogleAuthClient, clearGoogleAuthSession } from '../../../lib/auth/google-client';

/**
 * Návratová stránka po přihlášení přes Google.
 *
 * Google sám o sobě do aplikace nepustí — superadministrátor musí projít
 * i dvoufázovým ověřením. Tahle stránka proto podle stavu účtu buď rovnou
 * dokončí přihlášení, nebo nejdřív provede nastavení či zadání kódu.
 *
 * Teprve po dosažení úrovně aal2 pošle token na server, který vystaví
 * or_session cookie používanou zbytkem aplikace.
 */

type Stage =
  | 'loading'      // čekáme na relaci z Googlu
  | 'enroll'       // účet ještě nemá dvoufázové ověření — ukaž QR kód
  | 'challenge'    // účet ho má — chce jen kód z aplikace
  | 'finishing'    // ověřeno, dokončujeme na serveru
  | 'error';

const CODE_LENGTH = 6;

export default function GoogleLoginCallbackPage() {
  const [stage, setStage] = useState<Stage>('loading');
  const [error, setError] = useState<string | null>(null);
  const [qrCode, setQrCode] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [factorId, setFactorId] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);

  // Zabrání dvojímu spuštění v Reactu ve vývojovém strict režimu.
  const startedRef = useRef(false);

  const failTo = useCallback(async (message: string) => {
    setError(message);
    setStage('error');
    await clearGoogleAuthSession();
  }, []);

  /** Poslední krok: token na server, ten vystaví vlastní session cookie. */
  const finishOnServer = useCallback(async () => {
    setStage('finishing');
    const supabase = getGoogleAuthClient();
    if (!supabase) {
      await failTo('Přihlášení přes Google není dostupné.');
      return;
    }

    const { data } = await supabase.auth.getSession();
    const accessToken = data.session?.access_token;
    if (!accessToken) {
      await failTo('Přihlašovací relace vypršela. Zkuste to prosím znovu.');
      return;
    }

    let hospitalId = '';
    try {
      hospitalId = window.localStorage.getItem('orm-active-hospital') ?? '';
    } catch {
      hospitalId = '';
    }
    if (!hospitalId) {
      await failTo('Není vybráno zdravotnické zařízení. Začněte prosím znovu na přihlašovací stránce.');
      return;
    }

    try {
      const response = await fetch('/api/auth/google', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accessToken, hospitalId }),
      });
      const json = await response.json().catch(() => ({}));

      if (!response.ok) {
        await failTo(
          (typeof json?.error === 'string' && json.error) || 'Přihlášení se nezdařilo.',
        );
        return;
      }

      // Google relace posloužila svému účelu, dál pracuje jen or_session.
      await clearGoogleAuthSession();
      window.location.replace('/');
    } catch {
      await failTo('Server neodpovídá. Zkuste to prosím znovu.');
    }
  }, [failTo]);

  /** Založí nový TOTP faktor a zobrazí QR kód. */
  const startEnrollment = useCallback(async () => {
    const supabase = getGoogleAuthClient();
    if (!supabase) return;

    // Nedokončené pokusy z minula by jinak zabraly jméno faktoru.
    try {
      const { data: factors } = await supabase.auth.mfa.listFactors();
      const stale = (factors?.all ?? []).filter(item => item.status === 'unverified');
      for (const item of stale) {
        await supabase.auth.mfa.unenroll({ factorId: item.id });
      }
    } catch {
      // Když se úklid nepovede, enroll níž stejně ohlásí konkrétní chybu.
    }

    const { data, error: enrollError } = await supabase.auth.mfa.enroll({
      factorType: 'totp',
      friendlyName: `Operatingroom ${new Date().toLocaleDateString('cs-CZ')}`,
    });

    if (enrollError || !data) {
      await failTo('Nastavení dvoufázového ověření se nezdařilo. Zkuste to prosím znovu.');
      return;
    }

    setFactorId(data.id);
    setQrCode(data.totp.qr_code);
    setSecret(data.totp.secret);
    setStage('enroll');
  }, [failTo]);

  /** Zjistí, v jakém stavu je dvoufázové ověření, a rozhodne o dalším kroku. */
  const routeByAssuranceLevel = useCallback(async () => {
    const supabase = getGoogleAuthClient();
    if (!supabase) {
      await failTo('Přihlášení přes Google není dostupné.');
      return;
    }

    const { data, error: aalError } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aalError) {
      await failTo('Ověření se nezdařilo. Zkuste to prosím znovu.');
      return;
    }

    if (data?.currentLevel === 'aal2') {
      await finishOnServer();
      return;
    }

    if (data?.nextLevel === 'aal2') {
      // Faktor existuje, stačí zadat kód.
      const { data: factors } = await supabase.auth.mfa.listFactors();
      const verified = (factors?.totp ?? []).find(item => item.status === 'verified');
      if (!verified) {
        await startEnrollment();
        return;
      }
      setFactorId(verified.id);
      setStage('challenge');
      return;
    }

    await startEnrollment();
  }, [failTo, finishOnServer, startEnrollment]);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    void (async () => {
      const supabase = getGoogleAuthClient();
      if (!supabase) {
        await failTo('Přihlášení přes Google není dostupné.');
        return;
      }

      // Klient sám vymění návratový kód za relaci; chvíli to trvá.
      const deadline = Date.now() + 8000;
      let hasSession = false;
      while (Date.now() < deadline) {
        const { data } = await supabase.auth.getSession();
        if (data.session) {
          hasSession = true;
          break;
        }
        await new Promise(resolve => setTimeout(resolve, 200));
      }

      if (!hasSession) {
        await failTo('Přihlášení přes Google se nedokončilo. Zkuste to prosím znovu.');
        return;
      }

      // Adresu s návratovým kódem není důvod nechávat v historii prohlížeče.
      window.history.replaceState({}, '', '/prihlaseni/spravce');

      await routeByAssuranceLevel();
    })();
  }, [failTo, routeByAssuranceLevel]);

  /** Ověří kód z autentizační aplikace. */
  const submitCode = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy || code.length !== CODE_LENGTH || !factorId) return;

    const supabase = getGoogleAuthClient();
    if (!supabase) return;

    setBusy(true);
    setError(null);

    const { error: verifyError } = await supabase.auth.mfa.challengeAndVerify({
      factorId,
      code,
    });

    setBusy(false);

    if (verifyError) {
      setCode('');
      setError('Kód nesouhlasí. Zkontrolujte, že opisujete aktuální šestimístné číslo.');
      return;
    }

    await finishOnServer();
  };

  const backToLogin = async () => {
    await clearGoogleAuthSession();
    window.location.replace('/');
  };

  return (
    <div className="login-entry entry-verification app-module-background">
      <header className="entry-header">
        <div className="entry-brand" aria-label="OperatingRoom">
          <span className="entry-symbol" aria-hidden="true" />
          <span>Operating<span className="entry-brand-light">Room</span></span>
        </div>
      </header>

      <main className="entry-main">
        <LoginEntryLogo />
        <div className="entry-verification-panel">
          {(stage === 'loading' || stage === 'finishing') && (
            <div role="status" className="entry-verification-copy flex flex-col items-center gap-4 py-4 text-center">
              <Loader2 aria-hidden="true" className="size-6 text-[var(--entry-accent)] motion-safe:animate-spin" />
              <p>{stage === 'loading' ? 'Ověřujeme přihlášení…' : 'Dokončujeme přihlášení…'}</p>
            </div>
          )}

          {stage === 'enroll' && (
            <>
              <div className="mb-6 text-center">
                <span className="mx-auto grid h-11 w-11 place-items-center rounded-2xl bg-[#64C2D2]/12 text-[#64C2D2]">
                  <ShieldCheck aria-hidden="true" className="h-5 w-5" />
                </span>
                <h1 className="mt-4">Nastavení dvoufázového ověření</h1>
                <p className="entry-verification-copy mt-2">
                  Superadministrátorský přístup vyžaduje druhý krok ověření. Stačí nastavit jednou.
                </p>
              </div>

              <ol className="entry-verification-copy mb-5 space-y-2.5">
                <li className="flex gap-2.5">
                  <Smartphone className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#64C2D2]" />
                  <span>V telefonu otevřete Google Authenticator, 1Password nebo podobnou aplikaci.</span>
                </li>
                <li className="flex gap-2.5">
                  <KeyRound className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#64C2D2]" />
                  <span>Naskenujte kód níže a opište šestimístné číslo, které se zobrazí.</span>
                </li>
              </ol>

              {qrCode && (
                <div className="mx-auto mb-4 w-full max-w-[188px] rounded-2xl bg-white p-3">
                  {/* QR kód přichází ze Supabase jako hotový obrázek (data URI). */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={qrCode} alt="QR kód pro nastavení dvoufázového ověření" className="h-full w-full" />
                </div>
              )}

              {secret && (
                <details className="mb-5">
                  <summary className="cursor-pointer text-center text-[11px] font-semibold text-white/32 transition-colors hover:text-white/60">
                    QR kód nejde naskenovat?
                  </summary>
                  <p className="mt-2.5 text-center text-[11px] text-white/40">
                    Zadejte do aplikace tento klíč ručně:
                  </p>
                  <p className="entry-field mt-1.5 justify-center break-all px-3 py-2.5 text-center font-mono text-xs tracking-wider">
                    {secret}
                  </p>
                </details>
              )}

              <CodeForm
                code={code}
                setCode={setCode}
                busy={busy}
                error={error}
                onSubmit={submitCode}
                label="Dokončit nastavení"
              />

              <p className="mt-5 rounded-xl border border-amber-300/15 bg-amber-300/[0.06] px-3.5 py-3 text-[11px] leading-relaxed text-amber-200/75">
                Uschovejte si přístup k telefonu. Při jeho ztrátě je potřeba dvoufázové ověření
                resetovat v databázi — postup je v dokumentaci projektu.
              </p>
            </>
          )}

          {stage === 'challenge' && (
            <>
              <div className="mb-5 text-center">
                <h1>Ověřovací kód</h1>
                <p className="entry-verification-copy mt-2">
                  Opište šestimístné číslo z autentizační aplikace.
                </p>
              </div>

              <CodeForm
                code={code}
                setCode={setCode}
                busy={busy}
                error={error}
                onSubmit={submitCode}
                label="Přihlásit se"
              />
            </>
          )}

          {stage === 'error' && (
            <div className="text-center">
              <span className="mx-auto grid h-11 w-11 place-items-center rounded-2xl bg-red-400/12 text-red-300">
                <AlertCircle aria-hidden="true" className="h-5 w-5" />
              </span>
              <h1 className="mt-4">Přihlášení se nezdařilo</h1>
              <p role="alert" className="entry-verification-copy mt-2.5">{error}</p>
              <button
                type="button"
                onClick={() => void backToLogin()}
                className="entry-submit"
              >
                Zpět na přihlášení
              </button>
            </div>
          )}
        </div>
      </main>

      <footer className="entry-footer">Powered by Medrox - Czech Republic and Canada</footer>
    </div>
  );
}

interface CodeFormProps {
  code: string;
  setCode: (value: string) => void;
  busy: boolean;
  error: string | null;
  onSubmit: (event: React.FormEvent) => void;
  label: string;
}

function CodeForm({ code, setCode, busy, error, onSubmit, label }: CodeFormProps) {
  return (
    <form onSubmit={onSubmit}>
      <label htmlFor="verification-code" className="sr-only">Šestimístný ověřovací kód</label>
      <div className="entry-field">
        <input
          id="verification-code"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus
          maxLength={CODE_LENGTH}
          value={code}
          onChange={event => setCode(event.target.value.replace(/\D/g, '').slice(0, CODE_LENGTH))}
          placeholder="000000"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? 'verification-code-error' : undefined}
          className="entry-verification-code font-mono"
        />
      </div>

      {error && (
        <p id="verification-code-error" role="alert" className="entry-error">
          <AlertCircle aria-hidden="true" className="size-4" />
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={busy || code.length !== CODE_LENGTH}
        className="entry-submit"
      >
        {busy ? <><Loader2 aria-hidden="true" className="size-4 motion-safe:animate-spin" /> Ověřujeme…</> : label}
      </button>
    </form>
  );
}
