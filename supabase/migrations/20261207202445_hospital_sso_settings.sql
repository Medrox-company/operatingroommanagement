CREATE TABLE public.hospital_sso_settings (
  hospital_id text PRIMARY KEY REFERENCES public.hospitals (id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT false,
  provider text NOT NULL CHECK (provider IN ('entra', 'adfs')),
  tenant_id text,
  issuer text NOT NULL CHECK (issuer LIKE 'https://%'),
  client_id text NOT NULL CHECK (char_length(client_id) BETWEEN 1 AND 255),
  secret_ciphertext text NOT NULL CHECK (char_length(secret_ciphertext) > 0),
  accounts jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(accounts) = 'object'),
  revision uuid NOT NULL,
  updated_by text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (
    (provider = 'entra' AND tenant_id IS NOT NULL
      AND tenant_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$')
    OR (provider = 'adfs' AND tenant_id IS NULL)
  )
);

ALTER TABLE public.hospital_sso_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.hospital_sso_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.hospital_sso_settings TO service_role;
