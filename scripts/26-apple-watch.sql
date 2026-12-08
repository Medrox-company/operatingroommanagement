-- Ovládání operačních sálů z Apple Watch (aplikace OperatingroomWatch).
--
-- Hodinky se párují kódem: zobrazí šestimístný kód, uživatel ho zadá
-- v aplikaci (Upozornění → Apple Watch) a hodinky si pak vyzvednou vlastní
-- klíč. Databáze zná jen otisky SHA-256 kódu, tajemství pro vyzvednutí
-- i klíče hodinek; samotné hodnoty nikdy.
--
-- Klíč hodinek patří jednomu uživateli a jedné nemocnici a platí 30 dní.
-- Server ho při každém požadavku znovu ověří proti účtu (aktivní, stejná
-- role, heslo nezměněné od spárování) a přístupu k modulu Operační sály.
-- Uživatel ho může kdykoli odpojit v aplikaci.
--
-- Obě tabulky jsou dostupné jen serveru (service_role): RLS je zapnuté bez
-- jediné politiky a práva anon/authenticated jsou odebraná.
--
-- Bez tohoto skriptu aplikace hodinek nespáruje a obrazovka v aplikaci
-- ohlásí, že tabulky chybí. Nic jiného se nemění.
BEGIN;

CREATE TABLE IF NOT EXISTS public.watch_pairings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code_hash text NOT NULL,
  poll_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  confirmed_at timestamptz,
  user_id uuid REFERENCES public.app_users(id) ON DELETE CASCADE,
  hospital_id text REFERENCES public.hospitals(id) ON DELETE CASCADE,
  role text,
  label text,
  consumed_at timestamptz,
  CONSTRAINT watch_pairings_code_hash_check CHECK (code_hash ~ '^[0-9a-f]{64}$'),
  CONSTRAINT watch_pairings_poll_hash_check CHECK (poll_hash ~ '^[0-9a-f]{64}$'),
  CONSTRAINT watch_pairings_poll_hash_unique UNIQUE (poll_hash),
  CONSTRAINT watch_pairings_confirmed_check CHECK (
    confirmed_at IS NULL OR (user_id IS NOT NULL AND hospital_id IS NOT NULL AND role IS NOT NULL AND label IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS watch_pairings_code_idx
  ON public.watch_pairings(code_hash, expires_at);

CREATE TABLE IF NOT EXISTS public.watch_devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE CASCADE,
  hospital_id text NOT NULL REFERENCES public.hospitals(id) ON DELETE CASCADE,
  role text NOT NULL,
  label text NOT NULL,
  token_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  last_used_at timestamptz,
  revoked_at timestamptz,
  CONSTRAINT watch_devices_label_check CHECK (char_length(btrim(label)) BETWEEN 1 AND 60),
  CONSTRAINT watch_devices_token_hash_check CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  CONSTRAINT watch_devices_token_hash_unique UNIQUE (token_hash)
);

CREATE INDEX IF NOT EXISTS watch_devices_user_idx
  ON public.watch_devices(user_id, hospital_id, created_at DESC);

ALTER TABLE public.watch_pairings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.watch_devices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.watch_pairings FROM anon, authenticated;
REVOKE ALL ON public.watch_devices FROM anon, authenticated;
GRANT ALL ON public.watch_pairings TO service_role;
GRANT ALL ON public.watch_devices TO service_role;

COMMIT;

-- Kontrola po spuštění (jen čtení):
-- SELECT relname, relrowsecurity FROM pg_class WHERE relname IN ('watch_pairings', 'watch_devices');
-- SELECT grantee, privilege_type FROM information_schema.role_table_grants
--   WHERE table_name IN ('watch_pairings', 'watch_devices') AND grantee IN ('anon', 'authenticated');
--   (druhý dotaz nemá vrátit žádný řádek)
--
-- Odpojení všech hodinek jedné nemocnice:
-- UPDATE public.watch_devices SET revoked_at = now() WHERE hospital_id = '<id>' AND revoked_at IS NULL;
