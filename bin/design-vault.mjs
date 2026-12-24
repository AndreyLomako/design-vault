#!/usr/bin/env node
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CLI_REPO_ROOT = path.resolve(__dirname, '..');
const GLOBAL_HOME = path.join(os.homedir(), '.design-vault');
const GLOBAL_CONFIG_PATH = path.join(GLOBAL_HOME, 'config.json');

function parseArgs(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const eq = token.indexOf('=');
      if (eq !== -1) {
        flags[token.slice(2, eq)] = token.slice(eq + 1);
      } else {
        const key = token.slice(2);
        const next = argv[i + 1];
        if (next && !next.startsWith('--')) {
          flags[key] = next;
          i++;
        } else {
          flags[key] = true;
        }
      }
    } else {
      positional.push(token);
    }
  }
  return { positional, flags };
}

function readJsonSafe(filePath, fallback = null) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  } catch {
    return fallback;
  }
}

function resolveVaultRoot(flags = {}) {
  if (typeof flags.vault === 'string') return path.resolve(flags.vault);
  if (process.env.DESIGN_VAULT_HOME) return path.resolve(process.env.DESIGN_VAULT_HOME);

  // Check if running directly inside a checked-out repo (not npx temp cache)
  const isNpxCache =
    CLI_REPO_ROOT.includes('_npx') || CLI_REPO_ROOT.includes('npm-cache');
  if (!isNpxCache && fs.existsSync(path.join(CLI_REPO_ROOT, 'vault', 'catalog.json'))) {
    return CLI_REPO_ROOT;
  }

  const cfg = readJsonSafe(GLOBAL_CONFIG_PATH);
  if (cfg?.vaultRoot && fs.existsSync(path.join(cfg.vaultRoot, 'vault', 'catalog.json'))) {
    return cfg.vaultRoot;
  }

  if (fs.existsSync(path.join(GLOBAL_HOME, 'vault', 'catalog.json'))) {
    return GLOBAL_HOME;
  }

  return CLI_REPO_ROOT;
}

function loadCatalog(vaultRoot) {
  const catalogPath = path.join(vaultRoot, 'vault', 'catalog.json');
  const data = readJsonSafe(catalogPath);
  if (!data || !Array.isArray(data.projects)) {
    return { version: 1, updated_at: new Date().toISOString(), project_count: 0, projects: [] };
  }
  return data;
}

function loadProject(vaultRoot, slugOrId) {
  const catalog = loadCatalog(vaultRoot);
  const entry = catalog.projects.find((p) => p.slug === slugOrId || p.id === slugOrId);
  const slug = entry?.slug ?? slugOrId;
  const projectFile = path.join(vaultRoot, 'vault', 'projects', slug, 'project.json');
  return readJsonSafe(projectFile);
}

function rebuildCatalogSync(vaultRoot) {
  const projectsDir = path.join(vaultRoot, 'vault', 'projects');
  fs.mkdirSync(projectsDir, { recursive: true });

  const entries = fs.readdirSync(projectsDir, { withFileTypes: true });
  const summaries = [];

  for (const ent of entries) {
    if (!ent.isDirectory()) continue;
    const pFile = path.join(projectsDir, ent.name, 'project.json');
    const proj = readJsonSafe(pFile);
    if (!proj) continue;

    const screens = Array.isArray(proj.screens) ? proj.screens : [];
    const slices = screens.flatMap((s) => (Array.isArray(s.slices) ? s.slices : []));
    const componentSet = new Set();
    const sectionSet = new Set();
    for (const sl of slices) {
      if (sl.section_type) sectionSet.add(sl.section_type);
      for (const c of sl.components ?? []) componentSet.add(c);
    }

    summaries.push({
      id: proj.id,
      slug: proj.slug,
      name: proj.name,
      description: proj.description ?? '',
      niche: proj.niche ?? '',
      mood: proj.mood ?? '',
      style_tags: proj.style_tags ?? [],
      polarity: proj.polarity ?? 'light',
      is_gold_standard: Boolean(proj.is_gold_standard),
      dna_status: proj.dna_status ?? 'pending',
      archetype: proj.design_dna?.aesthetic_archetype ?? '',
      summary: proj.design_dna?.summary ?? proj.description ?? '',
      best_used_for: proj.design_dna?.best_used_for ?? [],
      extracted_palette: (proj.extracted_palette ?? []).slice(0, 6),
      screen_count: screens.length,
      slice_count: slices.length,
      section_types: [...sectionSet],
      components: [...componentSet],
      cover_thumb: screens[0]?.thumb_path ?? null,
      updated_at: proj.updated_at ?? new Date().toISOString(),
    });
  }

  summaries.sort((a, b) => {
    if (a.is_gold_standard !== b.is_gold_standard) return a.is_gold_standard ? -1 : 1;
    return String(b.updated_at).localeCompare(String(a.updated_at));
  });

  const catalog = {
    version: 1,
    updated_at: new Date().toISOString(),
    project_count: summaries.length,
    projects: summaries,
  };

  fs.writeFileSync(
    path.join(vaultRoot, 'vault', 'catalog.json'),
    JSON.stringify(catalog, null, 2) + '\n',
    'utf-8'
  );
  return catalog;
}

