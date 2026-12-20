-- LifeNest AI — Migration 0009: Read-Only Medicine Catalog (Indian Medicine Dataset Support)
-- Additive-only migration: does not modify or delete any existing tables or records.
-- Designed for medicine autocomplete, OCR/PDF prescription matching, and Indian medicine dataset ingestion.

-- Enable trigram matching for prefix, substring, and OCR-tolerant fuzzy lookups
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE IF NOT EXISTS public.medicine_catalog (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  medicine_name TEXT NOT NULL CHECK (char_length(trim(medicine_name)) BETWEEN 1 AND 240),
  normalized_name TEXT GENERATED ALWAYS AS (lower(trim(medicine_name))) STORED,
  generic_name TEXT CHECK (generic_name IS NULL OR char_length(generic_name) <= 240),
  salt_composition TEXT CHECK (salt_composition IS NULL OR char_length(salt_composition) <= 500),
  short_composition1 TEXT CHECK (short_composition1 IS NULL OR char_length(short_composition1) <= 240),
  short_composition2 TEXT CHECK (short_composition2 IS NULL OR char_length(short_composition2) <= 240),
  strength TEXT CHECK (strength IS NULL OR char_length(strength) <= 80),
  dosage_form TEXT CHECK (dosage_form IS NULL OR char_length(dosage_form) <= 60),
  pack_size_label TEXT CHECK (pack_size_label IS NULL OR char_length(pack_size_label) <= 120),
  manufacturer_name TEXT CHECK (manufacturer_name IS NULL OR char_length(manufacturer_name) <= 180),
  therapeutic_class TEXT CHECK (therapeutic_class IS NULL OR char_length(therapeutic_class) <= 160),
  medicine_type TEXT NOT NULL DEFAULT 'allopathy' CHECK (
    medicine_type IN (
      'allopathy',
      'ayurveda',
      'homeopathy',
      'unani',
      'siddha',
      'supplement',
      'other'
    )
  ),
  price_inr NUMERIC(10, 2) CHECK (price_inr IS NULL OR price_inr >= 0),
  is_discontinued BOOLEAN NOT NULL DEFAULT false,
  is_prescription_required BOOLEAN NOT NULL DEFAULT false,
  aliases TEXT[] NOT NULL DEFAULT '{}',
  source_name TEXT NOT NULL DEFAULT 'indian_medicine_dataset' CHECK (
    char_length(trim(source_name)) BETWEEN 1 AND 80
  ),
  external_source_id TEXT CHECK (external_source_id IS NULL OR char_length(external_source_id) <= 120),
  is_active BOOLEAN NOT NULL DEFAULT true,
  search_vector TSVECTOR GENERATED ALWAYS AS (
    setweight(to_tsvector('english', coalesce(medicine_name, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(generic_name, '')), 'B') ||
    setweight(
      to_tsvector(
        'english',
        coalesce(salt_composition, '') || ' ' ||
        coalesce(short_composition1, '') || ' ' ||
        coalesce(short_composition2, '')
      ),
      'B'
    ) ||
    setweight(
      to_tsvector(
        'english',
        coalesce(dosage_form, '') || ' ' ||
        coalesce(manufacturer_name, '') || ' ' ||
        coalesce(therapeutic_class, '')
      ),
      'C'
    )
  ) STORED,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Keep updated_at synchronized using the existing helper from migration 0001
DROP TRIGGER IF EXISTS set_medicine_catalog_updated_at ON public.medicine_catalog;
CREATE TRIGGER set_medicine_catalog_updated_at
  BEFORE UPDATE ON public.medicine_catalog
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Indexes for fast autocomplete, prescription OCR matching, and dataset upserts
CREATE INDEX IF NOT EXISTS medicine_catalog_normalized_prefix_idx
  ON public.medicine_catalog (normalized_name text_pattern_ops)
  WHERE is_active = true AND is_discontinued = false;

CREATE INDEX IF NOT EXISTS medicine_catalog_generic_prefix_idx
  ON public.medicine_catalog (lower(trim(generic_name)) text_pattern_ops)
  WHERE is_active = true AND generic_name IS NOT NULL;

CREATE INDEX IF NOT EXISTS medicine_catalog_name_trgm_idx
  ON public.medicine_catalog USING GIN (normalized_name gin_trgm_ops);

CREATE INDEX IF NOT EXISTS medicine_catalog_salt_trgm_idx
  ON public.medicine_catalog USING GIN (lower(salt_composition) gin_trgm_ops)
  WHERE salt_composition IS NOT NULL;

CREATE INDEX IF NOT EXISTS medicine_catalog_search_vector_gin_idx
  ON public.medicine_catalog USING GIN (search_vector);

CREATE INDEX IF NOT EXISTS medicine_catalog_aliases_gin_idx
  ON public.medicine_catalog USING GIN (aliases);

CREATE UNIQUE INDEX IF NOT EXISTS medicine_catalog_source_external_unique_idx
  ON public.medicine_catalog (source_name, external_source_id)
  WHERE external_source_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS medicine_catalog_active_type_name_idx
  ON public.medicine_catalog (is_active, is_discontinued, medicine_type, normalized_name);

-- Least-privilege permissions: strictly read-only for authenticated users; blocked for anon/PUBLIC
REVOKE ALL ON TABLE public.medicine_catalog FROM anon, PUBLIC;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.medicine_catalog FROM authenticated;
GRANT SELECT ON TABLE public.medicine_catalog TO authenticated;

-- Row-Level Security: authenticated users may only read catalog rows
ALTER TABLE public.medicine_catalog ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS medicine_catalog_select_authenticated ON public.medicine_catalog;
CREATE POLICY medicine_catalog_select_authenticated ON public.medicine_catalog
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) IS NOT NULL);
