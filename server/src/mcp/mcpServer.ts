import fs from 'node:fs/promises';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import { pool } from '../db/pool.js';
import { config } from '../config.js';
import { findComponentExamples, listProjects, searchReferences } from '../services/searchService.js';
import type { ProjectRow, ScreenRow, SliceRow } from '../types.js';

function createVaultMcpServer(): McpServer {
  const server = new McpServer({
    name: 'design-vault',
    version: '1.0.0',
  });

  // 1. Lightweight directory of all projects in the designer's vault
  server.tool(
    'list_design_styles',
    'List all projects in the designer knowledge base with compact style metadata (niche, mood, style tags, polarity, palette, gold standard flag, DNA indexing status). Call this FIRST to pick an Anchor project without bloating context.',
    {
      gold_only: z.boolean().optional().describe('Only return gold-standard reference projects'),
      status: z.enum(['all', 'indexed', 'pending']).optional().describe('Filter by Design DNA status'),
    },
    async ({ gold_only, status }) => {
      const projects = await listProjects({
        goldOnly: gold_only,
        status: status && status !== 'all' ? status : undefined,
      });

      const compact = projects.map((p) => ({
        id: p.id,
        slug: p.slug,
        name: p.name,
        niche: p.niche,
        mood: p.mood,
        style_tags: p.style_tags,
        polarity: p.polarity,
        is_gold_standard: p.is_gold_standard,
        dna_status: p.dna_status,
        archetype: p.design_dna?.aesthetic_archetype ?? '',
        summary: p.design_dna?.summary ?? p.description,
        palette: (p.extracted_palette ?? []).slice(0, 5).map((s) => `${s.hex} (${s.role})`),
        screens: p.screen_count ?? 0,
        slices: p.slice_count ?? 0,
      }));

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                total: compact.length,
                projects: compact,
              },
              null,
              2
            ),
          },
        ],
      };
    }
  );

  // 2. Hybrid search across niches, moods, styles, and components
  server.tool(
    'search_references',
    'Search the designer vault by topic, niche, aesthetic mood, polarity (light/dark), or needed UI component. Returns ranked Anchor candidates and matching section slice IDs.',
    {
      query: z.string().optional().describe('Free-text query (e.g. "стоматология чистый премиум", "minimalist saas editorial")'),
      niche: z.string().optional().describe('Target industry or domain (e.g. "medicine", "fintech", "architecture")'),
      style_tag: z.string().optional().describe('Aesthetic keyword (e.g. "swiss", "editorial", "warm", "brutalist")'),
      polarity: z.enum(['any', 'light', 'dark', 'mixed']).optional(),
      component_type: z.string().optional().describe('Specific section or component needed (e.g. "hero", "modal", "pricing", "catalog")'),
      gold_only: z.boolean().optional(),
      limit: z.number().int().min(1).max(15).optional(),
    },
    async (args) => {
      const hits = await searchReferences({
        query: args.query,
        niche: args.niche,
        styleTag: args.style_tag,
        polarity: args.polarity,
        componentType: args.component_type,
        goldOnly: args.gold_only,
        limit: args.limit ?? 6,
      });

      const formatted = hits.map((h) => ({
        score: h.score,
        project: {
          id: h.project.id,
          slug: h.project.slug,
          name: h.project.name,
          niche: h.project.niche,
          mood: h.project.mood,
          style_tags: h.project.style_tags,
          polarity: h.project.polarity,
          is_gold_standard: h.project.is_gold_standard,
          dna_status: h.project.dna_status,
          archetype: h.project.design_dna?.aesthetic_archetype ?? '',
          summary: h.project.design_dna?.summary ?? h.project.description,
          palette: (h.project.extracted_palette ?? []).slice(0, 5),
        },
        matched_slices: h.matchedSlices,
      }));

      return {
        content: [{ type: 'text', text: JSON.stringify({ matches: formatted }, null, 2) }],
      };
    }
  );

  // 3. Full Design DNA + screen/slice map of a chosen Anchor project
  server.tool(
    'get_project_dna',
    'Fetch the complete Design DNA (exact color system, typography rules, grid, spacing rhythm, radii/surfaces, motion language, designer signature moves, anti-patterns) and the full inventory of screens & viewport slice IDs for a chosen Anchor project.',
    {
      project_id: z.string().describe('Project UUID or slug'),
    },
    async ({ project_id }) => {
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(project_id);
      const pRes = await pool.query<ProjectRow>(
        isUuid ? 'SELECT * FROM projects WHERE id = $1' : 'SELECT * FROM projects WHERE slug = $1',
        [project_id]
      );
      if (pRes.rows.length === 0) {
        return {
          isError: true,
          content: [{ type: 'text', text: `Project "${project_id}" not found.` }],
        };
      }
      const project = pRes.rows[0];

      const [screensRes, slicesRes] = await Promise.all([
        pool.query<ScreenRow>(
          'SELECT id, title, page_type, viewport, width, height, polarity, notes, sort_order FROM screens WHERE project_id = $1 ORDER BY sort_order ASC',
          [project.id]
        ),
        pool.query<SliceRow>(
          'SELECT id, screen_id, slice_index, width, height, y_start, y_end, section_type, components, caption FROM slices WHERE project_id = $1 ORDER BY screen_id, slice_index ASC',
          [project.id]
        ),
      ]);

      const slicesByScreen = new Map<string, SliceRow[]>();
      for (const s of slicesRes.rows) {
        const list = slicesByScreen.get(s.screen_id) ?? [];
        list.push(s);
        slicesByScreen.set(s.screen_id, list);
      }

      const payload = {
        project: {
          id: project.id,
          slug: project.slug,
          name: project.name,
          niche: project.niche,
          mood: project.mood,
          style_tags: project.style_tags,
          polarity: project.polarity,
          is_gold_standard: project.is_gold_standard,
          dna_status: project.dna_status,
          designer_notes: project.designer_notes,
          extracted_palette: project.extracted_palette,
          design_dna: project.design_dna,
        },
        screens: screensRes.rows.map((sc) => ({
          ...sc,
          slices: slicesByScreen.get(sc.id) ?? [],
        })),
      };

      return {
        content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
      };
    }
  );

  // 4. Visual inspection: returns actual crisp high-res WebP viewport slices as MCP Image blocks!
  server.tool(
    'get_screen_visuals',
    'Inspect crisp, high-resolution viewport slices of mockups visually. Returns real image blocks alongside metadata. Pass either specific slice_ids (up to 6) OR project_id + optional section_types (e.g. ["hero", "services", "footer"]). Use this to visually study the Anchor project before writing code.',
    {
      slice_ids: z.array(z.string()).max(6).optional().describe('Exact slice UUIDs to view (max 6 per call)'),
      project_id: z.string().optional().describe('Project UUID or slug (used if slice_ids is omitted)'),
      section_types: z.array(z.string()).optional().describe('Filter by section types such as hero, services, pricing, modal, footer'),
      limit: z.number().int().min(1).max(6).optional().describe('Max slices to return (default 4, max 6)'),
    },
    async ({ slice_ids, project_id, section_types, limit }) => {
      const maxImages = Math.min(limit ?? 4, 6);
      let rows: Array<SliceRow & { screen_title: string; page_type: string; project_name: string }> = [];

      if (slice_ids && slice_ids.length > 0) {
        const res = await pool.query(
          `SELECT sl.*, sc.title AS screen_title, sc.page_type, p.name AS project_name
           FROM slices sl
           JOIN screens sc ON sc.id = sl.screen_id
           JOIN projects p ON p.id = sl.project_id
           WHERE sl.id = ANY($1::uuid[])
           ORDER BY sc.sort_order ASC, sl.slice_index ASC
           LIMIT $2`,
          [slice_ids.slice(0, maxImages), maxImages]
        );
        rows = res.rows;
      } else if (project_id) {
        const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(project_id);
        const pRes = await pool.query<{ id: string }>(
          isUuid ? 'SELECT id FROM projects WHERE id = $1' : 'SELECT id FROM projects WHERE slug = $1',
          [project_id]
        );
        if (pRes.rows.length === 0) {
          return {
            isError: true,
            content: [{ type: 'text', text: `Project "${project_id}" not found.` }],
          };
        }
        const pid = pRes.rows[0].id;

        if (section_types && section_types.length > 0) {
          const res = await pool.query(
            `SELECT sl.*, sc.title AS screen_title, sc.page_type, p.name AS project_name
             FROM slices sl
             JOIN screens sc ON sc.id = sl.screen_id
             JOIN projects p ON p.id = sl.project_id
             WHERE sl.project_id = $1 AND LOWER(sl.section_type) = ANY($2::text[])
             ORDER BY sc.sort_order ASC, sl.slice_index ASC
             LIMIT $3`,
            [pid, section_types.map((s) => s.toLowerCase()), maxImages]
          );
          rows = res.rows;
        }

        // Fallback: pick evenly spread representative slices across the project
        if (rows.length === 0) {
          const allRes = await pool.query(
            `SELECT sl.*, sc.title AS screen_title, sc.page_type, p.name AS project_name
             FROM slices sl
             JOIN screens sc ON sc.id = sl.screen_id
             JOIN projects p ON p.id = sl.project_id
             WHERE sl.project_id = $1
             ORDER BY sc.sort_order ASC, sl.slice_index ASC`,
            [pid]
          );
          const all = allRes.rows;
          if (all.length <= maxImages) {
            rows = all;
          } else {
            const step = (all.length - 1) / (maxImages - 1);
            for (let i = 0; i < maxImages; i++) {
              rows.push(all[Math.round(i * step)]);
            }
          }
        }
      } else {
        return {
          isError: true,
          content: [{ type: 'text', text: 'Provide either slice_ids or project_id.' }],
        };
      }

      if (rows.length === 0) {
        return {
          content: [{ type: 'text', text: 'No matching screen slices found.' }],
        };
      }

      const content: Array<
        | { type: 'text'; text: string }
        | { type: 'image'; data: string; mimeType: string }
      > = [];

      for (const row of rows) {
        content.push({
          type: 'text',
          text: `Slice ${row.id} | Project: ${row.project_name} | Screen: ${row.screen_title} (${row.page_type}) | Section: ${row.section_type} | Part #${row.slice_index + 1} (${row.width}x${row.height}, y=${row.y_start}..${row.y_end})${row.caption ? ` | Caption: ${row.caption}` : ''}${row.components?.length ? ` | Components: ${row.components.join(', ')}` : ''}`,
        });

        try {
          const absPath = path.join(config.vaultDir, row.file_path);
          const buf = await fs.readFile(absPath);
          content.push({
            type: 'image',
            data: buf.toString('base64'),
            mimeType: 'image/webp',
          });
        } catch {
          content.push({
            type: 'text',
            text: `[Warning: image file missing on disk at ${row.file_path}]`,
          });
        }
      }

      return { content };
    }
  );

  // 5. Cross-project component / section pattern lookup (for secondary 20% structural inspiration)
  server.tool(
    'get_component_examples',
    'Find visual examples of a specific UI pattern or section (e.g. "modal", "pricing", "booking", "catalog", "faq", "footer") across all projects in the vault. Use ONLY for structural UX inspiration when your Anchor project lacks that pattern, then restyle strictly into the Anchor Design DNA.',
    {
      pattern: z.string().describe('Section or component name (e.g. "modal", "pricing", "form", "catalog", "team")'),
      style_filter: z.string().optional().describe('Optional style/mood keyword to stay close to the anchor vibe'),
      polarity: z.enum(['any', 'light', 'dark', 'mixed']).optional(),
      include_images: z.boolean().optional().describe('Include actual image blocks (default true, max 3 images)'),
      limit: z.number().int().min(1).max(4).optional(),
    },
    async ({ pattern, style_filter, polarity, include_images, limit }) => {
      const maxItems = Math.min(limit ?? 3, 4);
      const rows = await findComponentExamples({
        sectionOrComponent: pattern,
        styleFilter: style_filter,
        polarity,
        limit: maxItems,
      });

      if (rows.length === 0) {
        return {
          content: [{ type: 'text', text: `No component examples found for "${pattern}".` }],
        };
      }

      const content: Array<
        | { type: 'text'; text: string }
        | { type: 'image'; data: string; mimeType: string }
      > = [];

      for (const row of rows) {
        content.push({
          type: 'text',
          text: `Example Slice ${row.id} | Project: ${row.project_name} (${row.project_niche}, ${row.project_polarity}) | Screen: ${row.screen_title} | Section: ${row.section_type} | Components: ${(row.components ?? []).join(', ') || 'n/a'} | Caption: ${row.caption || 'n/a'}`,
        });

        if (include_images !== false) {
          try {
            const absPath = path.join(config.vaultDir, row.file_path);
            const buf = await fs.readFile(absPath);
            content.push({
              type: 'image',
              data: buf.toString('base64'),
              mimeType: 'image/webp',
            });
          } catch {
            // skip missing file
          }
        }
      }

      return { content };
    }
  );

  // 6. Agent-Native Indexing: list projects waiting for Design DNA extraction
  server.tool(
    'list_unindexed_projects',
    'List projects that have uploaded mockups but still need Design DNA indexing (dna_status = "pending"). Use this when the user asks to index new mockups in Design Vault using your own vision capability (zero extra API keys).',
    {},
    async () => {
      const pending = await listProjects({ status: 'pending' });
      const items = [];
      for (const p of pending) {
        const slices = await pool.query<SliceRow & { screen_title: string; page_type: string }>(
          `SELECT sl.id, sl.screen_id, sl.slice_index, sl.section_type, sl.width, sl.height, sc.title AS screen_title, sc.page_type
           FROM slices sl
           JOIN screens sc ON sc.id = sl.screen_id
           WHERE sl.project_id = $1
           ORDER BY sc.sort_order ASC, sl.slice_index ASC`,
          [p.id]
        );
        items.push({
          id: p.id,
          slug: p.slug,
          name: p.name,
          niche: p.niche,
          designer_notes: p.designer_notes,
          extracted_palette: p.extracted_palette,
          screen_count: p.screen_count,
          slices: slices.rows,
        });
      }

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({ pending_count: items.length, projects: items }, null, 2),
          },
        ],
      };
    }
  );

  // 7. Agent-Native Indexing: save extracted Design DNA + per-slice tags back into Postgres
  server.tool(
    'save_project_dna',
    'Save extracted Design DNA, metadata, and per-slice section/component tags for a project after visually inspecting its slices. Automatically marks the project as indexed so every team member can search and use it immediately.',
    {
      project_id: z.string().describe('Project UUID or slug'),
      niche: z.string().optional(),
      mood: z.string().optional(),
      style_tags: z.array(z.string()).optional(),
      polarity: z.enum(['light', 'dark', 'mixed']).optional(),
      design_dna: z.record(z.any()).describe('Structured Design DNA object (summary, aesthetic_archetype, color_system, typography, layout_and_grid, surfaces_and_radii, motion_language, signature_moves, anti_patterns, best_used_for)'),
      slice_annotations: z
        .array(
          z.object({
            slice_id: z.string(),
            section_type: z.string(),
            components: z.array(z.string()).optional(),
            caption: z.string().optional(),
          })
        )
        .optional()
        .describe('Optional per-slice semantic tags and short captions'),
    },
    async ({ project_id, niche, mood, style_tags, polarity, design_dna, slice_annotations }) => {
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(project_id);
      const pRes = await pool.query<{ id: string; name: string }>(
        isUuid ? 'SELECT id, name FROM projects WHERE id = $1' : 'SELECT id, name FROM projects WHERE slug = $1',
        [project_id]
      );
      if (pRes.rows.length === 0) {
        return {
          isError: true,
          content: [{ type: 'text', text: `Project "${project_id}" not found.` }],
        };
      }
      const pid = pRes.rows[0].id;

      await pool.query(
        `UPDATE projects
         SET niche = COALESCE(NULLIF($2, ''), niche),
             mood = COALESCE(NULLIF($3, ''), mood),
             style_tags = CASE WHEN $4::text[] IS NOT NULL AND array_length($4::text[], 1) > 0 THEN $4::text[] ELSE style_tags END,
             polarity = COALESCE($5, polarity),
             design_dna = $6::jsonb,
             dna_status = 'indexed',
             updated_at = NOW()
         WHERE id = $1`,
        [
          pid,
          niche ?? '',
          mood ?? '',
          style_tags ?? null,
          polarity ?? null,
          JSON.stringify(design_dna),
        ]
      );

      let updatedSlices = 0;
      if (slice_annotations && slice_annotations.length > 0) {
        for (const ann of slice_annotations) {
          const res = await pool.query(
            `UPDATE slices
             SET section_type = $2,
                 components = COALESCE($3::text[], components),
                 caption = COALESCE($4, caption)
             WHERE id = $1 AND project_id = $5`,
            [
              ann.slice_id,
              ann.section_type,
              ann.components ?? null,
              ann.caption ?? null,
              pid,
            ]
          );
          if ((res.rowCount ?? 0) > 0) updatedSlices++;
        }
      }

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              saved: true,
              project_id: pid,
              project_name: pRes.rows[0].name,
              dna_status: 'indexed',
              updated_slices: updatedSlices,
            }),
          },
        ],
      };
    }
  );

  return server;
}