function toPosix(p) {
  return p.split(path.sep).join('/');
}

function absSlicePath(vaultRoot, relPath) {
  return path.join(vaultRoot, 'vault', relPath);
}

function getGitRemoteUrl(dir) {
  try {
    return execFileSync('git', ['-C', dir, 'remote', 'get-url', 'origin'], {
      stdio: ['ignore', 'pipe', 'ignore'],
      encoding: 'utf-8',
    }).trim();
  } catch {
    return '';
  }
}

/* ===========================
 * COMMAND: install
 * =========================== */
async function cmdInstall(flags) {
  const providersRaw = typeof flags.providers === 'string' ? flags.providers : 'all';
  const providers =
    providersRaw === 'all'
      ? ['antigravity', 'claude', 'codex']
      : providersRaw
          .split(',')
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean);

  const scope = flags.scope === 'global' ? 'global' : 'project';
  const targetDir = typeof flags.dir === 'string' ? path.resolve(flags.dir) : process.cwd();
  const source = typeof flags.source === 'string' ? flags.source : '';

  fs.mkdirSync(GLOBAL_HOME, { recursive: true });

  let vaultRoot;
  let repoUrl = '';

  if (source && (/^(https?:\/\/|git@|ssh:\/\/)/.test(source) || source.endsWith('.git'))) {
    repoUrl = source;
    const syncDir = path.join(GLOBAL_HOME, 'repo');
    if (fs.existsSync(path.join(syncDir, '.git'))) {
      console.log(`Updating synced Design Vault repo in ${syncDir}...`);
      execFileSync('git', ['-C', syncDir, 'pull', '--ff-only'], { stdio: 'inherit' });
    } else {
      console.log(`Cloning Design Vault (shallow) into ${syncDir}...`);
      execFileSync('git', ['clone', '--depth', '1', source, syncDir], { stdio: 'inherit' });
    }
    vaultRoot = syncDir;
  } else if (source && fs.existsSync(path.resolve(source))) {
    vaultRoot = path.resolve(source);
    repoUrl = getGitRemoteUrl(vaultRoot);
  } else {
    // Check if CLI is inside a real local repo vs npx cache
    const isNpxCache = CLI_REPO_ROOT.includes('_npx') || CLI_REPO_ROOT.includes('npm-cache');
    if (isNpxCache) {
      const syncDir = path.join(GLOBAL_HOME, 'repo');
      fs.mkdirSync(syncDir, { recursive: true });
      await fsp.cp(path.join(CLI_REPO_ROOT, 'bin'), path.join(syncDir, 'bin'), { recursive: true, force: true });
      await fsp.cp(path.join(CLI_REPO_ROOT, 'skill'), path.join(syncDir, 'skill'), { recursive: true, force: true });
      if (fs.existsSync(path.join(CLI_REPO_ROOT, 'vault'))) {
        await fsp.cp(path.join(CLI_REPO_ROOT, 'vault'), path.join(syncDir, 'vault'), { recursive: true, force: true });
      }
      vaultRoot = syncDir;
    } else {
      vaultRoot = CLI_REPO_ROOT;
      repoUrl = getGitRemoteUrl(vaultRoot);
    }
  }

  fs.writeFileSync(
    GLOBAL_CONFIG_PATH,
    JSON.stringify(
      {
        vaultRoot,
        repoUrl,
        installedAt: new Date().toISOString(),
      },
      null,
      2
    ) + '\n',
    'utf-8'
  );

  const skillSrcDir = path.join(vaultRoot, 'skill', 'design-vault');
  if (!fs.existsSync(path.join(skillSrcDir, 'SKILL.md'))) {
    throw new Error(`SKILL.md not found at ${skillSrcDir}`);
  }

  const cliPath = toPosix(path.join(vaultRoot, 'bin', 'design-vault.mjs'));
  const vaultPathPosix = toPosix(path.join(vaultRoot, 'vault'));

  const destRoots = new Set();
  if (scope === 'global') {
    if (providers.includes('antigravity')) destRoots.add(path.join(os.homedir(), '.gemini', 'config', 'skills'));
    if (providers.includes('claude')) destRoots.add(path.join(os.homedir(), '.claude', 'skills'));
    if (providers.includes('codex')) destRoots.add(path.join(os.homedir(), '.codex', 'skills'));
  } else {
    if (providers.includes('antigravity') || providers.includes('codex')) {
      destRoots.add(path.join(targetDir, '.agents', 'skills'));
    }
    if (providers.includes('claude')) {
      destRoots.add(path.join(targetDir, '.claude', 'skills'));
    }
  }

  const skillTemplate = fs.readFileSync(path.join(skillSrcDir, 'SKILL.md'), 'utf-8');
  const renderedSkill = skillTemplate
    .replaceAll('{{CLI_CMD}}', `node "${cliPath}"`)
    .replaceAll('{{VAULT_DIR}}', vaultPathPosix);

  for (const destRoot of destRoots) {
    const destSkillDir = path.join(destRoot, 'design-vault');
    const destRefDir = path.join(destSkillDir, 'references');
    fs.mkdirSync(destRefDir, { recursive: true });
    fs.writeFileSync(path.join(destSkillDir, 'SKILL.md'), renderedSkill, 'utf-8');

    const srcRefDir = path.join(skillSrcDir, 'references');
    if (fs.existsSync(srcRefDir)) {
      for (const f of fs.readdirSync(srcRefDir)) {
        fs.copyFileSync(path.join(srcRefDir, f), path.join(destRefDir, f));
      }
    }
    console.log(`  [OK] Installed design-vault skill -> ${destSkillDir}`);
  }

  const catalog = loadCatalog(vaultRoot);
  console.log('');
  console.log(`Design Vault connected! (${catalog.project_count} projects in vault)`);
  console.log(`  Vault location: ${vaultRoot}`);
  console.log(`  CLI command:    node "${cliPath}"`);
  console.log('');
  console.log('Next steps inside your AI agent chat (Antigravity / Claude Code / Codex):');
  console.log('  1. /design-vault doctor   — verify agent sees the vault & slices');
  console.log('  2. /design-vault init     — pick an Anchor mockup & lock DESIGN.md for this project');
  console.log('  3. /design-vault audit    — run deterministic anti-AI-slop & token compliance test');
  console.log('  4. /design-vault critique — visual side-by-side review against designer slices');
}

