'use client';
import { useCallback, useEffect, useState } from 'react';

export interface HospitalAccessUser {
  id: string;
  email: string;
  name: string;
  role: string;
  is_active: boolean;
  has_access: boolean;
  access_is_global: boolean;
  /** Má role v tomto zařízení nastavené heslo? Bez něj se nepřihlásí. */
  has_password: boolean;
}

/** Přístupy uživatelů do zařízení a změna hesla; sdílí je mobilní panel a počítačová tabulka. */
export function useHospitalAccess({ isAdmin, isSuperAdmin, hospitalId }: { isAdmin: boolean; isSuperAdmin: boolean; hospitalId: string | null }) {
  const [accessUsers, setAccessUsers] = useState<HospitalAccessUser[]>([]);
  const [accessLoading, setAccessLoading] = useState(false);
  const [accessSaving, setAccessSaving] = useState<string | null>(null);
  const [accessError, setAccessError] = useState<string | null>(null);

  // Změna hesla — otevřeno vždy nejvýš u jednoho účtu.
  const [passwordFor, setPasswordFor] = useState<string | null>(null);
  const [passwordValue, setPasswordValue] = useState('');
  const [passwordRepeat, setPasswordRepeat] = useState('');
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordDone, setPasswordDone] = useState<string | null>(null);

  const closePasswordForm = useCallback(() => {
    setPasswordFor(null);
    setPasswordValue('');
    setPasswordRepeat('');
    setPasswordVisible(false);
    setPasswordError(null);
  }, []);

  const openPasswordForm = useCallback((userId: string) => {
    setPasswordFor(userId);
    setPasswordValue('');
    setPasswordRepeat('');
    setPasswordVisible(false);
    setPasswordError(null);
    setPasswordDone(null);
  }, []);

  /** Superadministrátorovo heslo smí měnit jen superadministrátor. */
  const canChangePasswordOf = useCallback(
    (targetRole: string) => (targetRole === 'superadmin' ? isSuperAdmin : isAdmin),
    [isAdmin, isSuperAdmin],
  );

  const submitPassword = useCallback(async (targetUser: HospitalAccessUser) => {
    if (!hospitalId) {
      setPasswordError('Není vybráno zdravotnické zařízení.');
      return;
    }
    if (passwordValue !== passwordRepeat) {
      setPasswordError('Hesla se neshodují.');
      return;
    }
    if (passwordValue.length < 10) {
      setPasswordError('Heslo musí mít alespoň 10 znaků.');
      return;
    }

    setPasswordSaving(true);
    setPasswordError(null);
    try {
      const response = await fetch('/api/admin/user-password', {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: targetUser.id, password: passwordValue, hospitalId }),
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(json.error || 'Heslo se nepodařilo změnit');

      closePasswordForm();
      setPasswordDone(targetUser.id);
      // Ať zmizí varování "heslo není nastavené" bez nutnosti znovu načítat.
      setAccessUsers(previous => previous.map(item =>
        item.id === targetUser.id ? { ...item, has_password: true } : item,
      ));
      window.setTimeout(() => setPasswordDone(null), 4000);
    } catch (cause) {
      setPasswordError(cause instanceof Error ? cause.message : 'Heslo se nepodařilo změnit');
    } finally {
      setPasswordSaving(false);
    }
  }, [closePasswordForm, hospitalId, passwordRepeat, passwordValue]);

  const loadAccess = useCallback(async () => {
    if (!isAdmin || !hospitalId) return;
    setAccessLoading(true);
    setAccessError(null);
    try {
      const response = await fetch(`/api/admin/hospital-memberships?hospitalId=${encodeURIComponent(hospitalId)}`, { cache: 'no-store' });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(json.error || 'Přístupy nelze načíst');
      setAccessUsers(Array.isArray(json.users) ? json.users : []);
    } catch (cause) {
      setAccessError(cause instanceof Error ? cause.message : 'Přístupy nelze načíst');
    } finally {
      setAccessLoading(false);
    }
  }, [hospitalId, isAdmin]);

  useEffect(() => { void loadAccess(); }, [loadAccess]);

  const toggleAccess = useCallback(async (accessUser: HospitalAccessUser) => {
    if (!hospitalId || accessUser.access_is_global) return;
    setAccessSaving(accessUser.id);
    setAccessError(null);
    try {
      const response = await fetch('/api/admin/hospital-memberships', {
        method: 'PUT', credentials: 'include', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hospitalId, userId: accessUser.id, enabled: !accessUser.has_access }),
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(json.error || 'Přístup nelze změnit');
      setAccessUsers(previous => previous.map(item => item.id === accessUser.id ? { ...item, has_access: !item.has_access } : item));
    } catch (cause) {
      setAccessError(cause instanceof Error ? cause.message : 'Přístup nelze změnit');
    } finally {
      setAccessSaving(null);
    }
  }, [hospitalId]);
  return { accessUsers, accessLoading, accessSaving, accessError, passwordFor, passwordValue, passwordRepeat, passwordVisible, passwordSaving, passwordError, passwordDone, closePasswordForm, openPasswordForm, canChangePasswordOf, submitPassword, toggleAccess, loadAccess, setPasswordValue, setPasswordRepeat, setPasswordVisible, setPasswordError };
}
