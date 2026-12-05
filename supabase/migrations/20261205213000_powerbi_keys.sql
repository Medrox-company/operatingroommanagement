-- Klíče pro napojení statistik na Microsoft Power BI, spravované v Nastavení
-- systému → Zařízení. Ukládá se výhradně otisk SHA-256 klíče; samotný klíč
-- se zobrazí jen jednou při vytvoření a databáze ho nikdy nezná.
--
-- Tabulka je dostupná jen serveru (service_role). Klient ji nečte ani
-- nezapisuje: RLS je zapnuté bez jediné politiky a práva anon/authenticated
-- jsou odebraná.
--
-- Bez tohoto skriptu dál platí klíče z proměnné prostředí
-- POWERBI_STATISTICS_KEYS ve Vercelu; správa v aplikaci jen ohlásí, že
-- tabulka chybí.
BEGIN;

CREATE TABLE IF NOT EXISTS public.powerbi_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id text NOT NULL REFERENCES public.hospitals(id) ON DELETE CASCADE,
  label text NOT NULL,
  key_hash text NOT NULL,
  key_hint text NOT NULL,
  created_by text,
  created_by_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  revoked_by text,
  last_used_at timestamptz,
  CONSTRAINT powerbi_keys_label_check CHECK (char_length(btrim(label)) BETWEEN 1 AND 80),
  CONSTRAINT powerbi_keys_hash_check CHECK (key_hash ~ '^[0-9a-f]{64}$'),
  CONSTRAINT powerbi_keys_hint_check CHECK (char_length(key_hint) BETWEEN 1 AND 8),
  CONSTRAINT powerbi_keys_hash_unique UNIQUE (key_hash)
);

CREATE INDEX IF NOT EXISTS powerbi_keys_hospital_idx
  ON public.powerbi_keys(hospital_id, created_at DESC);

ALTER TABLE public.powerbi_keys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.powerbi_keys FROM anon, authenticated;
GRANT ALL ON public.powerbi_keys TO service_role;

COMMIT;

-- Kontrola po spuštění (jen čtení):
-- SELECT hospital_id, label, key_hint, created_at, revoked_at, last_used_at
--   FROM public.powerbi_keys ORDER BY created_at DESC;