/* ===========================
 * COMMAND: update
 * =========================== */
function cmdUpdate(flags) {
  const vaultRoot = resolveVaultRoot(flags);
  if (!fs.existsSync(path.join(vaultRoot, '.git'))) {
    console.log(`Vault at ${vaultRoot} is not a Git clone. Re-run 'install --source <git-url>' to sync from Git.`);
    return;
  }
  console.log(`Pulling latest mockups in ${vaultRoot}...`);
  execFileSync('git', ['-C', vaultRoot, 'pull', '--ff-only'], { stdio: 'inherit' });
  const catalog = loadCatalog(vaultRoot);
  console.log(`Updated! Vault now contains ${catalog.project_count} projects.`);
}

/* ===========================
 * COMMAND: doctor (Self-Test)
 * =========================== */
function cmdDoctor(positional, flags) {
  const vaultRoot = resolveVaultRoot(flags);
  const projectDir = positional[0] ? path.resolve(positional[0]) : process.cwd();
  const checks = [];

  const catalogPath = path.join(vaultRoot, 'vault', 'catalog.json');
  const catalogExists = fs.existsSync(catalogPath);
  checks.push({
    name: 'Vault catalog.json readable',
    ok: catalogExists,
    detail: catalogExists ? catalogPath : `Missing: ${catalogPath}`,
  });

  const catalog = catalogExists ? loadCatalog(vaultRoot) : { projects: [] };
  const indexedCount = catalog.projects.filter((p) => p.dna_status === 'indexed').length;
  const totalSlices = catalog.projects.reduce((acc, p) => acc + (p.slice_count ?? 0), 0);

  checks.push({
    name: 'Projects loaded in vault',
    ok: catalog.projects.length > 0,
    severity: catalog.projects.length > 0 ? 'ok' : 'warn',
    detail: `${catalog.projects.length} projects (${indexedCount} indexed DNA, ${totalSlices} crisp WebP slices)`,
  });

  // Verify sample WebP slices physically exist on disk
  let verifiedSlices = 0;
  let missingSlices = 0;
  for (const p of catalog.projects.slice(0, 5)) {
    const full = loadProject(vaultRoot, p.slug);
    for (const sc of full?.screens ?? []) {
      for (const sl of sc.slices ?? []) {
        const fp = absSlicePath(vaultRoot, sl.file_path);
        if (fs.existsSync(fp) && fs.statSync(fp).size > 200) verifiedSlices++;
        else missingSlices++;
      }
    }
  }
  checks.push({
    name: 'WebP slice files integrity',
    ok: missingSlices === 0,
    detail:
      verifiedSlices === 0 && missingSlices === 0
        ? 'No slices uploaded yet (upload projects via `npm run studio`)'
        : `${verifiedSlices} verified readable, ${missingSlices} missing`,
  });

  const hasAgySkill = fs.existsSync(path.join(projectDir, '.agents', 'skills', 'design-vault', 'SKILL.md'));
  const hasClaudeSkill = fs.existsSync(path.join(projectDir, '.claude', 'skills', 'design-vault', 'SKILL.md'));
  const hasGlobalSkill =
    fs.existsSync(path.join(os.homedir(), '.gemini', 'config', 'skills', 'design-vault', 'SKILL.md')) ||
    fs.existsSync(path.join(os.homedir(), '.claude', 'skills', 'design-vault', 'SKILL.md')) ||
    fs.existsSync(path.join(os.homedir(), '.codex', 'skills', 'design-vault', 'SKILL.md'));

  checks.push({
    name: 'Skill installed for agent',
    ok: hasAgySkill || hasClaudeSkill || hasGlobalSkill,
    severity: hasAgySkill || hasClaudeSkill || hasGlobalSkill ? 'ok' : 'warn',
    detail:
      [
        hasAgySkill ? '.agents/skills (Antigravity/Codex)' : '',
        hasClaudeSkill ? '.claude/skills (Claude Code)' : '',
        hasGlobalSkill ? 'global' : '',
      ]
        .filter(Boolean)
        .join(', ') || 'Not installed in current folder (run `design-vault install`)',
  });

  const hasDesignMd = fs.existsSync(path.join(projectDir, 'DESIGN.md'));
  checks.push({
    name: 'Project DESIGN.md initialized',
    ok: hasDesignMd,
    severity: hasDesignMd ? 'ok' : 'info',
    detail: hasDesignMd
      ? path.join(projectDir, 'DESIGN.md')
      : 'Not initialized yet in this project (run `/design-vault init` when starting a site)',
  });

  if (flags.json) {
    console.log(JSON.stringify({ vaultRoot, projectDir, checks }, null, 2));
  } else {
    console.log(`Design Vault Doctor (${vaultRoot})`);
    console.log('─'.repeat(60));
    for (const c of checks) {
      const tag = c.ok ? '[PASS]' : c.severity === 'warn' ? '[WARN]' : c.severity === 'info' ? '[INFO]' : '[FAIL]';
      console.log(`  ${tag} ${c.name}: ${c.detail}`);
    }
  }

  const hardFail = checks.some((c) => !c.ok && !c.severity);
  if (hardFail) process.exit(1);
}

