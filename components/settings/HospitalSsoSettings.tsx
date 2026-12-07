'use client';

import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Check, ChevronDown, Copy, KeyRound, Loader2, Plus, Trash2 } from 'lucide-react';
import { useAppLanguage } from '../../contexts/LanguageContext';
import { ASSIGNABLE_ROLES, ROLE_LABELS, type UserRole } from '../../contexts/AuthContext';
import type { HospitalAccessUser } from '../../hooks/useHospitalAccess';
import { t, tr } from '../../lib/i18n/translate';
import styles from './hospital-sso-settings.module.css';

type Provider = 'entra' | 'adfs';
type Binding = { externalId: string; userId: string };
type Registration = { provider: Provider; tenantId: string; issuer: string; clientId: string };
type HospitalSsoConfig = Registration & {
  enabled: boolean;
  hasSecret: boolean;
  accounts: Binding[];
  revision: string | null;
  source: 'settings' | 'environment' | 'none';
};
type HospitalSsoResponse = { config: HospitalSsoConfig; callbackUrls: { web: string; native: string } };

const SHARED_ROLE_EMAILS = new Set([
  'admin@nemocnice.cz', 'aro@nemocnice.cz', 'cos@nemocnice.cz', 'management@nemocnice.cz', 'primar@nemocnice.cz',
]);
const EMPTY_BINDING: Binding = { externalId: '', userId: '' };
const UUID = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;

function isNamedSsoMember(user: HospitalAccessUser) {
  return user.is_active && user.has_access && !user.access_is_global
    && ASSIGNABLE_ROLES.includes(user.role as UserRole) && !SHARED_ROLE_EMAILS.has(user.email.trim().toLowerCase());
}

function getAdfsIssuer(value: string) {
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && ['/adfs', '/adfs/'].includes(url.pathname)
      && !url.username && !url.password && !url.search && !url.hash) return url.href;
  } catch {
    return '';
  }
  return '';
}

function registrationFields(config: HospitalSsoConfig): Registration {
  return {
    provider: config.provider,
    tenantId: config.provider === 'entra' ? config.tenantId.trim().toLowerCase() : '',
    issuer: config.provider === 'adfs' ? getAdfsIssuer(config.issuer.trim()) : '',
    clientId: config.provider === 'entra' ? config.clientId.trim().toLowerCase() : config.clientId.trim(),
  };
}

function readyToCheck(registration: Registration) {
  if (registration.provider === 'entra') return UUID.test(registration.tenantId) && UUID.test(registration.clientId);
  return Boolean(registration.clientId && registration.issuer);
}

async function request(hospitalId: string, method: 'GET' | 'PUT' | 'POST', body?: object, signal?: AbortSignal) {
  const response = await fetch(`/api/admin/hospital-sso?hospitalId=${encodeURIComponent(hospitalId)}`, {
    method,
    credentials: 'include',
    cache: 'no-store',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    signal,
  });
  const data = (await response.json().catch(() => null)) ?? {};
  return { response, data };
}

const requestError = (data: { error?: unknown }) => typeof data.error === 'string'
  ? data.error
  : 'Požadavek se nepodařilo dokončit.';

export function HospitalSsoSettings({ hospitalId, hospitalName, users, usersLoading }: {
  hospitalId: string;
  hospitalName?: string | null;
  users: HospitalAccessUser[];
  usersLoading: boolean;
}) {
  useAppLanguage();
  const labelId = useId();
  const editorId = useId();
  const [open, setOpen] = useState(false);

  return <section className={styles.panel} aria-labelledby={labelId}>
    <header className={styles.header}>
      <div className={styles.heading}>
        <span className={styles.icon}><KeyRound size={17} aria-hidden="true" /></span>
        <div>
          <h3 id={labelId}>{tr('Přihlášení účtem nemocnice')}</h3>
          {hospitalName && <p>{hospitalName}</p>}
        </div>
      </div>
      <button type="button" className={styles.button} aria-expanded={open} aria-controls={open ? editorId : undefined}
        onClick={() => setOpen(current => !current)}>
        {tr(open ? 'Zavřít' : 'Nastavit')}
        <ChevronDown size={15} aria-hidden="true" />
      </button>
    </header>
    {open && <div id={editorId}><HospitalSsoEditor hospitalId={hospitalId} users={users} usersLoading={usersLoading} /></div>}
  </section>;
}

