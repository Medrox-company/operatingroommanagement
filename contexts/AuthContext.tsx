import React, { createContext, useContext, useState, useEffect, ReactNode, useMemo, useCallback } from 'react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { getDatabaseHospitalId } from '../lib/db';
import { disconnectIosPush } from '../lib/ios-push-client';

/**
 * Role v systému, seřazené od nejvyšší úrovně přístupu.
 *
 * `superadmin` stojí nad administrátorem: vidí všechny moduly bez ohledu na
 * jejich nastavení a jako jediný smí měnit, které role ke kterému modulu mají
 * přístup. Vznikl přejmenováním původní role `user` (viz migrace
 * scripts/11-superadmin-role.sql).
 */
export type UserRole = 'superadmin' | 'admin' | 'aro' | 'cos' | 'management' | 'primar';

/** Role, kterým superadministrátor nastavuje přístup. Administrátor mezi ně
 *  patří — omezit lze i jeho. Superadmin ne, ten má přístup ke všemu vždy. */
export const ASSIGNABLE_ROLES: readonly UserRole[] = ['admin', 'aro', 'cos', 'management', 'primar'];

/** Lidsky čitelné názvy rolí pro rozhraní. */
export const ROLE_LABELS: Record<UserRole, string> = {
  superadmin: 'Superadministrátor',
  admin: 'Administrátor',
  aro: 'ARO',
  cos: 'COS',
  management: 'Management',
  primar: 'Primariát',
};

export interface User {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  hospitalId: string;
  is_active: boolean;
  sessionRemainingMs?: number;
}

export interface AppModule {
  id: string;
  name: string;
  description: string | null;
  is_enabled: boolean;
  icon: string | null;
  accent_color: string | null;
  sort_order: number;
  allowed_roles?: string[] | null;
}

/** Část uvnitř modulu s vlastním oprávněním (např. panel v Nastavení). */
export interface AppSubmodule {
  id: string;
  module_id: string;
  name: string;
  description: string | null;
  is_enabled: boolean;
  sort_order: number;
  allowed_roles?: string[] | null;
}

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  /** Oprávnění aktivního zařízení se právě načítají. */
  permissionsLoading: boolean;
  isAuthenticated: boolean;
  isAdmin: boolean;
  /** Superadministrátor — nejvyšší úroveň, nad administrátorem. */
  isSuperAdmin: boolean;
  /** Smí měnit, které role vidí které moduly. Vyhrazeno superadminovi. */
  canManageModuleRoles: boolean;
  modules: AppModule[];
  submodules: AppSubmodule[];
  login: (email: string, password: string, hospitalId: string) => Promise<{ success: boolean; error?: string }>;
  logout: () => Promise<void>;
  refreshModules: () => Promise<void>;
  toggleModule: (moduleId: string, enabled: boolean) => Promise<boolean>;
  toggleModuleRole: (moduleId: string, role: UserRole, enabled: boolean) => Promise<boolean>;
  toggleSubmodule: (submoduleId: string, enabled: boolean) => Promise<boolean>;
  toggleSubmoduleRole: (submoduleId: string, role: UserRole, enabled: boolean) => Promise<boolean>;
  hasModuleAccess: (moduleId: string) => boolean;
  hasSubmoduleAccess: (submoduleId: string) => boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

interface AuthProviderProps {
  children: ReactNode;
  /**
   * Webová vstupní stránka předává session ověřenou na serveru. `undefined`
   * znamená prostředí bez serverového renderu (nativní aplikace / preview),
   * kde je stále nutné provést klientský bootstrap přes `/api/auth/me`.
   */
  initialUser?: User | null;
}