/* ===========================
 * COMMAND: list & search
 * =========================== */
function cmdList(flags) {
  const vaultRoot = resolveVaultRoot(flags);
  const catalog = loadCatalog(vaultRoot);
  let list = catalog.projects;
  if (flags.pending) list = list.filter((p) => p.dna_status !== 'indexed');
  if (flags.gold) list = list.filter((p) => p.is_gold_standard);

  console.log(
    JSON.stringify(
      {
        vault_root: toPosix(vaultRoot),
        total: list.length,
        projects: list.map((p) => ({
          slug: p.slug,
          name: p.name,
          niche: p.niche,
          mood: p.mood,
          style_tags: p.style_tags,
          polarity: p.polarity,
          is_gold_standard: p.is_gold_standard,
          dna_status: p.dna_status,
          archetype: p.archetype,
          summary: p.summary,
          palette: (p.extracted_palette ?? []).slice(0, 5).map((s) => `${s.hex} (${s.role})`),
          screens: p.screen_count,
          slices: p.slice_count,
        })),
      },
      null,
      2
    )
  );
}

function cmdSearch(positional, flags) {
  const vaultRoot = resolveVaultRoot(flags);
  const catalog = loadCatalog(vaultRoot);
  const query = positional.join(' ').trim();
  const niche = typeof flags.niche === 'string' ? flags.niche : '';
  const style = typeof flags.style === 'string' ? flags.style : '';
  const polarity = typeof flags.polarity === 'string' ? flags.polarity : '';
  const component = typeof flags.component === 'string' ? flags.component : '';
  const limit = Number(flags.limit ?? 6);

  const terms = [query, niche, style]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
    .split(/[\s,;/]+/)
    .filter((t) => t.length >= 2);

  let projects = catalog.projects;
  if (flags.gold) projects = projects.filter((p) => p.is_gold_standard);

  const ranked = projects
    .map((p) => {
      let score = p.is_gold_standard ? 15 : 0;
      if (p.dna_status === 'indexed') score += 8;

      if (polarity && polarity !== 'any') {
        if (p.polarity === polarity) score += 12;
        else if (p.polarity === 'mixed') score += 4;
        else score -= 10;
      }

      if (niche) {
        const n = niche.toLowerCase();
        if ((p.niche || '').toLowerCase().includes(n)) score += 25;
        if ((p.best_used_for || []).join(' ').toLowerCase().includes(n)) score += 20;
      }

      if (style) {
        const st = style.toLowerCase();
        if ((p.style_tags || []).some((t) => t.toLowerCase().includes(st))) score += 22;
        if ((p.mood || '').toLowerCase().includes(st)) score += 12;
      }

      if (component) {
        const c = component.toLowerCase();
        if ((p.section_types || []).some((s) => s.toLowerCase().includes(c))) score += 16;
        if ((p.components || []).some((s) => s.toLowerCase().includes(c))) score += 16;
      }

      const hay = [
        p.name,
        p.niche,
        p.mood,
        p.description,
        p.archetype,
        p.summary,
        ...(p.style_tags ?? []),
        ...(p.best_used_for ?? []),
        ...(p.section_types ?? []),
        ...(p.components ?? []),
      ]
        .join(' ')
        .toLowerCase();

      for (const term of terms) {
        if (hay.includes(term)) score += 10;
      }

      return { score, project: p };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  console.log(JSON.stringify({ matches: ranked }, null, 2));
}

/* ===========================
 * COMMAND: dna / slices / components
 * =========================== */
function cmdDna(positional, flags) {
  const slug = positional[0];
  if (!slug) {
    console.error('Usage: design-vault dna <project-slug>');
    process.exit(1);
  }
  const vaultRoot = resolveVaultRoot(flags);
  const project = loadProject(vaultRoot, slug);
  if (!project) {
    console.error(`Project "${slug}" not found in ${vaultRoot}`);
    process.exit(1);
  }

  const enrichedScreens = (project.screens ?? []).map((sc) => ({
    id: sc.id,
    title: sc.title,
    page_type: sc.page_type,
    viewport: sc.viewport,
    width: sc.width,
    height: sc.height,
    polarity: sc.polarity,
    slices: (sc.slices ?? []).map((sl) => ({
      id: sl.id,
      slice_index: sl.slice_index,
      section_type: sl.section_type,
      components: sl.components ?? [],
      caption: sl.caption ?? '',
      width: sl.width,
      height: sl.height,
      y_range: [sl.y_start, sl.y_end],
      image_path: toPosix(absSlicePath(vaultRoot, sl.file_path)),
    })),
  }));

  console.log(
    JSON.stringify(
      {
        project: {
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
        screens: enrichedScreens,
      },
      null,
      2
    )
  );
}

function cmdSlices(positional, flags) {
  const slug = positional[0];
  if (!slug) {
    console.error('Usage: design-vault slices <project-slug> [--types hero,services,footer] [--limit 6]');
    process.exit(1);
  }
  const vaultRoot = resolveVaultRoot(flags);
  const project = loadProject(vaultRoot, slug);
  if (!project) {
    console.error(`Project "${slug}" not found.`);
    process.exit(1);
  }

  const wantedTypes =
    typeof flags.types === 'string'
      ? flags.types
          .split(',')
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean)
      : [];
  const limit = Math.min(Number(flags.limit ?? 6), 12);

  const allSlices = [];
  for (const sc of project.screens ?? []) {
    for (const sl of sc.slices ?? []) {
      allSlices.push({
        slice_id: sl.id,
        screen_title: sc.title,
        page_type: sc.page_type,
        section_type: sl.section_type,
        components: sl.components ?? [],
        caption: sl.caption ?? '',
        width: sl.width,
        height: sl.height,
        y_range: [sl.y_start, sl.y_end],
        image_path: toPosix(absSlicePath(vaultRoot, sl.file_path)),
      });
    }
  }

  let selected =
    wantedTypes.length > 0
      ? allSlices.filter((s) => wantedTypes.includes((s.section_type || '').toLowerCase()))
      : [];

  if (selected.length === 0) {
    if (allSlices.length <= limit) {
      selected = allSlices;
    } else {
      const step = (allSlices.length - 1) / (limit - 1);
      for (let i = 0; i < limit; i++) {
        selected.push(allSlices[Math.round(i * step)]);
      }
    }
  } else {
    selected = selected.slice(0, limit);
  }

  console.log(
    JSON.stringify(
      {
        project_slug: project.slug,
        project_name: project.name,
        total_slices_in_project: allSlices.length,
        selected_slices: selected,
      },
      null,
      2
    )
  );
}

function cmdComponents(positional, flags) {
  const pattern = (positional[0] || '').trim().toLowerCase();
  if (!pattern) {
    console.error('Usage: design-vault components <pattern> [--style ...] [--polarity ...] [--limit 4]');
    process.exit(1);
  }
  const vaultRoot = resolveVaultRoot(flags);
  const catalog = loadCatalog(vaultRoot);
  const styleFilter = typeof flags.style === 'string' ? flags.style.toLowerCase() : '';
  const polarity = typeof flags.polarity === 'string' ? flags.polarity.toLowerCase() : '';
  const limit = Math.min(Number(flags.limit ?? 4), 8);

  const matches = [];
  for (const summary of catalog.projects) {
    if (polarity && polarity !== 'any' && summary.polarity !== polarity) continue;
    if (styleFilter) {
      const styleHay = [summary.mood, summary.niche, ...(summary.style_tags ?? [])].join(' ').toLowerCase();
      if (!styleHay.includes(styleFilter)) continue;
    }

    const full = loadProject(vaultRoot, summary.slug);
    if (!full) continue;

    for (const sc of full.screens ?? []) {
      for (const sl of sc.slices ?? []) {
        const hit =
          (sl.section_type || '').toLowerCase().includes(pattern) ||
          (sl.caption || '').toLowerCase().includes(pattern) ||
          (sc.page_type || '').toLowerCase().includes(pattern) ||
          (sl.components ?? []).some((c) => c.toLowerCase().includes(pattern));
        if (hit) {
          matches.push({
            project_slug: full.slug,
            project_name: full.name,
            is_gold_standard: full.is_gold_standard,
            polarity: full.polarity,
            screen_title: sc.title,
            slice_id: sl.id,
            section_type: sl.section_type,
            components: sl.components ?? [],
            caption: sl.caption ?? '',
            image_path: toPosix(absSlicePath(vaultRoot, sl.file_path)),
          });
        }
      }
    }
  }

  matches.sort((a, b) => (a.is_gold_standard === b.is_gold_standard ? 0 : a.is_gold_standard ? -1 : 1));
  console.log(JSON.stringify({ pattern, matches: matches.slice(0, limit) }, null, 2));
}

/* ===========================
 * COMMAND: save-dna (Agent-Native Indexing)
 * =========================== */
function cmdSaveDna(positional, flags) {
  const slug = positional[0];
  if (!slug) {
    console.error('Usage: design-vault save-dna <project-slug> --file <dna.json>');
    process.exit(1);
  }
  const vaultRoot = resolveVaultRoot(flags);
  const project = loadProject(vaultRoot, slug);
  if (!project) {
    console.error(`Project "${slug}" not found.`);
    process.exit(1);
  }

  let rawJson = '';
  if (typeof flags.file === 'string') {
    rawJson = fs.readFileSync(path.resolve(flags.file), 'utf-8');
  } else if (typeof flags.json === 'string') {
    rawJson = flags.json;
  } else {
    rawJson = fs.readFileSync(0, 'utf-8');
  }

  const payload = JSON.parse(rawJson);

  if (payload.niche) project.niche = payload.niche;
  if (payload.mood) project.mood = payload.mood;
  if (Array.isArray(payload.style_tags) && payload.style_tags.length > 0) {
    project.style_tags = payload.style_tags;
  }
  if (payload.polarity) project.polarity = payload.polarity;
  project.design_dna = payload.design_dna ?? payload;
  project.dna_status = 'indexed';
  project.updated_at = new Date().toISOString();

  let updatedSlices = 0;
  if (Array.isArray(payload.slice_annotations)) {
    const annById = new Map(payload.slice_annotations.map((a) => [a.slice_id, a]));
    for (const sc of project.screens ?? []) {
      for (const sl of sc.slices ?? []) {
        const ann = annById.get(sl.id);
        if (ann) {
          if (ann.section_type) sl.section_type = ann.section_type;
          if (Array.isArray(ann.components)) sl.components = ann.components;
          if (typeof ann.caption === 'string') sl.caption = ann.caption;
          updatedSlices++;
        }
      }
    }
  }

  const projectFile = path.join(vaultRoot, 'vault', 'projects', project.slug, 'project.json');
  fs.writeFileSync(projectFile, JSON.stringify(project, null, 2) + '\n', 'utf-8');
  rebuildCatalogSync(vaultRoot);

  console.log(
    JSON.stringify({
      saved: true,
      slug: project.slug,
      dna_status: 'indexed',
      updated_slices: updatedSlices,
      project_file: toPosix(projectFile),
    })
  );
}

/* ===========================
 * COMMAND: audit (Deterministic Anti-AI-Slop & DESIGN.md Compliance Test)
 * =========================== */
function walkSourceFiles(dir, result = []) {
  const ignore = new Set(['node_modules', '.git', 'dist', 'build', '.next', '.nuxt', '.agents', '.claude', 'vault', 'coverage']);
  const exts = new Set(['.css', '.scss', '.html', '.tsx', '.jsx', '.vue', '.svelte', '.astro']);

  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ignore.has(ent.name)) continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      walkSourceFiles(full, result);
    } else if (exts.has(path.extname(ent.name).toLowerCase())) {
      result.push(full);
    }
  }
  return result;
}