function isAuthorized(authHeader: string | undefined, queryToken?: string): boolean {
  if (!config.apiToken) return true;
  if (queryToken && queryToken === config.apiToken) return true;
  if (!authHeader) return false;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return Boolean(match && match[1].trim() === config.apiToken);
}

export async function registerMcpRoute(app: FastifyInstance): Promise<void> {
  // Stateless Streamable HTTP MCP handler (works cleanly across Antigravity, Claude Code, Codex)
  app.all('/mcp', async (req, reply) => {
    const query = req.query as { token?: string } | undefined;
    if (!isAuthorized(req.headers.authorization, query?.token)) {
      return reply.code(401).send({
        jsonrpc: '2.0',
        error: { code: -32001, message: 'Unauthorized: invalid or missing Bearer token' },
        id: null,
      });
    }

    if (req.method === 'GET' || req.method === 'DELETE') {
      // Stateless MCP endpoint does not maintain long-lived SSE sessions
      return reply.code(405).send({
        jsonrpc: '2.0',
        error: { code: -32000, message: 'Method not allowed on stateless MCP endpoint. Use POST.' },
        id: null,
      });
    }

    const mcpServer = createVaultMcpServer();
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });

    reply.hijack();

    try {
      await mcpServer.connect(transport);
      await transport.handleRequest(req.raw, reply.raw, req.body);
    } catch (err) {
      app.log.error(err, 'MCP request handling error');
      if (!reply.raw.headersSent) {
        reply.raw.statusCode = 500;
        reply.raw.setHeader('Content-Type', 'application/json');
        reply.raw.end(
          JSON.stringify({
            jsonrpc: '2.0',
            error: { code: -32603, message: 'Internal MCP server error' },
            id: null,
          })
        );
      }
    } finally {
      await transport.close().catch(() => undefined);
      await mcpServer.close().catch(() => undefined);
    }
  });
}