function HospitalSsoEditor({ hospitalId, users, usersLoading }: {
  hospitalId: string;
  users: HospitalAccessUser[];
  usersLoading: boolean;
}) {
  const [loaded, setLoaded] = useState<HospitalSsoResponse | null>(null);
  const [draft, setDraft] = useState<HospitalSsoConfig | null>(null);
  const [binding, setBinding] = useState<Binding>(EMPTY_BINDING);
  const [loadVersion, setLoadVersion] = useState(0);
  const [busy, setBusy] = useState<'test' | 'save' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [copied, setCopied] = useState<'web' | 'native' | null>(null);
  const secretInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const { response, data } = await request(hospitalId, 'GET', undefined, controller.signal);
        if (controller.signal.aborted) return;
        if (!response.ok || !data.config || !data.callbackUrls) {
          setError(requestError(data));
          return;
        }
        setLoaded(data);
        setDraft(data.config);
      } catch {
        if (!controller.signal.aborted) setError('Požadavek se nepodařilo dokončit.');
      }
    })();
    return () => controller.abort();
  }, [hospitalId, loadVersion]);

  const reload = () => {
    setLoaded(null);
    setDraft(null);
    setError(null);
    setStatus(null);
    setConflict(false);
    setBinding(EMPTY_BINDING);
    setLoadVersion(current => current + 1);
  };

  if (!loaded || !draft) return error
    ? <div className={styles.body}>
        <p className={styles.error} role="alert">{tr(error)}</p>
        <button type="button" className={styles.button} onClick={reload}>{tr('Zkusit znovu')}</button>
      </div>
    : <div className={styles.body} role="status"><p>{tr('Načítání…')}</p></div>;

  const registration = registrationFields(draft);
  const original = registrationFields(loaded.config);
  const sameProvider = registration.provider === original.provider;
  const sameClient = registration.clientId === original.clientId;
  const sameDirectory = sameProvider && (registration.provider === 'entra'
    ? registration.tenantId === original.tenantId
    : registration.issuer === original.issuer && sameClient);
  const secretSaved = loaded.config.hasSecret && sameDirectory && sameClient;
  const priorExternalIds = new Set(loaded.config.accounts.map(item => item.externalId));
  const retainedBindings = !sameDirectory && draft.accounts.some(item => priorExternalIds.has(item.externalId));
  const validRegistration = readyToCheck(registration);
  const memberById = new Map(users.map(user => [user.id, user]));
  const assignedUserIds = new Set(draft.accounts.map(item => item.userId));
  const availableUsers = users.filter(user => isNamedSsoMember(user) && !assignedUserIds.has(user.id));
  const externalId = draft.provider === 'entra' ? binding.externalId.trim().toLowerCase() : binding.externalId.trim();
  const validExternalId = draft.provider === 'entra' ? UUID.test(externalId) : Boolean(externalId);
  const canAssign = !usersLoading && validExternalId && availableUsers.some(user => user.id === binding.userId)
    && !draft.accounts.some(item => item.externalId === externalId);
  const assignmentPending = Boolean(binding.userId || binding.externalId.trim());

  const change = (patch: Partial<HospitalSsoConfig>) => {
    setDraft(current => current ? { ...current, ...patch } : current);
    setError(null);
    setStatus(null);
  };

  const chooseProvider = (provider: Provider) => {
    if (provider === draft.provider) return;
    if (secretInput.current) secretInput.current.value = '';
    setBinding(EMPTY_BINDING);
    change({ provider, clientId: '', tenantId: '', issuer: '', accounts: [], enabled: false });
  };

  const checkConnection = async () => {
    if (busy || !validRegistration) return;
    setBusy('test');
    setError(null);
    setStatus(null);
    try {
      const { response, data } = await request(hospitalId, 'POST', registration);
      if (response.ok && data.success === true) setStatus('Připojení ověřeno. Platnost klíče a účtu ověří zkušební přihlášení.');
      else setError(requestError(data));
    } catch {
      setError('Požadavek se nepodařilo dokončit.');
    } finally {
      setBusy(null);
    }
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || conflict || !validRegistration || retainedBindings) return;
    if (assignmentPending) {
      setError('Dokončete rozpracované přiřazení nebo vymažte obě pole.');
      return;
    }
    if (draft.enabled && !draft.accounts.length) {
      setError('Přiřaďte aktivní jmenné účty s přístupem k zařízení.');
      return;
    }
    const clientSecret = secretInput.current?.value;
    setBusy('save');
    setError(null);
    setStatus(null);
    try {
      const { response, data } = await request(hospitalId, 'PUT', {
        ...registration,
        enabled: draft.enabled,
        accounts: draft.accounts,
        revision: draft.revision,
        ...(clientSecret?.trim() && { clientSecret }),
      });
      if (response.ok && data.config && data.callbackUrls) {
        if (secretInput.current) secretInput.current.value = '';
        setLoaded(data);
        setDraft(data.config);
        setBinding(EMPTY_BINDING);
        setStatus('Nastavení přihlášení bylo uloženo.');
      } else {
        setConflict(response.status === 409);
        setError(requestError(data));
      }
    } catch {
      setError('Požadavek se nepodařilo dokončit.');
    } finally {
      setBusy(null);
    }
  };

  const copy = async (target: 'web' | 'native') => {
    try {
      await navigator.clipboard.writeText(loaded.callbackUrls[target]);
      setCopied(target);
    } catch {
      setError('Schránka není dostupná. Označte text a zkopírujte ho ručně.');
    }
  };

  return <form className={styles.body} onSubmit={save} aria-busy={Boolean(busy)}>
    <fieldset className={styles.form} disabled={Boolean(busy)}>
      <label className={styles.enabled}>
        <input type="checkbox" checked={draft.enabled} onChange={event => change({ enabled: event.target.checked })} />
        <span>{tr('Povolit přihlášení účtem nemocnice')}</span>
      </label>
      {loaded.config.source === 'environment' && <p>{tr('Tato registrace pochází z konfigurace serveru. Po uložení se použije nastavení tohoto zařízení.')}</p>}
      <div className={styles.grid}>
        <label className={styles.field}>
          <span>{tr('Poskytovatel přihlášení')}</span>
          <select value={draft.provider} onChange={event => chooseProvider(event.target.value as Provider)}>
            <option value="entra">Microsoft Entra ID</option>
            <option value="adfs">Active Directory (AD FS)</option>
          </select>
        </label>
        {draft.provider === 'entra'
          ? <label className={styles.field}>
              <span>{tr('ID adresáře (Tenant ID)')}</span>
              <input value={draft.tenantId} onChange={event => change({ tenantId: event.target.value })} required spellCheck={false} autoComplete="off" maxLength={36} />
            </label>
          : <label className={styles.field}>
              <span>{tr('Adresa vydavatele AD FS')}</span>
              <input type="url" value={draft.issuer} onChange={event => change({ issuer: event.target.value })} required spellCheck={false} autoComplete="off"
                placeholder="https://adfs.example.org/adfs" maxLength={512} />
            </label>}
        <label className={styles.field}>
          <span>{tr('ID aplikace (Client ID)')}</span>
          <input value={draft.clientId} onChange={event => change({ clientId: event.target.value })} required spellCheck={false} autoComplete="off"
            maxLength={draft.provider === 'entra' ? 36 : 255} />
        </label>
        <label className={styles.field}>
          <span>{tr('Tajný klíč aplikace')}</span>
          <input ref={secretInput} type="password" autoComplete="new-password" maxLength={2048}
            required={!secretSaved} placeholder={secretSaved ? tr('Klíč je uložený') : undefined} />
          {secretSaved && <small>{tr('Novou hodnotu zadejte při výměně klíče.')}</small>}
        </label>
      </div>

      <div className={styles.section}>
        <h4>{tr('Návratové adresy')}</h4>
        <p>{tr('Tyto adresy zaregistruje IT nemocnice u poskytovatele přihlášení.')}</p>
        {([['web', 'Web'], ['native', 'Mobilní aplikace']] as const).map(([target, label]) => (
          <div className={styles.urlRow} key={target}>
            <label className={styles.field}>
              <span>{tr(label)}</span>
              <input readOnly value={loaded.callbackUrls[target]} onFocus={event => event.currentTarget.select()} />
            </label>
            <button type="button" className={styles.button} aria-label={t('Kopírovat adresu: {0}', tr(label))} onClick={() => void copy(target)}>
              {copied === target ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
              {tr(copied === target ? 'Zkopírováno' : 'Kopírovat adresu')}
            </button>
          </div>
        ))}
      </div>

      <div className={styles.section}>
        <h4>{tr('Přiřazení uživatelů')}</h4>
        <p>{tr('Propojte identitu z nemocničního adresáře se jmenným účtem, který má přístup k tomuto zařízení.')}</p>
        {retainedBindings && <p className={styles.error} role="status">{tr('Po změně adresáře nejprve odeberte původní přiřazení.')}</p>}
        {draft.accounts.length > 0 && <ul className={styles.bindings}>
          {draft.accounts.map(item => {
            const user = memberById.get(item.userId);
            const label = user?.name || item.userId;
            return <li key={item.userId}>
              <div>
                <strong>{label}</strong>
                <small>{item.externalId}</small>
                {!usersLoading && (!user || !isNamedSsoMember(user)) && <small>{tr('Účet už není k dispozici.')}</small>}
              </div>
              <button type="button" className={styles.button} aria-label={t('Odebrat přiřazení: {0}', label)}
                onClick={() => change({ accounts: draft.accounts.filter(account => account.userId !== item.userId) })}>
                <Trash2 size={15} aria-hidden="true" />{tr('Odebrat')}
              </button>
            </li>;
          })}
        </ul>}
        {availableUsers.length > 0 ? <div className={styles.grid}>
          <label className={styles.field}>
            <span>{tr('Účet OperatingRoom')}</span>
            <select value={binding.userId} disabled={usersLoading} onChange={event => setBinding(current => ({ ...current, userId: event.target.value }))}>
              <option value="">{tr('Vyberte uživatele')}</option>
              {availableUsers.map(user => <option key={user.id} value={user.id}>{user.name} · {user.email} · {tr(ROLE_LABELS[user.role as UserRole])}</option>)}
            </select>
          </label>
          <label className={styles.field}>
            <span>{tr(draft.provider === 'entra' ? 'ID objektu uživatele (Object ID)' : 'Identifikátor uživatele AD FS (sub)')}</span>
            <input value={binding.externalId} spellCheck={false} autoComplete="off" maxLength={draft.provider === 'entra' ? 36 : 255}
              onChange={event => setBinding(current => ({ ...current, externalId: event.target.value }))} />
          </label>
          <button type="button" className={`${styles.button} ${styles.assignmentButton}`} disabled={!canAssign} onClick={() => {
            change({ accounts: [...draft.accounts, { userId: binding.userId, externalId }] });
            setBinding(EMPTY_BINDING);
          }}>
            <Plus size={15} aria-hidden="true" />{tr('Přidat přiřazení')}
          </button>
        </div> : <p>{tr(usersLoading ? 'Načítání…' : 'K přiřazení nejsou k dispozici další jmenné účty.')}</p>}
      </div>
    </fieldset>

    {error && <p className={styles.error} role="alert">{tr(error)}</p>}
    {status && <p className={styles.status} role="status">{tr(status)}</p>}
    <div className={styles.actions}>
      <button type="button" className={styles.button} disabled={Boolean(busy) || !validRegistration} onClick={() => void checkConnection()}>
        {busy === 'test' && <Loader2 className={styles.spin} size={15} aria-hidden="true" />}
        {tr('Ověřit připojení')}
      </button>
      {conflict && <button type="button" className={styles.button} disabled={Boolean(busy)} onClick={reload}>{tr('Načíst aktuální nastavení')}</button>}
      <button type="submit" className={styles.primary} disabled={Boolean(busy) || !validRegistration || conflict || retainedBindings}>
        {busy === 'save' && <Loader2 className={styles.spin} size={15} aria-hidden="true" />}
        {tr('Uložit')}
      </button>
    </div>
  </form>;
}
