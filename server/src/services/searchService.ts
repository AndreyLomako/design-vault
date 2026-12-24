import { pool } from '../db/pool.js';
import type { ProjectRow, SliceRow } from '../types.js';

export interface SearchFilters {
  query?: string;
  niche?: string;
  polarity?: string;
  styleTag?: string;
  componentType?: string;
  goldOnly?: boolean;
  limit?: number;
}

export async function listProjects(filters: {
  status?: string;
  goldOnly?: boolean;
  query?: string;
} = {}): Promise<ProjectRow[]> {
  const conditions: string[] = [];
  const values: unknown[] = [];

  if (filters.status) {
    values.push(filters.status);
    conditions.push(`p.dna_status = $${values.length}`);
  }
  if (filters.goldOnly) {
    conditions.push(`p.is_gold_standard = TRUE`);
  }
  if (filters.query && filters.query.trim()) {
    values.push(`%${filters.query.trim().toLowerCase()}%`);
    const idx = values.length;
    conditions.push(`(
      LOWER(p.name) LIKE $${idx}
      OR LOWER(p.niche) LIKE $${idx}
      OR LOWER(p.mood) LIKE $${idx}
      OR LOWER(p.description) LIKE $${idx}
      OR LOWER(p.designer_notes) LIKE $${idx}
      OR LOWER(array_to_string(p.style_tags, ' ')) LIKE $${idx}
      OR LOWER(p.design_dna::text) LIKE $${idx}
    )`);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const sql = `
    SELECT
      p.*,
      COUNT(DISTINCT sc.id)::int AS screen_count,
      COUNT(DISTINCT sl.id)::int AS slice_count,
      (
        SELECT sc2.thumb_path
        FROM screens sc2
        WHERE sc2.project_id = p.id
        ORDER BY sc2.sort_order ASC, sc2.created_at ASC
        LIMIT 1
      ) AS cover_thumb
    FROM projects p
    LEFT JOIN screens sc ON sc.project_id = p.id
    LEFT JOIN slices sl ON sl.project_id = p.id
    ${where}
    GROUP BY p.id
    ORDER BY p.is_gold_standard DESC, p.updated_at DESC
  `;

  const result = await pool.query<ProjectRow>(sql, values);
  return result.rows;
}

export async function searchReferences(filters: SearchFilters): Promise<
  Array<{
    project: ProjectRow;
    score: number;
    matchedSlices: Array<Pick<SliceRow, 'id' | 'screen_id' | 'section_type' | 'components' | 'caption' | 'width' | 'height'>>;
  }>
> {
  const projects = await listProjects({ goldOnly: filters.goldOnly });
  const terms = [filters.query, filters.niche, filters.styleTag]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
    .split(/[\s,;/]+/)
    .filter((t) => t.length >= 2);

  const scored = projects
    .map((project) => {
      let score = project.is_gold_standard ? 15 : 0;
      if (project.dna_status === 'indexed') score += 8;

      if (filters.polarity && filters.polarity !== 'any') {
        if (project.polarity === filters.polarity) score += 12;
        else if (project.polarity === 'mixed') score += 4;
        else score -= 10;
      }

      if (filters.niche) {
        const n = filters.niche.toLowerCase();
        if (project.niche.toLowerCase().includes(n)) score += 25;
        if (JSON.stringify(project.design_dna?.best_used_for ?? []).toLowerCase().includes(n)) {
          score += 20;
        }
      }

      if (filters.styleTag) {
        const st = filters.styleTag.toLowerCase();
        if (project.style_tags.some((t) => t.toLowerCase().includes(st))) score += 22;
        if (project.mood.toLowerCase().includes(st)) score += 12;
      }

      const haystack = [
        project.name,
        project.niche,
        project.mood,
        project.description,
        project.designer_notes,
        project.style_tags.join(' '),
        JSON.stringify(project.design_dna ?? {}),
      ]
        .join(' ')
        .toLowerCase();

      for (const term of terms) {
        if (haystack.includes(term)) score += 10;
      }

      return { project, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, filters.limit ?? 8);

  const results = [];
  for (const item of scored) {
    const sliceParams: unknown[] = [item.project.id];
    let sliceWhere = 'project_id = $1';
    if (filters.componentType) {
      sliceParams.push(filters.componentType.toLowerCase());
      sliceWhere += ` AND (LOWER(section_type) LIKE '%' || $2 || '%' OR EXISTS (SELECT 1 FROM unnest(components) c WHERE LOWER(c) LIKE '%' || $2 || '%'))`;
    }

    const slicesRes = await pool.query<SliceRow>(
      `SELECT id, screen_id, section_type, components, caption, width, height
       FROM slices
       WHERE ${sliceWhere}
       ORDER BY slice_index ASC
       LIMIT 8`,
      sliceParams
    );

    results.push({
      project: item.project,
      score: item.score,
      matchedSlices: slicesRes.rows,
    });
  }

  return results;
}

export async function findComponentExamples(params: {
  sectionOrComponent: string;
  styleFilter?: string;
  polarity?: string;
  limit?: number;
}) {
  const q = `%${params.sectionOrComponent.trim().toLowerCase()}%`;
  const values: unknown[] = [q];
  const conditions = [
    `(LOWER(sl.section_type) LIKE $1 OR LOWER(sl.caption) LIKE $1 OR EXISTS (SELECT 1 FROM unnest(sl.components) c WHERE LOWER(c) LIKE $1) OR LOWER(sc.page_type) LIKE $1)`,
  ];

  if (params.styleFilter) {
    values.push(`%${params.styleFilter.trim().toLowerCase()}%`);
    const idx = values.length;
    conditions.push(`(LOWER(p.mood) LIKE $${idx} OR LOWER(array_to_string(p.style_tags, ' ')) LIKE $${idx} OR LOWER(p.niche) LIKE $${idx})`);
  }

  if (params.polarity && params.polarity !== 'any') {
    values.push(params.polarity);
    conditions.push(`p.polarity = $${values.length}`);
  }

  values.push(params.limit ?? 6);
  const limitIdx = values.length;

  const sql = `
    SELECT
      sl.*,
      sc.title AS screen_title,
      sc.page_type AS screen_page_type,
      p.name AS project_name,
      p.slug AS project_slug,
      p.niche AS project_niche,
      p.style_tags AS project_style_tags,
      p.polarity AS project_polarity,
      p.is_gold_standard
    FROM slices sl
    JOIN screens sc ON sc.id = sl.screen_id
    JOIN projects p ON p.id = sl.project_id
    WHERE ${conditions.join(' AND ')}
    ORDER BY p.is_gold_standard DESC, sl.created_at DESC
    LIMIT $${limitIdx}
  `;

  const res = await pool.query(sql, values);
  return res.rows;
}
