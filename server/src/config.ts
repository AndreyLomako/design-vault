import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..', '..');

export const config = {
  port: Number(process.env.PORT ?? 4310),
  host: process.env.HOST ?? '0.0.0.0',
  publicUrl: (process.env.PUBLIC_URL ?? `http://localhost:${process.env.PORT ?? 4310}`).replace(/\/+$/, ''),
  apiToken: process.env.API_TOKEN ?? 'dv_local_team_token_2026',
  protectStudio: process.env.PROTECT_STUDIO === 'true',
  databaseUrl:
    process.env.DATABASE_URL ??
    'postgres://design_vault:design_vault_secret@localhost:5433/design_vault',
  vaultDir: path.resolve(repoRoot, process.env.VAULT_DIR ?? './data/vault'),
  studioDistDir: path.resolve(repoRoot, process.env.STUDIO_DIST_DIR ?? './studio/dist'),
  skillDir: path.resolve(repoRoot, process.env.SKILL_DIR ?? './skill'),
};
