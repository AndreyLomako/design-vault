import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { pool } from '../db/pool.js';
import { config } from '../config.js';
import { mergeProjectPalettes, processUploadedScreen } from '../services/imageProcessor.js';
import { listProjects } from '../services/searchService.js';
import type { DesignDNA, PaletteSwatch, ProjectRow, ScreenRow, SliceRow } from '../types.js';

function slugify(input: string): string {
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

async function ensureUniqueSlug(desired: string): Promise<string> {
  const base = slugify(desired);
  const existing = await pool.query('SELECT slug FROM projects WHERE slug LIKE $1', [`${base}%`]);
  const used = new Set(existing.rows.map((r: { slug: string }) => r.slug));
  if (!used.has(base)) return base;
  for (let i = 2; i < 1000; i++) {
    const candidate = `${base}-${i}`;
    if (!used.has(candidate)) return candidate;
  }
  return `${base}-${crypto.randomBytes(3).toString('hex')}`;
}

async function recomputeProjectSummary(projectId: string): Promise<void> {
  const res = await pool.query<{ palette: PaletteSwatch[]; polarity: string }>(
    'SELECT palette, polarity FROM screens WHERE project_id = $1 ORDER BY sort_order ASC',
    [projectId]
  );
  if (res.rows.length === 0) return;

  const merged = mergeProjectPalettes(res.rows.map((r) => r.palette ?? []));
  const polarities = res.rows.map((r) => r.polarity);
  const darkCount = polarities.filter((p) => p === 'dark').length;
  const lightCount = polarities.filter((p) => p === 'light').length;
  const dominantPolarity =
    darkCount > lightCount ? 'dark' : lightCount > darkCount ? 'light' : 'mixed';

  await pool.query(
    `UPDATE projects
     SET extracted_palette = $2::jsonb,
         polarity = CASE WHEN dna_status = 'pending' THEN $3 ELSE polarity END,
         updated_at = NOW()
     WHERE id = $1`,
    [projectId, JSON.stringify(merged), dominantPolarity]
  );
}

export async function registerProjectRoutes(app: FastifyInstance): Promise<void> {
  // Vault overview stats
  app.get('/api/stats', async () => {
    const [pRes, sRes, slRes] = await Promise.all([
      pool.query(`
        SELECT
          COUNT(*)::int AS total_projects,
          COUNT(*) FILTER (WHERE dna_status = 'indexed')::int AS indexed_projects,
          COUNT(*) FILTER (WHERE dna_status = 'pending')::int AS pending_projects,
          COUNT(*) FILTER (WHERE is_gold_standard = TRUE)::int AS gold_projects
        FROM projects
      `),
      pool.query('SELECT COUNT(*)::int AS total_screens FROM screens'),
      pool.query('SELECT COUNT(*)::int AS total_slices FROM slices'),
    ]);

    return {
      ...pRes.rows[0],
      total_screens: sRes.rows[0].total_screens,
      total_slices: slRes.rows[0].total_slices,
    };
  });

  // List projects
  app.get<{ Querystring: { status?: string; goldOnly?: string; q?: string } }>(
    '/api/projects',
    async (req) => {
      const projects = await listProjects({
        status: req.query.status || undefined,
        goldOnly: req.query.goldOnly === 'true',
        query: req.query.q || undefined,
      });
      return { projects };
    }
  );

  // Create project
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

    const slug = await ensureUniqueSlug(body.name);
    const result = await pool.query<ProjectRow>(
      `INSERT INTO projects (slug, name, description, niche, mood, style_tags, polarity, is_gold_standard, designer_notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [
        slug,
        body.name.trim(),
        body.description?.trim() ?? '',
        body.niche?.trim() ?? '',
        body.mood?.trim() ?? '',
        Array.isArray(body.style_tags) ? body.style_tags.map((t) => t.trim()).filter(Boolean) : [],
        body.polarity ?? 'light',
        Boolean(body.is_gold_standard),
        body.designer_notes?.trim() ?? '',
      ]
    );
    return reply.code(201).send({ project: result.rows[0] });
  });

  // Get single project with screens and slices
  app.get<{ Params: { id: string } }>('/api/projects/:id', async (req, reply) => {
    const { id } = req.params;
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
    const pRes = await pool.query<ProjectRow>(
      isUuid ? 'SELECT * FROM projects WHERE id = $1' : 'SELECT * FROM projects WHERE slug = $1',
      [id]
    );
    if (pRes.rows.length === 0) {
      return reply.code(404).send({ error: 'Project not found' });
    }
    const project = pRes.rows[0];

    const [screensRes, slicesRes] = await Promise.all([
      pool.query<ScreenRow>(
        'SELECT * FROM screens WHERE project_id = $1 ORDER BY sort_order ASC, created_at ASC',
        [project.id]
      ),
      pool.query<SliceRow>(
        'SELECT * FROM slices WHERE project_id = $1 ORDER BY screen_id, slice_index ASC',
        [project.id]
      ),
    ]);

    const slicesByScreen = new Map<string, SliceRow[]>();
    for (const sl of slicesRes.rows) {
      const arr = slicesByScreen.get(sl.screen_id) ?? [];
      arr.push(sl);
      slicesByScreen.set(sl.screen_id, arr);
    }

    const screens = screensRes.rows.map((sc) => ({
      ...sc,
      slices: slicesByScreen.get(sc.id) ?? [],
    }));

    return { project, screens };
  });

  // Update project metadata / Design DNA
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
    const { id } = req.params;
    const body = req.body ?? {};
    const fields: string[] = [];
    const values: unknown[] = [];

    const setField = (col: string, val: unknown, cast = '') => {
      values.push(val);
      fields.push(`${col} = $${values.length}${cast}`);
    };

    if (body.name !== undefined) setField('name', body.name.trim());
    if (body.description !== undefined) setField('description', body.description);
    if (body.niche !== undefined) setField('niche', body.niche.trim());
    if (body.mood !== undefined) setField('mood', body.mood.trim());
    if (body.style_tags !== undefined) {
      setField('style_tags', body.style_tags.map((t) => t.trim()).filter(Boolean));
    }
    if (body.polarity !== undefined) setField('polarity', body.polarity);
    if (body.is_gold_standard !== undefined) setField('is_gold_standard', Boolean(body.is_gold_standard));
    if (body.designer_notes !== undefined) setField('designer_notes', body.designer_notes);
    if (body.dna_status !== undefined) setField('dna_status', body.dna_status);
    if (body.design_dna !== undefined) setField('design_dna', JSON.stringify(body.design_dna), '::jsonb');

    if (fields.length === 0) {
      return reply.code(400).send({ error: 'No fields to update' });
    }

    fields.push('updated_at = NOW()');
    values.push(id);

    const res = await pool.query<ProjectRow>(
      `UPDATE projects SET ${fields.join(', ')} WHERE id = $${values.length} RETURNING *`,
      values
    );
    if (res.rows.length === 0) return reply.code(404).send({ error: 'Project not found' });
    return { project: res.rows[0] };
  });

  // Delete project (and clean files on disk)
  app.delete<{ Params: { id: string } }>('/api/projects/:id', async (req, reply) => {
    const { id } = req.params;
    const res = await pool.query('DELETE FROM projects WHERE id = $1 RETURNING id', [id]);
    if (res.rows.length === 0) return reply.code(404).send({ error: 'Project not found' });

    const projectDir = path.join(config.vaultDir, 'projects', id);
    await fs.rm(projectDir, { recursive: true, force: true }).catch(() => undefined);
    return { deleted: true, id };
  });

  // Upload one or multiple screens to a project (multipart)
  app.post<{ Params: { id: string } }>('/api/projects/:id/screens', async (req, reply) => {
    const { id: projectId } = req.params;
    const exists = await pool.query('SELECT id FROM projects WHERE id = $1', [projectId]);
    if (exists.rows.length === 0) {
      return reply.code(404).send({ error: 'Project not found' });
    }

    const maxOrderRes = await pool.query<{ max_order: number }>(
      'SELECT COALESCE(MAX(sort_order), -1)::int AS max_order FROM screens WHERE project_id = $1',
      [projectId]
    );
    let nextOrder = (maxOrderRes.rows[0]?.max_order ?? -1) + 1;

    let defaultPageType = 'landing';
    const uploadedFiles: Array<{ filename: string; buffer: Buffer; pageType?: string }> = [];

    const parts = req.parts();
    for await (const part of parts) {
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

    const createdScreens: ScreenRow[] = [];

    for (const file of uploadedFiles) {
      const screenId = crypto.randomUUID();
      const baseName = path.basename(file.filename, path.extname(file.filename));
      const inferredPageType = inferPageTypeFromFilename(baseName, defaultPageType);

      const processed = await processUploadedScreen({
        projectId,
        screenId,
        buffer: file.buffer,
        pageType: inferredPageType,
      });

      const screenRes = await pool.query<ScreenRow>(
        `INSERT INTO screens (
          id, project_id, title, page_type, viewport, original_filename,
          file_path, thumb_path, width, height, palette, polarity, sort_order
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12, $13)
        RETURNING *`,
        [
          screenId,
          projectId,
          humanizeFilename(baseName),
          inferredPageType,
          processed.viewport,
          file.filename,
          processed.filePath,
          processed.thumbPath,
          processed.width,
          processed.height,
          JSON.stringify(processed.palette),
          processed.polarity,
          nextOrder++,
        ]
      );

      const createdSlices: SliceRow[] = [];
      for (const sl of processed.slices) {
        const slRes = await pool.query<SliceRow>(
          `INSERT INTO slices (
            screen_id, project_id, slice_index, file_path,
            width, height, y_start, y_end, section_type
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
          RETURNING *`,
          [
            screenId,
            projectId,
            sl.sliceIndex,
            sl.relativePath,
            sl.width,
            sl.height,
            sl.yStart,
            sl.yEnd,
            sl.sectionType,
          ]
        );
        createdSlices.push(slRes.rows[0]);
      }

      createdScreens.push({ ...screenRes.rows[0], slices: createdSlices });
    }

    // Mark project pending re-index if new screens arrived & recompute palette
    await recomputeProjectSummary(projectId);
    await pool.query(
      `UPDATE projects SET dna_status = 'pending', updated_at = NOW() WHERE id = $1`,
      [projectId]
    );

    return reply.code(201).send({ screens: createdScreens });
  });

  // Update screen metadata
  app.patch<{
    Params: { screenId: string };
    Body: { title?: string; page_type?: string; notes?: string };
  }>('/api/screens/:screenId', async (req, reply) => {
    const { screenId } = req.params;
    const body = req.body ?? {};
    const fields: string[] = [];
    const values: unknown[] = [];

    if (body.title !== undefined) {
      values.push(body.title.trim());
      fields.push(`title = $${values.length}`);
    }
    if (body.page_type !== undefined) {
      values.push(body.page_type.trim());
      fields.push(`page_type = $${values.length}`);
    }
    if (body.notes !== undefined) {
      values.push(body.notes);
      fields.push(`notes = $${values.length}`);
    }
    if (fields.length === 0) return reply.code(400).send({ error: 'No fields to update' });

    values.push(screenId);
    const res = await pool.query<ScreenRow>(
      `UPDATE screens SET ${fields.join(', ')} WHERE id = $${values.length} RETURNING *`,
      values
    );
    if (res.rows.length === 0) return reply.code(404).send({ error: 'Screen not found' });
    return { screen: res.rows[0] };
  });

  // Delete a screen and its slices
  app.delete<{ Params: { screenId: string } }>('/api/screens/:screenId', async (req, reply) => {
    const { screenId } = req.params;
    const existing = await pool.query<{ id: string; project_id: string; file_path: string; thumb_path: string }>(
      'DELETE FROM screens WHERE id = $1 RETURNING id, project_id, file_path, thumb_path',
      [screenId]
    );
    if (existing.rows.length === 0) return reply.code(404).send({ error: 'Screen not found' });

    const { project_id, file_path, thumb_path } = existing.rows[0];
    await Promise.all([
      fs.rm(path.join(config.vaultDir, file_path), { force: true }).catch(() => undefined),
      fs.rm(path.join(config.vaultDir, thumb_path), { force: true }).catch(() => undefined),
      fs
        .rm(path.join(config.vaultDir, 'projects', project_id, 'slices', screenId), {
          recursive: true,
          force: true,
        })
        .catch(() => undefined),
    ]);

    await recomputeProjectSummary(project_id);
    return { deleted: true, id: screenId };
  });

  // Update individual slice tags/caption
  app.patch<{
    Params: { sliceId: string };
    Body: { section_type?: string; components?: string[]; caption?: string };
  }>('/api/slices/:sliceId', async (req, reply) => {
    const { sliceId } = req.params;
    const body = req.body ?? {};
    const fields: string[] = [];
    const values: unknown[] = [];

    if (body.section_type !== undefined) {
      values.push(body.section_type.trim());
      fields.push(`section_type = $${values.length}`);
    }
    if (body.components !== undefined) {
      values.push(body.components.map((c) => c.trim()).filter(Boolean));
      fields.push(`components = $${values.length}`);
    }
    if (body.caption !== undefined) {
      values.push(body.caption);
      fields.push(`caption = $${values.length}`);
    }
    if (fields.length === 0) return reply.code(400).send({ error: 'No fields to update' });

    values.push(sliceId);
    const res = await pool.query<SliceRow>(
      `UPDATE slices SET ${fields.join(', ')} WHERE id = $${values.length} RETURNING *`,
      values
    );
    if (res.rows.length === 0) return reply.code(404).send({ error: 'Slice not found' });
    return { slice: res.rows[0] };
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
