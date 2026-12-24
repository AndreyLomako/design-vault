import { pool } from './pool.js';

const SCHEMA_SQL = `
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  niche TEXT NOT NULL DEFAULT '',
  style_tags TEXT[] NOT NULL DEFAULT '{}',
  mood TEXT NOT NULL DEFAULT '',
  polarity TEXT NOT NULL DEFAULT 'light',
  is_gold_standard BOOLEAN NOT NULL DEFAULT FALSE,
  designer_notes TEXT NOT NULL DEFAULT '',
  extracted_palette JSONB NOT NULL DEFAULT '[]'::jsonb,
  dna_status TEXT NOT NULL DEFAULT 'pending',
  design_dna JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS screens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  page_type TEXT NOT NULL DEFAULT 'page',
  viewport TEXT NOT NULL DEFAULT 'desktop',
  original_filename TEXT NOT NULL,
  file_path TEXT NOT NULL,
  thumb_path TEXT NOT NULL,
  width INT NOT NULL,
  height INT NOT NULL,
  palette JSONB NOT NULL DEFAULT '[]'::jsonb,
  polarity TEXT NOT NULL DEFAULT 'light',
  notes TEXT NOT NULL DEFAULT '',
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS slices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  screen_id UUID NOT NULL REFERENCES screens(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  slice_index INT NOT NULL,
  file_path TEXT NOT NULL,
  width INT NOT NULL,
  height INT NOT NULL,
  y_start INT NOT NULL,
  y_end INT NOT NULL,
  section_type TEXT NOT NULL DEFAULT 'section',
  components TEXT[] NOT NULL DEFAULT '{}',
  caption TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_projects_slug ON projects(slug);
CREATE INDEX IF NOT EXISTS idx_projects_dna_status ON projects(dna_status);
CREATE INDEX IF NOT EXISTS idx_projects_gold ON projects(is_gold_standard);
CREATE INDEX IF NOT EXISTS idx_projects_style_tags ON projects USING GIN(style_tags);
CREATE INDEX IF NOT EXISTS idx_screens_project ON screens(project_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_slices_project ON slices(project_id, section_type);
CREATE INDEX IF NOT EXISTS idx_slices_screen ON slices(screen_id, slice_index);
CREATE INDEX IF NOT EXISTS idx_slices_components ON slices USING GIN(components);
`;

export async function runMigrations(): Promise<void> {
  await pool.query(SCHEMA_SQL);
}