export function AuthProvider({ children, initialUser }: AuthProviderProps) {
  const hasServerAuthSnapshot = initialUser !== undefined;
  const [user, setUser] = useState<User | null>(initialUser ?? null);
  const [isLoading, setIsLoading] = useState(!hasServerAuthSnapshot);
  const [permissionsLoading, setPermissionsLoading] = useState(true);
  const [modules, setModules] = useState<AppModule[]>([]);
  const [submodules, setSubmodules] = useState<AppSubmodule[]>([]);

  const refreshModules = useCallback(async () => {
    setPermissionsLoading(true);
    if (!isSupabaseConfigured || !supabase) {
      setSubmodules([
        {
          id: 'settings.hospital',
          module_id: 'settings',
          name: 'Zdravotnické zařízení',
          description: 'Údaje o nemocnici a její nastavení',
          is_enabled: true,
          sort_order: 1,
          allowed_roles: [],
        },
        {
          id: 'settings.modules',
          module_id: 'settings',
          name: 'Správa modulů',
          description: 'Přístup rolí k modulům a podmodulům',
          is_enabled: true,
          sort_order: 2,
          allowed_roles: ['admin'],
        },
        {
          id: 'settings.diagnostics',
          module_id: 'settings',
          name: 'Rychlost a připojení',
          description: 'Diagnostika výkonu a stavu spojení',
          is_enabled: true,
          sort_order: 3,
          allowed_roles: ['admin'],
        },
        {
          id: 'settings.database',
          module_id: 'settings',
          name: 'Administrace databáze',
          description: 'Zálohy, export a obnova dat',
          is_enabled: true,
          sort_order: 4,
          allowed_roles: ['admin'],
        },
        {
          id: 'settings.access',
          module_id: 'settings',
          name: 'Přihlášení a přístup',
          description: 'Účet, odhlášení a přehled oprávnění',
          is_enabled: true,
          sort_order: 5,
          allowed_roles: ['admin'],
        },
        ...[
          ['settings.rooms', 'Operační sály'],
          ['settings.specialties', 'Operační obory'],
          ['settings.schedule', 'Rozpis sálů'],
          ['settings.staff', 'Personál'],
          ['settings.staff-overview', 'Přehled personálu'],
          ['settings.statuses', 'Statusy'],
          ['settings.calendar', 'Kalendář'],
          ['settings.notifications', 'Notifikace'],
          ['settings.statistics', 'Statistiky'],
          ['settings.management', 'Management'],
          ['settings.devices', 'Správa zařízení'],
        ].map(([id, name], index) => ({
          id,
          module_id: 'settings',
          name,
          description: `Přístup k části ${name}`,
          is_enabled: true,
          sort_order: 10 + index,
          allowed_roles: ['admin'],
        })),
        {
          id: 'dashboard.spatial',
          module_id: 'dashboard',
          name: '3D dispozice',
          description: 'Zobrazení prostorového modelu sálů a přístup k jeho editoru',
          is_enabled: true,
          sort_order: 1,
          allowed_roles: ['admin', 'aro', 'cos', 'management', 'primar'],
        },
      ]);
      setModules([
        { id: 'dashboard',  name: 'Dashboard',  description: 'Operating rooms overview',     is_enabled: true, icon: 'LayoutGrid', accent_color: '#FBBF24', sort_order: 1, allowed_roles: ['aro','cos','management','primar'] },
        { id: 'flow',       name: 'Tok pacienta', description: 'Live patient flow monitoring', is_enabled: true, icon: 'Workflow',   accent_color: '#22D3EE', sort_order: 2, allowed_roles: ['admin','aro','cos','management','primar'] },
        { id: 'timeline',   name: 'Timeline',   description: 'Operations timeline',          is_enabled: true, icon: 'Calendar',   accent_color: '#A855F7', sort_order: 2, allowed_roles: ['aro','cos','management','primar'] },
        { id: 'acute-requests', name: 'Akutní výkony', description: 'Koordinace akutních požadavků a audit změn pořadí', is_enabled: false, icon: 'Siren', accent_color: '#5B8DEF', sort_order: 3, allowed_roles: ['aro','cos','primar'] },
        { id: 'statistics', name: 'Statistics', description: 'Statistics and analytics',     is_enabled: true, icon: 'BarChart3',  accent_color: '#06B6D4', sort_order: 3, allowed_roles: ['management','primar','cos'] },
        { id: 'staff',      name: 'Staff',      description: 'Staff management',             is_enabled: true, icon: 'Users',      accent_color: '#10B981', sort_order: 4, allowed_roles: ['cos','management'] },
        { id: 'alerts',     name: 'Alerts',     description: 'Alert system',                 is_enabled: true, icon: 'Bell',       accent_color: '#EC4899', sort_order: 5, allowed_roles: ['aro','cos','management','primar'] },
        { id: 'settings',   name: 'Settings',   description: 'System configuration',         is_enabled: true, icon: 'Settings',   accent_color: '#64748B', sort_order: 6, allowed_roles: ['admin'] },
      ]);
      setPermissionsLoading(false);
      return;
    }

    try {
      const hospitalId = getDatabaseHospitalId();
      const [modulesRes, submodulesRes] = await Promise.all([
        supabase
          .from('app_modules')
          .select('*')
          .eq('hospital_id', hospitalId)
          .order('sort_order', { ascending: true }),
        supabase
          .from('app_submodules')
          .select('*')
          .eq('hospital_id', hospitalId)
          .order('sort_order', { ascending: true }),
      ]);

      if (modulesRes.error) throw modulesRes.error;
      if (modulesRes.data) setModules(modulesRes.data);

      // Podmoduly jsou volitelné — na starší databázi bez migrace 12 tabulka
      // nemusí existovat a aplikace pak jede jen s moduly.
      if (submodulesRes.error) {
        console.warn('[Auth] Podmoduly se nenačetly:', submodulesRes.error.message);
        setSubmodules([]);
      } else {
        setSubmodules(submodulesRes.data ?? []);
      }
    } catch (error) {
      console.error('[Auth] Failed to fetch modules:', error);
    } finally {
      setPermissionsLoading(false);
    }
  }, []);

  useEffect(() => {
    const handleHospitalChange = () => { void refreshModules(); };
    window.addEventListener('activeHospitalChanged', handleHospitalChange);
    return () => window.removeEventListener('activeHospitalChanged', handleHospitalChange);
  }, [refreshModules]);

  // Bootstrap: obnov session z HttpOnly cookie přes /api/auth/me
  useEffect(() => {
    // Web dostal autoritativní výsledek z `app/page.tsx` ještě před prvním
    // renderem. Druhý klientský dotaz by znovu vytvořil závod mezi session,
    // oprávněními a inicializací nemocnice.
    if (hasServerAuthSnapshot) return;

    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let failedAttempts = 0;

    const restoreSession = async () => {
      try {
        const res = await fetch('/api/auth/me', { credentials: 'include', cache: 'no-store' });
        if (!res.ok) throw new Error(`Session endpoint returned ${res.status}`);

        const json = await res.json();
        if (!cancelled) {
          setUser(json.user ? json.user as User : null);
          setIsLoading(false);
        }
      } catch (error) {
        if (cancelled) return;

        // Síťová nebo serverová chyba není důkaz odhlášení. Zachováme
        // uzamčený ověřovací stav a obnovu opakujeme; přihlašovací obrazovku
        // zobrazíme jen po autoritativní odpovědi `{ user: null }`.
        failedAttempts += 1;
        const retryDelay = Math.min(10_000, 500 * (2 ** Math.min(failedAttempts, 4)));
        console.warn('[Auth] Session restore delayed, retrying.', error);
        retryTimer = setTimeout(() => { void restoreSession(); }, retryDelay);
      }
    };

    void restoreSession();
    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, [hasServerAuthSnapshot]);

  const sessionRemainingMs = user?.sessionRemainingMs;
  useEffect(() => {
    if (sessionRemainingMs === undefined) return;
    // Recheck the HttpOnly session so a tab with an expired SSO login returns
    // to the login screen, including after the native app was in the background.
    const timer = window.setTimeout(() => window.location.reload(), sessionRemainingMs);
    return () => window.clearTimeout(timer);
  }, [sessionRemainingMs]);

  const login = useCallback(
    async (email: string, password: string, hospitalId: string): Promise<{ success: boolean; error?: string }> => {
      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password, hospitalId }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || !json?.user) {
          return {
            success: false,
            error: (typeof json?.error === 'string' && json.error) || 'Přihlášení se nezdařilo',
          };
        }
        setUser(json.user as User);
        localStorage.setItem('orm-active-hospital', hospitalId);
        window.dispatchEvent(new Event('authenticationChanged'));
        return { success: true };
      } catch (error) {
        console.error('[Auth] Login failed:', error);
        return { success: false, error: 'Chyba při komunikaci se serverem' };
      }
    },
    [],
  );

  const logout = useCallback(async () => {
    await disconnectIosPush(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
    } catch {
      // Ignore
    }
    setUser(null);
    setModules([]);
    setSubmodules([]);
    setPermissionsLoading(true);
    window.dispatchEvent(new Event('authenticationChanged'));
  }, []);

  const toggleModule = useCallback(
    async (moduleId: string, enabled: boolean): Promise<boolean> => {
      if (user?.role !== 'superadmin') return false;
      if (!isSupabaseConfigured || !supabase) {
        setModules(prev => prev.map(m => (m.id === moduleId ? { ...m, is_enabled: enabled } : m)));
        return true;
      }
      try {
        const { data, error } = await supabase
          .from('app_modules')
          .update({ is_enabled: enabled, updated_at: new Date().toISOString() })
          .eq('id', moduleId)
          .eq('hospital_id', getDatabaseHospitalId())
          .select('id')
          .maybeSingle();

        if (error) throw error;
        if (!data) throw new Error('Změna modulu nebyla autorizována.');
        await refreshModules();
        return true;
      } catch (error) {
        console.error('[Auth] Failed to toggle module:', error);
        return false;
      }
    },
    [refreshModules, user?.role],
  );

  const toggleModuleRole = useCallback(
    async (moduleId: string, role: UserRole, enabled: boolean): Promise<boolean> => {
      if (user?.role !== 'superadmin') return false;
      const compute = (current: string[] | null | undefined): string[] => {
        const set = new Set(current ?? []);
        if (enabled) set.add(role); else set.delete(role);
        return Array.from(set);
      };

      if (!isSupabaseConfigured || !supabase) {
        setModules(prev =>
          prev.map(m => (m.id === moduleId ? { ...m, allowed_roles: compute(m.allowed_roles) } : m)),
        );
        return true;
      }

      try {
        const current = modules.find(m => m.id === moduleId)?.allowed_roles ?? [];
        const next = compute(current);
        const { data, error } = await supabase
          .from('app_modules')
          .update({ allowed_roles: next, updated_at: new Date().toISOString() })
          .eq('id', moduleId)
          .eq('hospital_id', getDatabaseHospitalId())
          .select('id')
          .maybeSingle();

        if (error) throw error;
        if (!data) throw new Error('Změna oprávnění modulu nebyla autorizována.');
        setModules(prev => prev.map(m => (m.id === moduleId ? { ...m, allowed_roles: next } : m)));
        return true;
      } catch (error) {
        console.error('[Auth] Failed to toggle module role:', error);
        return false;
      }
    },
    [modules, user?.role],
  );

  const toggleSubmodule = useCallback(
    async (submoduleId: string, enabled: boolean): Promise<boolean> => {
      if (user?.role !== 'superadmin') return false;
      if (!isSupabaseConfigured || !supabase) {
        setSubmodules(prev =>
          prev.map(s => (s.id === submoduleId ? { ...s, is_enabled: enabled } : s)),
        );
        return true;
      }

      try {
        const { data, error } = await supabase
          .from('app_submodules')
          .update({ is_enabled: enabled, updated_at: new Date().toISOString() })
          .eq('id', submoduleId)
          .eq('hospital_id', getDatabaseHospitalId())
          .select('id')
          .maybeSingle();

        if (error) throw error;
        if (!data) throw new Error('Změna podmodulu nebyla autorizována.');
        setSubmodules(prev =>
          prev.map(s => (s.id === submoduleId ? { ...s, is_enabled: enabled } : s)),
        );
        return true;
      } catch (error) {
        console.error('[Auth] Failed to toggle submodule:', error);
        return false;
      }
    },
    [user?.role],
  );

  const toggleSubmoduleRole = useCallback(
    async (submoduleId: string, role: UserRole, enabled: boolean): Promise<boolean> => {
      if (user?.role !== 'superadmin') return false;
      const compute = (current: string[] | null | undefined): string[] => {
        const set = new Set(current ?? []);
        if (enabled) set.add(role); else set.delete(role);
        return Array.from(set);
      };

      if (!isSupabaseConfigured || !supabase) {
        setSubmodules(prev =>
          prev.map(s => (s.id === submoduleId ? { ...s, allowed_roles: compute(s.allowed_roles) } : s)),
        );
        return true;
      }

      try {
        const current = submodules.find(s => s.id === submoduleId)?.allowed_roles ?? [];
        const next = compute(current);
        const { data, error } = await supabase
          .from('app_submodules')
          .update({ allowed_roles: next, updated_at: new Date().toISOString() })
          .eq('id', submoduleId)
          .eq('hospital_id', getDatabaseHospitalId())
          .select('id')
          .maybeSingle();

        if (error) throw error;
        if (!data) throw new Error('Změna oprávnění podmodulu nebyla autorizována.');
        setSubmodules(prev => prev.map(s => (s.id === submoduleId ? { ...s, allowed_roles: next } : s)));
        return true;
      } catch (error) {
        console.error('[Auth] Failed to toggle submodule role:', error);
        return false;
      }
    },
    [submodules, user?.role],
  );

  const hasModuleAccess = useCallback(
    (moduleId: string): boolean => {
      if (!user) return false;
      // Nový volitelný klinický modul je skutečně vypnutý i pro superadmina.
      // Jeho zapnutí zůstává dostupné v Nastavení; chybějící migrace přístup neotevře.
      if (moduleId === 'acute-requests' && !modules.some(m => m.id === moduleId && m.is_enabled)) return false;
      // Superadministrátor vidí vše, a to i moduly vypnuté pro ostatní —
      // jinak by si mohl omylem odepřít přístup k nastavení, kterým je zpět
      // zapíná. Administrátor už výjimku nemá, jeho přístup řídí allowed_roles.
      if (user.role === 'superadmin') return true;
      const mod = modules.find(m => m.id === moduleId);
      if (!mod) return false;
      if (mod.is_enabled === false) return false;
      if (!mod.allowed_roles || mod.allowed_roles.length === 0) return false;
      return mod.allowed_roles.includes(user.role);
    },
    [user, modules],
  );

  const hasSubmoduleAccess = useCallback(
    (submoduleId: string): boolean => {
      if (!user) return false;

      // Konfigurace zdravotnických zařízení je globální systémová agenda.
      // Nesmí se stát dostupnou administrátorovi ani chybným/legacy záznamem
      // allowed_roles, ani při chybějící migraci (neznámé podmoduly jsou níže
      // z důvodu zpětné kompatibility jinak záměrně fail-open).
      if (submoduleId === 'settings.hospital') {
        const hospitalSubmodule = submodules.find(s => s.id === submoduleId);
        return user.role === 'superadmin' && hospitalSubmodule?.is_enabled !== false;
      }
      if (user.role === 'superadmin') return true;

      const sub = submodules.find(s => s.id === submoduleId);
      // Známé chráněné části jsou fail-closed. Novým nemocnicím je zakládá
      // server a migrace, takže chybějící řádek nesmí omylem znamenat přístup.
      if (!sub) {
        return !submoduleId.startsWith('settings.') && submoduleId !== 'dashboard.spatial';
      }
      if (sub.is_enabled === false) return false;
      // Nadřazený modul musí být přístupný, jinak nemá smysl řešit část v něm.
      if (!hasModuleAccess(sub.module_id)) return false;
      if (!sub.allowed_roles || sub.allowed_roles.length === 0) return false;
      return sub.allowed_roles.includes(user.role);
    },
    [user, submodules, hasModuleAccess],
  );

  const contextValue = useMemo(
    () => ({
      user,
      isLoading,
      permissionsLoading,
      isAuthenticated: !!user,
      // Superadmin je nadmnožinou administrátora — všude, kde se dosud
      // kontrolovalo `isAdmin`, projde i on.
      isAdmin: user?.role === 'admin' || user?.role === 'superadmin',
      isSuperAdmin: user?.role === 'superadmin',
      canManageModuleRoles: user?.role === 'superadmin',
      modules,
      submodules,
      login,
      logout,
      refreshModules,
      toggleModule,
      toggleModuleRole,
      toggleSubmodule,
      toggleSubmoduleRole,
      hasModuleAccess,
      hasSubmoduleAccess,
    }),
    [user, isLoading, permissionsLoading, modules, submodules, login, logout, refreshModules, toggleModule, toggleModuleRole, toggleSubmodule, toggleSubmoduleRole, hasModuleAccess, hasSubmoduleAccess],
  );

  return <AuthContext.Provider value={contextValue}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