function cmdAudit(positional, flags) {
  const targetDir = positional[0] ? path.resolve(positional[0]) : process.cwd();
  const vaultRoot = resolveVaultRoot(flags);
  const catalog = loadCatalog(vaultRoot);

  const issues = [];
  const addIssue = (severity, rule, message, file = '') => {
    issues.push({ severity, rule, message, file: file ? toPosix(path.relative(targetDir, file)) : '' });
  };

  // 1. DESIGN.md presence & real Anchor verification
  const designMdPath = path.join(targetDir, 'DESIGN.md');
  let designMd = '';
  let designMdLower = '';

  if (!fs.existsSync(designMdPath)) {
    addIssue(
      'P0',
      'missing-design-md',
      'DESIGN.md not found in project root. Run `/design-vault init` first to lock 1 designer Anchor project before writing UI!'
    );
  } else {
    designMd = fs.readFileSync(designMdPath, 'utf-8');
    designMdLower = designMd.toLowerCase();

    const anchorMatch = designMd.match(/anchor[_\s-]*slug\**\s*:\**\s*`?([a-z0-9-]+)`?/i);
    if (!anchorMatch) {
      addIssue(
        'P0',
        'missing-anchor-lock',
        'DESIGN.md does not declare an `Anchor-Slug: <project-slug>` from Design Vault.'
      );
    } else if (catalog.projects.length > 0) {
      const slug = anchorMatch[1].toLowerCase();
      if (!catalog.projects.some((p) => p.slug === slug)) {
        addIssue(
          'P1',
          'unknown-anchor-slug',
          `Anchor slug "${slug}" in DESIGN.md was not found in vault/catalog.json. Run \`design-vault update\` or verify slug.`
        );
      }
    }
  }

  const files = walkSourceFiles(targetDir);
  if (files.length === 0) {
    addIssue('P1', 'no-ui-files', 'No UI source files (.html/.css/.tsx/.jsx/.vue/.svelte) found to audit.');
  }

  const allowsPurpleGradient =
    designMdLower.includes('allow-ai-gradient') ||
    designMdLower.includes('purple gradient') ||
    designMdLower.includes('#6366f1') ||
    designMdLower.includes('#8b5cf6');
  const allowsGlass = designMdLower.includes('glassmorphism') && !designMdLower.includes('zero glassmorphism') && !designMdLower.includes('no glassmorphism');

  const slopGradientPatterns = [
    /\b(from|via|to)-(purple|indigo|violet|fuchsia)-(400|500|600|700)\b/gi,
    /linear-gradient\([^)]*(#6366f1|#8b5cf6|#a855f7|#ec4899|rgb\(\s*139,\s*92,\s*246)/gi,
  ];

  const placeholderPatterns = [
    /\blorem ipsum\b/i,
    /\bacme corp\b/i,
    /\brevolutionize your\b/i,
    /\bsupercharge your\b/i,
    /\bjohn doe\b/i,
  ];

  const emojiSlopPattern = /<h[1-3][^>]*>[^<]*[🚀✨🔥💡⚡🎯][^<]*<\/h[1-3]>/gi;

  let cssTokenDeclarations = 0;
  let cssTokenUsages = 0;
  const radiusVariants = new Set();

  for (const file of files) {
    const content = fs.readFileSync(file, 'utf-8');

    // Token declarations & usage
    const declMatches = content.match(/--[a-z][a-z0-9-]*\s*:/g);
    if (declMatches) cssTokenDeclarations += declMatches.length;
    const varMatches = content.match(/var\(--[a-z][a-z0-9-]*/g);
    if (varMatches) cssTokenUsages += varMatches.length;

    // Slop gradients
    if (!allowsPurpleGradient) {
      for (const re of slopGradientPatterns) {
        const hit = content.match(re);
        if (hit) {
          addIssue(
            'P0',
            'ai-slop-gradient',
            `Detected cliché AI purple/indigo gradient (${hit[0]}), not authorized by Anchor DESIGN.md.`,
            file
          );
          break;
        }
      }
    }

    // Excessive glassmorphism blur orbs
    if (!allowsGlass && /blur-3xl[\s\S]{0,80}(purple|indigo|pink|cyan|violet)/i.test(content)) {
      addIssue(
        'P0',
        'ai-slop-glow-orb',
        'Detected decorative glowing blur-3xl background orb (classic AI slop). Remove unless present in Anchor mockup.',
        file
      );
    }

    // Placeholders
    for (const re of placeholderPatterns) {
      const hit = content.match(re);
      if (hit) {
        addIssue('P1', 'placeholder-copy', `Generic placeholder copy detected: "${hit[0]}". Replace with authentic domain copy.`, file);
      }
    }

    // Decorative emojis in headings
    if (emojiSlopPattern.test(content)) {
      addIssue('P2', 'emoji-heading-slop', 'Decorative emoji detected inside heading tag (h1-h3).', file);
    }

    // Collect Tailwind border-radius sprawl
    const radii = content.match(/\brounded-(none|sm|md|lg|xl|2xl|3xl)\b/g);
    if (radii) {
      for (const r of radii) radiusVariants.add(r);
    }
  }

  if (files.length > 0 && cssTokenDeclarations < 3) {
    addIssue(
      'P1',
      'missing-css-tokens',
      `Found only ${cssTokenDeclarations} CSS custom properties (--token). Lock the Anchor's palette, typography, and spacing into :root / @theme CSS variables.`
    );
  }

  if (files.length > 0 && cssTokenDeclarations >= 3 && cssTokenUsages === 0) {
    addIssue('P2', 'unused-css-tokens', 'CSS variables were declared but never referenced via var(--...).');
  }

  if (radiusVariants.size >= 5) {
    addIssue(
      'P1',
      'inconsistent-radii',
      `Radius sprawl detected (${[...radiusVariants].join(', ')}). Stick to 1-2 consistent radii from your Anchor's Design DNA.`
    );
  }

  const p0 = issues.filter((i) => i.severity === 'P0').length;
  const p1 = issues.filter((i) => i.severity === 'P1').length;
  const p2 = issues.filter((i) => i.severity === 'P2').length;
  const score = Math.max(0, 100 - p0 * 25 - p1 * 10 - p2 * 4);
  const passed = p0 === 0;

  if (flags.json) {
    console.log(JSON.stringify({ passed, score, files_scanned: files.length, p0, p1, p2, issues }, null, 2));
  } else {
    console.log(`Design Vault Anti-Slop Audit — ${targetDir}`);
    console.log('─'.repeat(64));
    console.log(`  Score: ${score}/100 | Files scanned: ${files.length} | P0: ${p0}, P1: ${p1}, P2: ${p2}`);
    if (issues.length === 0) {
      console.log('  [PASS] Zero AI-slop or DESIGN.md violations detected!');
    } else {
      for (const iss of issues) {
        const loc = iss.file ? ` (${iss.file})` : '';
        console.log(`  [${iss.severity}] ${iss.rule}${loc}: ${iss.message}`);
      }
    }
  }

  if (!passed) process.exit(1);
}

/* ===========================
 * COMMAND: studio (Local zero-Docker Web UI)
 * =========================== */
function cmdStudio(flags) {
  const vaultRoot = resolveVaultRoot(flags);
  const serverEntry = path.join(vaultRoot, 'server', 'dist', 'index.js');
  if (!fs.existsSync(serverEntry)) {
    console.error('Web Studio is not built yet. Run `npm run setup:studio` in the Design Vault repo first.');
    process.exit(1);
  }
  const child = spawn(process.execPath, [serverEntry], {
    cwd: vaultRoot,
    stdio: 'inherit',
    env: {
      ...process.env,
      VAULT_ROOT: vaultRoot,
    },
  });
  child.on('exit', (code) => process.exit(code ?? 0));
}

function printHelp() {
  console.log(`design-vault — Git-first designer mockup library & anti-AI-slop toolkit

Usage:
  design-vault install [--providers antigravity,claude,codex|all] [--scope project|global] [--source <git-url|path>] [--dir <path>]
  design-vault update                                          Pull latest mockups from Git
  design-vault doctor [project-dir]                            Verify vault, WebP slices & skill install
  design-vault list [--pending] [--gold]                       List all designer projects in catalog
  design-vault search [query] [--niche ...] [--style ...] [--polarity light|dark] [--component ...] [--gold]
  design-vault dna <slug>                                      Get full Design DNA + all slice image paths
  design-vault slices <slug> [--types hero,services,footer]    Get up to 6 crisp WebP slice paths
  design-vault components <pattern> [--style ...] [--limit 4]  Find UX pattern examples (modal/pricing/form)
  design-vault save-dna <slug> --file <dna.json>               Save extracted Design DNA & rebuild catalog
  design-vault audit [project-dir]                             Run deterministic Anti-AI-Slop & DESIGN.md test
  design-vault studio                                          Launch local Web Studio UI (zero Docker)
`);
}

async function main() {
  const { positional, flags } = parseArgs(process.argv.slice(2));
  const cmd = positional[0];
  const rest = positional.slice(1);

  switch (cmd) {
    case 'install':
      await cmdInstall(flags);
      break;
    case 'update':
      cmdUpdate(flags);
      break;
    case 'doctor':
      cmdDoctor(rest, flags);
      break;
    case 'list':
      cmdList(flags);
      break;
    case 'search':
      cmdSearch(rest, flags);
      break;
    case 'dna':
      cmdDna(rest, flags);
      break;
    case 'slices':
      cmdSlices(rest, flags);
      break;
    case 'components':
      cmdComponents(rest, flags);
      break;
    case 'save-dna':
      cmdSaveDna(rest, flags);
      break;
    case 'audit':
      cmdAudit(rest, flags);
      break;
    case 'studio':
      cmdStudio(flags);
      break;
    case 'help':
    case '--help':
    case '-h':
    case undefined:
      printHelp();
      break;
    default:
      console.error(`Unknown command: ${cmd}\n`);
      printHelp();
      process.exit(1);
  }
}

main().catch((err) => {
  console.error(err?.message || err);
  process.exit(1);
});
