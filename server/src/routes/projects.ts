import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { config } from '../config.js';
import { processUploadedScreen } from '../services/imageProcessor.js';
import {
  ensureUniqueSlug,
  findScreenOwner,
  findSliceOwner,
  getStoredProject,
  loadAllStoredProjects,
  projectToListRow,
  rebuildCatalog,
  recomputeProjectPalette,
  saveStoredProject,
  type StoredProject,
} from '../services/vaultStore.js';
import type { DesignDNA, ScreenRow, SliceRow } from '../types.js';

export async function registerProjectRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/stats', async () => {
    const all = await loadAllStoredProjects();
    let totalScreens = 0;
    let totalSlices = 0;
    for (const p of all) {
      totalScreens += p.screens?.length ?? 0;
      for (const sc of p.screens ?? []) {
        totalSlices += sc.slices?.length ?? 0;
      }
    }

    return {
      total_projects: all.length,
      indexed_projects: all.filter((p) => p.dna_status === 'indexed').length,
      pending_projects: all.filter((p) => p.dna_status !== 'indexed').length,
      gold_projects: all.filter((p) => p.is_gold_standard).length,
      total_screens: totalScreens,
      total_slices: totalSlices,
    };
  });

  app.get<{ Querystring: { status?: string; goldOnly?: string; q?: string } }>(
    '/api/projects',
    async (req) => {
      let all = await loadAllStoredProjects();
      if (req.query.status) {
        all = all.filter((p) => p.dna_status === req.query.status);
      }
      if (req.query.goldOnly === 'true') {
        all = all.filter((p) => p.is_gold_standard);
      }
      if (req.query.q && req.query.q.trim()) {
        const q = req.query.q.trim().toLowerCase();
        all = all.filter((p) => {
          const hay = [
            p.name,
            p.slug,
            p.niche,
            p.mood,
            p.description,
            p.designer_notes,
            ...(p.style_tags ?? []),
            JSON.stringify(p.design_dna ?? {}),
          ]
            .join(' ')
            .toLowerCase();
          return hay.includes(q);
        });
      }
      return { projects: all.map(projectToListRow) };
    }
  );

  app.post<{
    Body: {
      name: string;
      description?: string;
      niche?: string;
      mood?: string;
      style_tags?: string[];
      polarity?: 'light' | 'dark' | 'mixed';
      is_gold_standard?: boolean;
      designer_notes?: string;
    };
  }>('/api/projects', async (req, reply) => {
    const body = req.body;
    if (!body?.name?.trim()) {
      return reply.code(400).send({ error: 'Project name is required' });
    }

    const now = new Date().toISOString();
    const slug = await ensureUniqueSlug(body.name);
    const project: StoredProject = {
      id: crypto.randomUUID(),
      slug,
      name: body.name.trim(),
      description: body.description?.trim() ?? '',
      niche: body.niche?.trim() ?? '',
      mood: body.mood?.trim() ?? '',
      style_tags: Array.isArray(body.style_tags) ? body.style_tags.map((t) => t.trim()).filter(Boolean) : [],
      polarity: body.polarity ?? 'light',
      is_gold_standard: Boolean(body.is_gold_standard),
      designer_notes: body.designer_notes?.trim() ?? '',
      extracted_palette: [],
      dna_status: 'pending',
      design_dna: {},
      created_at: now,
      updated_at: now,
      screens: [],
    };

    await saveStoredProject(project);
    return reply.code(201).send({ project: projectToListRow(project) });
  });

  app.get<{ Params: { id: string } }>('/api/projects/:id', async (req, reply) => {
    const project = await getStoredProject(req.params.id);
    if (!project) return reply.code(404).send({ error: 'Project not found' });
    return { project: projectToListRow(project), screens: project.screens ?? [] };
  });

  app.patch<{
    Params: { id: string };
    Body: {
      name?: string;
      description?: string;
      niche?: string;
      mood?: string;
      style_tags?: string[];
      polarity?: 'light' | 'dark' | 'mixed';
      is_gold_standard?: boolean;
      designer_notes?: string;
      dna_status?: 'pending' | 'indexed';
      design_dna?: DesignDNA;
    };
  }>('/api/projects/:id', async (req, reply) => {
    const project = await getStoredProject(req.params.id);
    if (!project) return reply.code(404).send({ error: 'Project not found' });
    const body = req.body ?? {};

    if (body.name !== undefined) project.name = body.name.trim();
    if (body.description !== undefined) project.description = body.description;
    if (body.niche !== undefined) project.niche = body.niche.trim();
    if (body.mood !== undefined) project.mood = body.mood.trim();
    if (body.style_tags !== undefined) {
      project.style_tags = body.style_tags.map((t) => t.trim()).filter(Boolean);
    }
    if (body.polarity !== undefined) project.polarity = body.polarity;
    if (body.is_gold_standard !== undefined) project.is_gold_standard = Boolean(body.is_gold_standard);
    if (body.designer_notes !== undefined) project.designer_notes = body.designer_notes;
    if (body.dna_status !== undefined) project.dna_status = body.dna_status;
    if (body.design_dna !== undefined) project.design_dna = body.design_dna;

    await saveStoredProject(project);
    return { project: projectToListRow(project) };
  });

  app.delete<{ Params: { id: string } }>('/api/projects/:id', async (req, reply) => {
    const project = await getStoredProject(req.params.id);
    if (!project) return reply.code(404).send({ error: 'Project not found' });

    const dir = path.join(config.vaultDir, 'projects', project.slug);
    await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
    await rebuildCatalog();
    return { deleted: true, id: project.id, slug: project.slug };
  });

  app.post<{ Params: { id: string } }>('/api/projects/:id/screens', async (req, reply) => {
    const project = await getStoredProject(req.params.id);
    if (!project) return reply.code(404).send({ error: 'Project not found' });

    let defaultPageType = 'landing';
    const uploadedFiles: Array<{ filename: string; buffer: Buffer }> = [];

    for await (const part of req.parts()) {
      if (part.type === 'field') {
        if (part.fieldname === 'page_type' && typeof part.value === 'string' && part.value.trim()) {
          defaultPageType = part.value.trim();
        }
      } else if (part.type === 'file') {
        const buffer = await part.toBuffer();
        if (buffer.length > 0) {
          uploadedFiles.push({
            filename: part.filename || `screen-${Date.now()}.png`,
            buffer,
          });
        }
      }
    }

    if (uploadedFiles.length === 0) {
      return reply.code(400).send({ error: 'No image files uploaded' });
    }

    let nextOrder =
      (project.screens ?? []).reduce((max, s) => Math.max(max, s.sort_order ?? 0), -1) + 1;
    const createdScreens: ScreenRow[] = [];

    for (const file of uploadedFiles) {
      const screenId = crypto.randomUUID().slice(0, 8);
      const baseName = path.basename(file.filename, path.extname(file.filename));
      const inferredPageType = inferPageTypeFromFilename(baseName, defaultPageType);

      const processed = await processUploadedScreen({
        projectSlug: project.slug,
        screenId,
        buffer: file.buffer,
        pageType: inferredPageType,
      });

      const now = new Date().toISOString();
      const slices: SliceRow[] = processed.slices.map((sl) => ({
        id: `${screenId}-s${String(sl.sliceIndex).padStart(2, '0')}`,
        screen_id: screenId,
        project_id: project.id,
        slice_index: sl.sliceIndex,
        file_path: sl.relativePath,
        width: sl.width,
        height: sl.height,
        y_start: sl.yStart,
        y_end: sl.yEnd,
        section_type: sl.sectionType,
        components: [],
        caption: '',
        created_at: now,
      }));

      const screen: ScreenRow = {
        id: screenId,
        project_id: project.id,
        title: humanizeFilename(baseName),
        page_type: inferredPageType,
        viewport: processed.viewport,
        original_filename: file.filename,
        file_path: processed.filePath,
        thumb_path: processed.thumbPath,
        width: processed.width,
        height: processed.height,
        palette: processed.palette,
        polarity: processed.polarity,
        notes: '',
        sort_order: nextOrder++,
        created_at: now,
        slices,
      };

      project.screens.push(screen);
      createdScreens.push(screen);
    }

    project.dna_status = 'pending';
    recomputeProjectPalette(project);
    await saveStoredProject(project);

    return reply.code(201).send({ screens: createdScreens });
  });

  app.patch<{
    Params: { screenId: string };
    Body: { title?: string; page_type?: string; notes?: string };
  }>('/api/screens/:screenId', async (req, reply) => {
    const found = await findScreenOwner(req.params.screenId);
    if (!found) return reply.code(404).send({ error: 'Screen not found' });
    const body = req.body ?? {};
    if (body.title !== undefined) found.screen.title = body.title.trim();
    if (body.page_type !== undefined) found.screen.page_type = body.page_type.trim();
    if (body.notes !== undefined) found.screen.notes = body.notes;
    await saveStoredProject(found.project);
    return { screen: found.screen };
  });

  app.delete<{ Params: { screenId: string } }>('/api/screens/:screenId', async (req, reply) => {
    const found = await findScreenOwner(req.params.screenId);
    if (!found) return reply.code(404).send({ error: 'Screen not found' });

    const { project, screen } = found;
    project.screens = project.screens.filter((s) => s.id !== screen.id);
    await Promise.all([
      fs.rm(path.join(config.vaultDir, screen.thumb_path), { force: true }).catch(() => undefined),
      fs
        .rm(path.join(config.vaultDir, 'projects', project.slug, 'slices', screen.id), {
          recursive: true,
          force: true,
        })
        .catch(() => undefined),
    ]);

    recomputeProjectPalette(project);
    await saveStoredProject(project);
    return { deleted: true, id: screen.id };
  });

  app.patch<{
    Params: { sliceId: string };
    Body: { section_type?: string; components?: string[]; caption?: string };
  }>('/api/slices/:sliceId', async (req, reply) => {
    const found = await findSliceOwner(req.params.sliceId);
    if (!found) return reply.code(404).send({ error: 'Slice not found' });
    const body = req.body ?? {};
    if (body.section_type !== undefined) found.slice.section_type = body.section_type.trim();
    if (body.components !== undefined) {
      found.slice.components = body.components.map((c) => c.trim()).filter(Boolean);
    }
    if (body.caption !== undefined) found.slice.caption = body.caption;
    await saveStoredProject(found.project);
    return { slice: found.slice };
  });
}

function inferPageTypeFromFilename(baseName: string, fallback: string): string {
  const lower = baseName.toLowerCase();
  if (/modal|popup|dialog|drawer|модал/.test(lower)) return 'modal';
  if (/mobile|mob|iphone|ios|android|375|390/.test(lower)) return 'mobile';
  if (/ui[-_ ]?kit|tokens|styleguide|components|компонент/.test(lower)) return 'ui-kit';
  if (/catalog|shop|store|каталог/.test(lower)) return 'catalog';
  if (/product|card|товар/.test(lower)) return 'product';
  if (/pricing|price|тариф|цен/.test(lower)) return 'inner-page';
  if (/home|main|index|landing|главн|лендинг/.test(lower)) return 'home';
  return fallback;
}

function humanizeFilename(baseName: string): string {
  return baseName.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim() || 'Untitled screen';
}
