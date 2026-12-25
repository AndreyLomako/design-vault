#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';

const DEFAULT_REPO_URL = 'https://github.com/AndreyLomako/design-vault.git';
const DEFAULT_BRANCH = 'main';
const SYNC_TTL_MS = 15 * 60 * 1000; // Auto-refresh from GitHub every 15 min
const IMAGE_EXTS = new Set(['.webp', '.png', '.jpg', '.jpeg', '.avif']);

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

function toPosix(p) {
  return p.split(path.sep).join('/');
}

function normalizeRepoUrl(raw) {
  const val = (raw || DEFAULT_REPO_URL).trim();
  if (/^github:[^/\s]+\/[^/\s]+$/i.test(val)) {
    const slug = val.replace(/^github:/i, '').replace(/\.git$/i, '');
    return `https://github.com/${slug}.git`;
  }
  return val;
}

function parseGitHubSlug(repoUrl) {
  const m =
    repoUrl.match(/github\.com[/:]([^/\s]+)\/([^/\s#?]+?)(?:\.git)?$/i) ||
    repoUrl.match(/^github:([^/\s]+)\/([^/\s#?]+?)(?:\.git)?$/i);
  if (!m) return null;
  return { owner: m[1], repo: m[2] };
}

function readJsonSafe(filePath, fallback = null) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  } catch {
    return fallback;
  }
}

function getCacheRoot() {
  const envCache = process.env.DESIGN_VAULT_CACHE;
  if (envCache) return path.resolve(envCache);
  const homeCache = path.join(os.homedir(), '.design-vault', 'cache');
  try {
    fs.mkdirSync(homeCache, { recursive: true });
    return homeCache;
  } catch {
    const tmpCache = path.join(os.tmpdir(), 'design-vault-cache');
    fs.mkdirSync(tmpCache, { recursive: true });
    return tmpCache;
  }
}

function hasGit() {
  try {
    execFileSync('git', ['--version'], { stdio: 'ignore', timeout: 5000 });
    return true;
  } catch {
    return false;
  }
}

function getGitOrigin(repoDir) {
  try {
    return execFileSync('git', ['-C', repoDir, 'remote', 'get-url', 'origin'], {
      encoding: 'utf-8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 5000,
    }).trim();
  } catch {
    return '';
  }
}

function isMobileImage(relPath) {
  const base = path.basename(relPath, path.extname(relPath)).toLowerCase();
  return /(^|[-_\s])(360|375|390|414|428|mob|mobile|phone|iphone)([-_\s]|$)/i.test(base);
}

function collectImages(dir, baseDir, out = []) {
  const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const ent of entries) {
    if (ent.name.startsWith('.')) continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      collectImages(full, baseDir, out);
    } else if (IMAGE_EXTS.has(path.extname(ent.name).toLowerCase())) {
      const stat = fs.statSync(full);
      out.push({
        file: toPosix(path.relative(baseDir, full)),
        size_kb: Math.max(1, Math.round(stat.size / 1024)),
      });
    }
  }
  return out;
}

function isPlaceholderValue(raw) {
  const v = (raw || '').trim();
  if (!v) return true;
  if (/^<[^<>]+>$/.test(v)) return true;
  if (/^(light|dark|mixed)\s*\|/i.test(v)) return true;
  if (/^(airy|balanced|dense)\s*\|/i.test(v)) return true;
  return false;
}

function extractDnaField(dnaText, names) {
  for (const name of names) {
    const re = new RegExp(`^\\s*[-*]?\\s*\\**${name}\\**\\s*:\\**\\s*(.+)$`, 'im');
    const m = dnaText.match(re);
    if (m) {
      const val = m[1].trim();
      return isPlaceholderValue(val) ? '' : val;
    }
  }
  return '';
}

function extractDnaMeta(dnaText) {
  const summary = extractDnaField(dnaText, ['Summary', 'Vibe', 'Visual-Direction']);
  const polarityRaw = extractDnaField(dnaText, ['Polarity']);
  const polarityMatch = polarityRaw.toLowerCase().match(/\b(light|dark|mixed)\b/);
  const polarity = polarityMatch ? polarityMatch[1] : '';
  const archetype = extractDnaField(dnaText, ['Archetype', 'Style']).replace(/`/g, '').trim();
  const geometry = extractDnaField(dnaText, ['Geometry']).replace(/`/g, '').trim();
  const densityRaw = extractDnaField(dnaText, ['Density']);
  const densityMatch = densityRaw.toLowerCase().match(/\b(airy|balanced|dense)\b/);
  const density = densityMatch ? densityMatch[1] : densityRaw.replace(/`/g, '').trim();
  const tagsRaw = extractDnaField(dnaText, ['Tags']);
  const tags = tagsRaw
    ? tagsRaw
        .split(/[,;|]/)
        .map((t) => t.replace(/`/g, '').trim().toLowerCase())
        .filter((t) => t && !isPlaceholderValue(t))
    : [];
  const bestFor = extractDnaField(dnaText, ['Best-For', 'Best For']);

  return { summary, polarity, archetype, geometry, density, tags, best_for: bestFor };
}

function buildLocalIndex(refsDir) {
  if (!fs.existsSync(refsDir)) {
    return { project_count: 0, total_images: 0, total_size_mb: 0, projects: [] };
  }
  const existing = readJsonSafe(path.join(refsDir, 'index.json'));
  const entries = fs.readdirSync(refsDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  const projects = [];
  let totalImages = 0;
  let totalKb = 0;

  for (const ent of entries) {
    if (!ent.isDirectory() || ent.name.startsWith('.')) continue;
    const projDir = path.join(refsDir, ent.name);
    const images = collectImages(projDir, refsDir);
    if (images.length === 0) continue;

    let notes = '';
    for (const noteName of ['notes.txt', 'notes.md', 'README.md']) {
      const notePath = path.join(projDir, noteName);
      if (fs.existsSync(notePath)) {
        notes = fs.readFileSync(notePath, 'utf-8').trim();
        break;
      }
    }

    const dnaPath = path.join(projDir, 'dna.md');
    const hasDna = fs.existsSync(dnaPath);
    let dnaMeta = { summary: '', polarity: '', archetype: '', geometry: '', density: '', tags: [], best_for: '' };
    if (hasDna) {
      dnaMeta = extractDnaMeta(fs.readFileSync(dnaPath, 'utf-8'));
    }

    const projKb = images.reduce((s, i) => s + i.size_kb, 0);
    totalImages += images.length;
    totalKb += projKb;

    projects.push({
      id: ent.name,
      image_count: images.length,
      size_mb: Number((projKb / 1024).toFixed(2)),
      has_dna: hasDna,
      dna_file: hasDna ? toPosix(path.relative(refsDir, dnaPath)) : null,
      polarity: dnaMeta.polarity,
      archetype: dnaMeta.archetype,
      geometry: dnaMeta.geometry,
      density: dnaMeta.density,
      tags: dnaMeta.tags,
      best_for: dnaMeta.best_for,
      notes: notes || dnaMeta.summary,
      images: images.map((i) => i.file),
    });
  }

  if (projects.length === 0 && existing && Array.isArray(existing.projects)) {
    return existing;
  }

  return {
    updated_at: new Date().toISOString(),
    project_count: projects.length,
    total_images: totalImages,
    total_size_mb: Number((totalKb / 1024).toFixed(2)),
    projects,
  };
}

async function fetchToFile(url, destPath) {
  const res = await fetch(url, { headers: { 'User-Agent': 'design-vault-skill' } });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${url}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  fs.writeFileSync(destPath, buf);
}

/**
 * Resolve & sync the references vault.
 * Default: always pulls from GitHub (git clone/pull -> HTTPS raw fallback).
 * Local override (--vault or DESIGN_VAULT_HOME) is only for explicit dev/test usage.
 */
async function resolveVault(flags = {}, { forceSync = false } = {}) {
  const explicitLocal = typeof flags.vault === 'string' ? flags.vault : process.env.DESIGN_VAULT_HOME;
  if (explicitLocal) {
    const localRoot = path.resolve(explicitLocal);
    const refsDir = path.join(localRoot, 'references');
    return {
      mode: 'local-override',
      source: toPosix(localRoot),
      refsDir,
      index: buildLocalIndex(refsDir),
    };
  }

  const repoUrl = normalizeRepoUrl(flags.repo || process.env.DESIGN_VAULT_REPO || DEFAULT_REPO_URL);
  const branch = (flags.branch || process.env.DESIGN_VAULT_BRANCH || DEFAULT_BRANCH).trim();
  const cacheRoot = getCacheRoot();
  const repoDir = path.join(cacheRoot, 'repo');
  const metaPath = path.join(cacheRoot, 'sync-meta.json');
  const meta = readJsonSafe(metaPath, {});
  const isFresh =
    !forceSync &&
    meta.repoUrl === repoUrl &&
    meta.branch === branch &&
    typeof meta.syncedAt === 'number' &&
    Date.now() - meta.syncedAt < SYNC_TTL_MS;

  // 1. Primary transport: Git shallow clone + ff-only pull (works for public & private repos)
  if (hasGit()) {
    const hasExistingGit = fs.existsSync(path.join(repoDir, '.git'));
    const sameOrigin = hasExistingGit && getGitOrigin(repoDir) === repoUrl;

    if (sameOrigin && isFresh && fs.existsSync(path.join(repoDir, 'references'))) {
      const refsDir = path.join(repoDir, 'references');
      return { mode: 'git', source: repoUrl, branch, refsDir, index: buildLocalIndex(refsDir) };
    }

    try {
      if (sameOrigin) {
        execFileSync('git', ['-C', repoDir, 'pull', '--ff-only', 'origin', branch], {
          stdio: ['ignore', 'ignore', 'pipe'],
          timeout: 20000,
        });
      } else {
        fs.rmSync(repoDir, { recursive: true, force: true });
        try {
          execFileSync('git', ['clone', '--depth', '1', '--branch', branch, repoUrl, repoDir], {
            stdio: ['ignore', 'ignore', 'pipe'],
            timeout: 30000,
          });
        } catch {
          // Fallback without explicit --branch if repo uses master or another default branch
          fs.rmSync(repoDir, { recursive: true, force: true });
          execFileSync('git', ['clone', '--depth', '1', repoUrl, repoDir], {
            stdio: ['ignore', 'ignore', 'pipe'],
            timeout: 30000,
          });
        }
      }

      fs.writeFileSync(
        metaPath,
        JSON.stringify({ mode: 'git', repoUrl, branch, syncedAt: Date.now() }, null, 2) + '\n',
        'utf-8'
      );
      const refsDir = path.join(repoDir, 'references');
      return { mode: 'git', source: repoUrl, branch, refsDir, index: buildLocalIndex(refsDir) };
    } catch (gitErr) {
      // If we already have a cached git checkout from the same remote, keep working offline
      if (sameOrigin && fs.existsSync(path.join(repoDir, 'references'))) {
        console.error(`[design-vault] Warning: git pull failed (${gitErr.message.trim()}); using cached GitHub copy.`);
        const refsDir = path.join(repoDir, 'references');
        return { mode: 'git-cached', source: repoUrl, branch, refsDir, index: buildLocalIndex(refsDir) };
      }
      // Otherwise fall through to HTTPS GitHub Raw fallback
    }
  }

  // 2. Fallback transport: GitHub Raw HTTPS (works without git installed on public repos)
  const gh = parseGitHubSlug(repoUrl);
  if (!gh) {
    throw new Error(`Unable to sync "${repoUrl}" via git, and URL is not a GitHub repository for HTTPS fallback.`);
  }

  const rawBase = `https://raw.githubusercontent.com/${gh.owner}/${gh.repo}/${branch}/references`;
  const rawRefsDir = path.join(cacheRoot, 'raw', 'references');
  const rawIndexPath = path.join(rawRefsDir, 'index.json');

  if (!isFresh || !fs.existsSync(rawIndexPath)) {
    try {
      await fetchToFile(`${rawBase}/index.json`, rawIndexPath);
      fs.writeFileSync(
        metaPath,
        JSON.stringify({ mode: 'github-raw', repoUrl, branch, syncedAt: Date.now() }, null, 2) + '\n',
        'utf-8'
      );
    } catch (fetchErr) {
      if (!fs.existsSync(rawIndexPath)) {
        throw new Error(`Failed to fetch mockups from GitHub (${rawBase}/index.json): ${fetchErr.message}`);
      }
      console.error(`[design-vault] Warning: GitHub fetch failed (${fetchErr.message}); using cached index.`);
    }
  }

  const index = readJsonSafe(rawIndexPath, { project_count: 0, total_images: 0, total_size_mb: 0, projects: [] });
  return { mode: 'github-raw', source: repoUrl, branch, rawBase, refsDir: rawRefsDir, index };
}

async function ensureProjectFiles(vault, project) {
  if (vault.mode !== 'github-raw') return;
  const targets = [];
  if (project.dna_file) targets.push(project.dna_file);
  for (const rel of project.images) targets.push(rel);

  await Promise.all(
    targets.map(async (rel) => {
      const dest = path.join(vault.refsDir, rel);
      if (!fs.existsSync(dest) || fs.statSync(dest).size < 10) {
        await fetchToFile(`${vault.rawBase}/${rel}`, dest);
      }
    })
  );
}

/* ===========================
 * Commands: list / preview / show / update / doctor / audit
 * =========================== */
function splitCsv(val) {
  if (typeof val !== 'string') return [];
  return val
    .split(/[,;|]/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

function shuffleInPlace(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function interleaveByArchetype(items) {
  const buckets = new Map();
  for (const item of items) {
    const key = item.archetype || item.polarity || 'other';
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(item);
  }
  const queues = [...buckets.values()];
  const out = [];
  let added = true;
  while (added) {
    added = false;
    for (const q of queues) {
      if (q.length > 0) {
        out.push(q.shift());
        added = true;
      }
    }
  }
  return out;
}

function projectSearchBlob(p) {
  return [
    p.id,
    p.polarity,
    p.archetype,
    p.geometry,
    p.density,
    ...(Array.isArray(p.tags) ? p.tags : []),
    p.best_for,
    p.notes,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

function formatListEntry(p, vault, refsRoot) {
  const desktopFirst = p.images.find((img) => !isMobileImage(img)) || p.images[0] || null;
  return {
    id: p.id,
    polarity: p.polarity || '',
    archetype: p.archetype || '',
    geometry: p.geometry || '',
    density: p.density || '',
    tags: Array.isArray(p.tags) ? p.tags : [],
    best_for: p.best_for || '',
    notes: p.notes || '',
    image_count: p.image_count,
    size_mb: p.size_mb,
    has_dna: Boolean(p.has_dna),
    preview_image: desktopFirst
      ? vault.mode === 'github-raw'
        ? `${vault.rawBase}/${desktopFirst}`
        : `${refsRoot}/${desktopFirst}`
      : null,
  };
}

async function cmdList(flags) {
  const vault = await resolveVault(flags, { forceSync: Boolean(flags.refresh) });
  const refsRoot = toPosix(vault.refsDir);

  const excludeSet = new Set(splitCsv(flags.exclude));
  const polarityFilter = new Set(splitCsv(flags.polarity));
  const archetypeFilter = typeof flags.archetype === 'string' ? flags.archetype.trim().toLowerCase() : '';
  const tagFilters = splitCsv(flags.tag);
  const queryTerms =
    typeof flags.query === 'string'
      ? flags.query
          .toLowerCase()
          .split(/[\s,;|]+/)
          .map((t) => t.trim())
          .filter(Boolean)
      : [];

  let matched = vault.index.projects.filter((p) => {
    if (excludeSet.has(p.id.toLowerCase())) return false;
    if (polarityFilter.size > 0 && !polarityFilter.has((p.polarity || '').toLowerCase())) return false;
    if (archetypeFilter && !(p.archetype || '').toLowerCase().includes(archetypeFilter)) return false;
    if (tagFilters.length > 0) {
      const blob = projectSearchBlob(p);
      if (!tagFilters.some((t) => blob.includes(t))) return false;
    }
    return true;
  });

  if (queryTerms.length > 0) {
    matched = matched
      .map((p) => {
        const blob = projectSearchBlob(p);
        const score = queryTerms.reduce((acc, term) => acc + (blob.includes(term) ? 1 : 0), 0);
        return { p, score };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((x) => x.p);
  } else if (flags.shuffle) {
    matched = shuffleInPlace([...matched]);
  } else {
    matched = interleaveByArchetype(matched);
  }

  const formatted = matched.map((p) => formatListEntry(p, vault, refsRoot));
  const archetypeGroups = {};
  for (const item of formatted) {
    const key = item.archetype || item.polarity || 'other';
    if (!archetypeGroups[key]) archetypeGroups[key] = [];
    archetypeGroups[key].push(item.id);
  }

  console.log(
    JSON.stringify(
      {
        source: vault.source,
        transport: vault.mode,
        total_in_vault: vault.index.project_count,
        project_count: formatted.length,
        total_images: vault.index.total_images,
        order: queryTerms.length > 0 ? 'relevance' : flags.shuffle ? 'shuffled' : 'interleaved-by-archetype',
        archetype_groups: archetypeGroups,
        projects: formatted,
      },
      null,
      2
    )
  );
}

async function cmdPreview(positional, flags) {
  const requestedIds = positional
    .flatMap((arg) => arg.split(','))
    .map((s) => s.trim())
    .filter(Boolean);
  if (requestedIds.length === 0) {
    console.error('Usage: vault.mjs preview <project1> [project2] [project3]');
    process.exit(1);
  }

  const vault = await resolveVault(flags, { forceSync: Boolean(flags.refresh) });
  const refsRoot = toPosix(vault.refsDir);
  const candidates = [];
  const missing = [];

  for (const id of requestedIds) {
    const project = vault.index.projects.find((p) => p.id.toLowerCase() === id.toLowerCase());
    if (!project) {
      missing.push(id);
      continue;
    }
    const desktopFirst = project.images.find((img) => !isMobileImage(img)) || project.images[0] || null;
    let localPreview = null;
    if (desktopFirst) {
      const dest = path.join(vault.refsDir, desktopFirst);
      if (vault.mode === 'github-raw' && (!fs.existsSync(dest) || fs.statSync(dest).size < 10)) {
        await fetchToFile(`${vault.rawBase}/${desktopFirst}`, dest);
      }
      localPreview = `${refsRoot}/${desktopFirst}`;
    }
    candidates.push({
      id: project.id,
      polarity: project.polarity || '',
      archetype: project.archetype || '',
      geometry: project.geometry || '',
      density: project.density || '',
      tags: Array.isArray(project.tags) ? project.tags : [],
      best_for: project.best_for || '',
      notes: project.notes || '',
      preview_image: localPreview,
    });
  }

  if (candidates.length === 0) {
    console.error(`None of the requested projects were found (${requestedIds.join(', ')}). Run \`list\` first.`);
    process.exit(1);
  }

  console.log(
    JSON.stringify(
      {
        source: vault.source,
        transport: vault.mode,
        missing,
        candidates,
      },
      null,
      2
    )
  );
}

async function cmdShow(positional, flags) {
  const projectId = positional[0];
  if (!projectId) {
    console.error('Usage: vault.mjs show <project-folder>');
    process.exit(1);
  }
  const vault = await resolveVault(flags, { forceSync: Boolean(flags.refresh) });
  const project = vault.index.projects.find((p) => p.id.toLowerCase() === projectId.toLowerCase());
  if (!project) {
    console.error(`Project "${projectId}" not found in ${vault.source}. Run \`list\` to see available projects.`);
    process.exit(1);
  }

  await ensureProjectFiles(vault, project);
  const refsRoot = toPosix(vault.refsDir);
  const fullImages = project.images.map((rel) => `${refsRoot}/${rel}`);
  const desktopImages = fullImages.filter((p) => !isMobileImage(p));
  const mobileImages = fullImages.filter((p) => isMobileImage(p));

  console.log(
    JSON.stringify(
      {
        id: project.id,
        source: vault.source,
        transport: vault.mode,
        notes: project.notes,
        size_mb: project.size_mb,
        dna_file: project.dna_file ? `${refsRoot}/${project.dna_file}` : null,
        image_count: fullImages.length,
        desktop_images: desktopImages,
        mobile_images: mobileImages,
        images: fullImages,
      },
      null,
      2
    )
  );
}

async function cmdUpdate(flags) {
  const vault = await resolveVault(flags, { forceSync: true });
  console.log(
    `Updated from ${vault.source} (${vault.mode}) -> ${vault.index.project_count} projects, ${vault.index.total_images} images ready.`
  );
}

async function cmdDoctor(positional, flags) {
  const projectDir = positional[0] ? path.resolve(positional[0]) : process.cwd();
  let vault;
  let syncErr = null;
  try {
    vault = await resolveVault(flags, { forceSync: Boolean(flags.refresh) });
  } catch (err) {
    syncErr = err.message;
  }

  let readableSample = 0;
  let missingSample = 0;
  if (vault && vault.index.projects.length > 0) {
    const firstProj = vault.index.projects[0];
    if (vault.mode === 'github-raw') {
      await ensureProjectFiles(vault, firstProj);
    }
    for (const p of vault.index.projects.slice(0, 3)) {
      for (const rel of p.images.slice(0, 2)) {
        const full = path.join(vault.refsDir, rel);
        if (fs.existsSync(full) && fs.statSync(full).size > 100) readableSample++;
        else if (vault.mode !== 'github-raw') missingSample++;
      }
    }
  }

  const hasSkill =
    fs.existsSync(path.join(projectDir, '.agents', 'skills', 'design-vault', 'SKILL.md')) ||
    fs.existsSync(path.join(projectDir, '.claude', 'skills', 'design-vault', 'SKILL.md')) ||
    fs.existsSync(path.join(os.homedir(), '.gemini', 'config', 'skills', 'design-vault', 'SKILL.md')) ||
    fs.existsSync(path.join(os.homedir(), '.claude', 'skills', 'design-vault', 'SKILL.md')) ||
    fs.existsSync(path.join(os.homedir(), '.codex', 'skills', 'design-vault', 'SKILL.md'));

  const checks = [
    {
      name: 'GitHub vault sync',
      ok: !syncErr && Boolean(vault),
      detail: syncErr
        ? `Sync failed: ${syncErr}`
        : `${vault.source} (${vault.mode}) -> ${vault.index.project_count} projects, ${vault.index.total_images} images`,
    },
    {
      name: 'Mockup image readability',
      ok: !syncErr && missingSample === 0 && (vault?.index.total_images === 0 || readableSample > 0),
      detail: syncErr
        ? 'Skipped (vault sync failed)'
        : `${readableSample} sample image(s) readable locally from cache, ${missingSample} missing`,
    },
    {
      name: 'Universal skill installed',
      ok: hasSkill,
      severity: hasSkill ? 'ok' : 'warn',
      detail: hasSkill ? 'Found in agent skills folder' : 'Not detected in current project or global skills dir',
    },
  ];

  if (flags.json) {
    console.log(JSON.stringify({ source: vault?.source || DEFAULT_REPO_URL, projectDir, checks }, null, 2));
  } else {
    console.log(`Design Vault Doctor (${vault?.source || DEFAULT_REPO_URL})`);
    console.log('─'.repeat(60));
    for (const c of checks) {
      const tag = c.ok ? '[PASS]' : c.severity === 'warn' ? '[WARN]' : '[FAIL]';
      console.log(`  ${tag} ${c.name}: ${c.detail}`);
    }
  }

  if (checks.some((c) => !c.ok && !c.severity)) process.exit(1);
}

/* ===========================
 * Optional Technical CSS/HTML Linter (audit)
 * =========================== */
function walkSourceFiles(dir, out = []) {
  const ignore = new Set(['node_modules', '.git', 'dist', 'build', '.next', '.nuxt', '.agents', '.claude', 'references', 'coverage']);
  const exts = new Set(['.css', '.scss', '.html', '.tsx', '.jsx', '.vue', '.svelte', '.astro']);
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ignore.has(ent.name)) continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walkSourceFiles(full, out);
    else if (exts.has(path.extname(ent.name).toLowerCase())) out.push(full);
  }
  return out;
}

function normalizeCssRadius(rawVal) {
  const cleaned = rawVal.trim().toLowerCase().split('/')[0].trim();
  if (!cleaned || cleaned.includes('var(') || cleaned === 'inherit' || cleaned === 'initial' || cleaned === 'unset') {
    return null;
  }
  const firstToken = cleaned.split(/\s+/)[0];
  if (/^(0|0px|0rem|0em|50%|100%|999px|9999px)$/.test(firstToken)) return null;
  return firstToken;
}

async function cmdAudit(positional, flags) {
  const targetDir = positional[0] ? path.resolve(positional[0]) : process.cwd();
  const issues = [];
  const add = (severity, rule, message, file = '') =>
    issues.push({ severity, rule, message, file: file ? toPosix(path.relative(targetDir, file)) : '' });

  const files = walkSourceFiles(targetDir);
  if (files.length === 0) {
    add('warn', 'no-ui-files', 'No UI source files (.html/.css/.scss/.tsx/.jsx/.vue/.svelte/.astro) found.');
  }

  const slopGradients = [
    /\b(from|via|to)-(purple|indigo|violet|fuchsia)-(400|500|600|700)\b/gi,
    /linear-gradient\([^)]*(#6366f1|#8b5cf6|#a855f7|#ec4899)/gi,
  ];
  const placeholders = [/\blorem ipsum\b/i, /\bacme corp\b/i, /\brevolutionize your\b/i, /\bsupercharge your\b/i, /\bjohn doe\b/i];
  const emojiHeading = /<h[1-3][^>]*>[^<]*[🚀✨🔥💡⚡🎯][^<]*<\/h[1-3]>/gi;

  let cssVarDecls = 0;
  let cssVarUses = 0;
  let boxShadowDecls = 0;
  let detectedAnchor = typeof flags.anchor === 'string' ? flags.anchor.trim() : '';
  const twRadii = new Set();
  const cssRadii = new Set();

  for (const file of files) {
    const content = fs.readFileSync(file, 'utf-8');
    const ext = path.extname(file).toLowerCase();

    if (!detectedAnchor) {
      const anchorMatch = content.match(/design-vault\s*:\s*([a-z0-9_-]+)/i);
      if (anchorMatch) detectedAnchor = anchorMatch[1];
    }

    cssVarDecls += (content.match(/--[a-z][a-z0-9-]*\s*:/g) ?? []).length;
    cssVarUses += (content.match(/var\(--[a-z][a-z0-9-]*/g) ?? []).length;

    for (const re of slopGradients) {
      const m = content.match(re);
      if (m) {
        add('error', 'ai-slop-gradient', `Uninvited purple/indigo AI gradient (${m[0]}).`, file);
        break;
      }
    }

    if (/blur-3xl[\s\S]{0,80}(purple|indigo|pink|cyan|violet)/i.test(content)) {
      add('error', 'ai-slop-glow-orb', 'Decorative glowing blur-3xl orb detected.', file);
    }

    for (const re of placeholders) {
      const m = content.match(re);
      if (m) add('warn', 'placeholder-copy', `Placeholder copy detected: "${m[0]}".`, file);
    }

    if (emojiHeading.test(content)) {
      add('warn', 'emoji-heading', 'Decorative emoji inside heading tag (h1-h3).', file);
    }

    for (const r of content.match(/\brounded-(none|sm|md|lg|xl|2xl|3xl)\b/g) ?? []) {
      twRadii.add(r);
    }

    if (ext === '.css' || ext === '.scss' || ext === '.html') {
      const brMatches = content.matchAll(/border-radius\s*:\s*([^;{}]+)[;{}]/gi);
      for (const m of brMatches) {
        const norm = normalizeCssRadius(m[1]);
        if (norm) cssRadii.add(norm);
      }
      const shadowMatches = content.matchAll(/box-shadow\s*:\s*([^;{}]+)[;{}]/gi);
      for (const m of shadowMatches) {
        if (!/^(none|initial|unset|inherit)$/i.test(m[1].trim())) {
          boxShadowDecls++;
        }
      }
    }
  }

  if (files.length > 0 && cssVarDecls < 3) {
    add('warn', 'missing-css-tokens', `Only ${cssVarDecls} CSS variables found. Define Anchor palette/typography tokens in :root.`);
  }
  if (files.length > 0 && cssVarDecls >= 3 && cssVarUses === 0) {
    add('warn', 'unused-css-tokens', 'CSS tokens declared but never referenced via var(--...).');
  }
  if (twRadii.size >= 5) {
    add('warn', 'inconsistent-tw-radii', `Too many mixed Tailwind border-radius classes (${[...twRadii].join(', ')}). Keep 1–2 consistent radii.`);
  }
  if (cssRadii.size >= 5) {
    add('warn', 'inconsistent-css-radii', `Too many distinct CSS border-radius values (${[...cssRadii].join(', ')}). Keep 1–2 consistent radii.`);
  }

  // Optional Anchor-aware shadow check if Anchor marker exists and dna.md is available
  if (detectedAnchor && boxShadowDecls >= 3) {
    try {
      const vault = await resolveVault(flags, { forceSync: false });
      const proj = vault.index.projects.find((p) => p.id.toLowerCase() === detectedAnchor.toLowerCase());
      if (proj?.dna_file) {
        const dnaPath = path.join(vault.refsDir, proj.dna_file);
        if (fs.existsSync(dnaPath)) {
          const dna = fs.readFileSync(dnaPath, 'utf-8').toLowerCase();
          if (dna.includes('отказ от `box-shadow`') || dna.includes('box-shadow: none') || dna.includes('ноль теней')) {
            add(
              'warn',
              'anchor-forbids-shadows',
              `Found ${boxShadowDecls} box-shadow declarations, while Anchor "${detectedAnchor}" dna.md specifies flat surfaces without shadows.`
            );
          }
        }
      }
    } catch {
      // Ignore network/cache errors during local CSS lint
    }
  }

  const errors = issues.filter((i) => i.severity === 'error').length;
  const warnings = issues.filter((i) => i.severity === 'warn').length;
  const passed = errors === 0;

  if (flags.json) {
    console.log(
      JSON.stringify(
        {
          passed,
          anchor: detectedAnchor || null,
          files_scanned: files.length,
          errors,
          warnings,
          issues,
          note: 'Technical linter only — visual fidelity to the Anchor must be verified visually (critique).',
        },
        null,
        2
      )
    );
  } else {
    console.log(`Design Vault Tech Lint — ${targetDir}`);
    console.log('─'.repeat(60));
    console.log(
      `  Status: ${passed ? 'PASS' : 'FAIL'} | Files: ${files.length}${detectedAnchor ? ` | Anchor: ${detectedAnchor}` : ''} | Errors: ${errors}, Warnings: ${warnings}`
    );
    for (const iss of issues) {
      console.log(`  [${iss.severity.toUpperCase()}] ${iss.rule}${iss.file ? ` (${iss.file})` : ''}: ${iss.message}`);
    }
    console.log('  Note: Technical linter only — verify Hero, typography, spacing & mobile visually against the Anchor.');
  }

  if (!passed) process.exit(1);
}

function printHelp() {
  console.log(`design-vault runtime — GitHub-synced mockup library helper

Commands:
  list [options]        Sync from GitHub & list projects with style tags
                        Options: --shuffle, --polarity light|dark|mixed, --archetype <str>,
                                 --tag <csv>, --query "<keywords>", --exclude <id1,id2>
  preview <id1> [id2..] Fetch local Hero preview paths for 1–3 shortlisted candidates
  show <project>        Sync project from GitHub & print dna.md + desktop/mobile image paths
  update                Force-pull latest designer mockups from GitHub
  doctor [project-dir]  Verify GitHub sync, cached mockup readability & skill installation
  audit [project-dir]   Optional technical CSS/HTML sanity linter (not a visual design score)

Environment:
  DESIGN_VAULT_REPO     Override Git repository URL (default: ${DEFAULT_REPO_URL})
  DESIGN_VAULT_BRANCH   Override Git branch (default: ${DEFAULT_BRANCH})
`);
}

async function main() {
  const { positional, flags } = parseArgs(process.argv.slice(2));
  const cmd = positional[0];
  const rest = positional.slice(1);

  switch (cmd) {
    case 'list':
      await cmdList(flags);
      break;
    case 'preview':
      await cmdPreview(rest, flags);
      break;
    case 'show':
      await cmdShow(rest, flags);
      break;
    case 'update':
      await cmdUpdate(flags);
      break;
    case 'doctor':
      await cmdDoctor(rest, flags);
      break;
    case 'audit':
      await cmdAudit(rest, flags);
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
