import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { config } from '../config.js';
import type { DesignDNA, PaletteSwatch, ProjectRow, ScreenRow, SliceRow } from '../types.js';
import { mergeProjectPalettes } from './imageProcessor.js';

export interface StoredProject extends ProjectRow {
  screens: ScreenRow[];
}

export interface CatalogSummary {
  id: string;
  slug: string;
  name: string;
  description: string;
  niche: string;
  mood: string;
  style_tags: string[];
  polarity: 'light' | 'dark' | 'mixed';
  is_gold_standard: boolean;
  dna_status: 'pending' | 'indexed';
  archetype: string;
  summary: string;
  best_used_for: string[];
  extracted_palette: PaletteSwatch[];
  screen_count: number;
  slice_count: number;
  section_types: string[];
  components: string[];
  cover_thumb: string | null;
  updated_at: string;
}

const projectsRoot = () => path.join(config.vaultDir, 'projects');
const catalogPath = () => path.join(config.vaultDir, 'catalog.json');

export function slugify(input: string): string {
  const translitMap: Record<string, string> = {
    а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'zh', з: 'z',
    и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r',
    с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch',
    ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
  };
  const base = input
    .toLowerCase()
    .split('')
    .map((ch) => translitMap[ch] ?? ch)
    .join('')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return base || `project-${crypto.randomBytes(3).toString('hex')}`;
}

async function readJson<T>(filePath: string): Promise<T | null> {
  try {
    const raw = await fs.readFile(filePath, 'utf-8');
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function ensureVaultReady(): Promise<void> {
  await fs.mkdir(projectsRoot(), { recursive: true });
  const exists = await readJson(catalogPath());
  if (!exists) {
    await rebuildCatalog();
  }
}

export async function loadAllStoredProjects(): Promise<StoredProject[]> {
  await fs.mkdir(projectsRoot(), { recursive: true });
  const entries = await fs.readdir(projectsRoot(), { withFileTypes: true });
  const list: StoredProject[] = [];
  for (const ent of entries) {
    if (!ent.isDirectory()) continue;
    const p = await readJson<StoredProject>(path.join(projectsRoot(), ent.name, 'project.json'));
    if (p) list.push(p);
  }
  list.sort((a, b) => {
    if (a.is_gold_standard !== b.is_gold_standard) return a.is_gold_standard ? -1 : 1;
    return String(b.updated_at).localeCompare(String(a.updated_at));
  });
  return list;
}

export async function getStoredProject(slugOrId: string): Promise<StoredProject | null> {
  const direct = await readJson<StoredProject>(path.join(projectsRoot(), slugOrId, 'project.json'));
  if (direct) return direct;
  const all = await loadAllStoredProjects();
  return all.find((p) => p.id === slugOrId || p.slug === slugOrId) ?? null;
}

export async function saveStoredProject(project: StoredProject): Promise<void> {
  const dir = path.join(projectsRoot(), project.slug);
  await fs.mkdir(dir, { recursive: true });
  project.updated_at = new Date().toISOString();
  await fs.writeFile(path.join(dir, 'project.json'), JSON.stringify(project, null, 2) + '\n', 'utf-8');
  await rebuildCatalog();
}

export async function rebuildCatalog(): Promise<{ version: number; updated_at: string; project_count: number; projects: CatalogSummary[] }> {
  const all = await loadAllStoredProjects();
  const summaries: CatalogSummary[] = all.map((p) => {
    const screens = p.screens ?? [];
    const slices = screens.flatMap((s) => s.slices ?? []);
    const sectionSet = new Set<string>();
    const compSet = new Set<string>();
    for (const sl of slices) {
      if (sl.section_type) sectionSet.add(sl.section_type);
      for (const c of sl.components ?? []) compSet.add(c);
    }

    return {
      id: p.id,
      slug: p.slug,
      name: p.name,
      description: p.description ?? '',
      niche: p.niche ?? '',
      mood: p.mood ?? '',
      style_tags: p.style_tags ?? [],
      polarity: p.polarity ?? 'light',
      is_gold_standard: Boolean(p.is_gold_standard),
      dna_status: p.dna_status ?? 'pending',
      archetype: p.design_dna?.aesthetic_archetype ?? '',
      summary: p.design_dna?.summary ?? p.description ?? '',
      best_used_for: p.design_dna?.best_used_for ?? [],
      extracted_palette: (p.extracted_palette ?? []).slice(0, 6),
      screen_count: screens.length,
      slice_count: slices.length,
      section_types: [...sectionSet],
      components: [...compSet],
      cover_thumb: screens[0]?.thumb_path ?? null,
      updated_at: p.updated_at,
    };
  });

  const catalog = {
    version: 1,
    updated_at: new Date().toISOString(),
    project_count: summaries.length,
    projects: summaries,
  };

  await fs.writeFile(catalogPath(), JSON.stringify(catalog, null, 2) + '\n', 'utf-8');
  return catalog;
}

export async function ensureUniqueSlug(desired: string): Promise<string> {
  const base = slugify(desired);
  const all = await loadAllStoredProjects();
  const used = new Set(all.map((p) => p.slug));
  if (!used.has(base)) return base;
  for (let i = 2; i < 1000; i++) {
    const candidate = `${base}-${i}`;
    if (!used.has(candidate)) return candidate;
  }
  return `${base}-${crypto.randomBytes(3).toString('hex')}`;
}

export function recomputeProjectPalette(project: StoredProject): void {
  const screens = project.screens ?? [];
  if (screens.length === 0) {
    project.extracted_palette = [];
    return;
  }
  project.extracted_palette = mergeProjectPalettes(screens.map((s) => s.palette ?? []));
  const darkCount = screens.filter((s) => s.polarity === 'dark').length;
  const lightCount = screens.filter((s) => s.polarity === 'light').length;
  if (project.dna_status === 'pending') {
    project.polarity = darkCount > lightCount ? 'dark' : lightCount > darkCount ? 'light' : 'mixed';
  }
}

export function projectToListRow(p: StoredProject): ProjectRow {
  const screens = p.screens ?? [];
  const sliceCount = screens.reduce((acc, s) => acc + (s.slices?.length ?? 0), 0);
  const { screens: _omit, ...rest } = p;
  return {
    ...rest,
    screen_count: screens.length,
    slice_count: sliceCount,
    cover_thumb: screens[0]?.thumb_path ?? null,
  };
}

export async function findScreenOwner(screenId: string): Promise<{ project: StoredProject; screen: ScreenRow } | null> {
  const all = await loadAllStoredProjects();
  for (const project of all) {
    const screen = (project.screens ?? []).find((s) => s.id === screenId);
    if (screen) return { project, screen };
  }
  return null;
}

export async function findSliceOwner(sliceId: string): Promise<{ project: StoredProject; screen: ScreenRow; slice: SliceRow } | null> {
  const all = await loadAllStoredProjects();
  for (const project of all) {
    for (const screen of project.screens ?? []) {
      const slice = (screen.slices ?? []).find((sl) => sl.id === sliceId);
      if (slice) return { project, screen, slice };
    }
  }
  return null;
}
