#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CLI_REPO_ROOT = path.resolve(__dirname, '..');
const SKILL_SRC_DIR = path.join(CLI_REPO_ROOT, 'skill', 'design-vault');
const VAULT_RUNTIME = path.join(SKILL_SRC_DIR, 'scripts', 'vault.mjs');
const DEFAULT_REPO_URL = 'https://github.com/AndreyLomako/design-vault.git';
const DEFAULT_BRANCH = 'main';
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

function isRemoteGitUrl(val) {
  return /^(https?:\/\/|git@|ssh:\/\/|github:)/i.test(val);
}

function resolveOwnerRepoRoot(flags = {}) {
  if (typeof flags.vault === 'string') return path.resolve(flags.vault);
  if (process.env.DESIGN_VAULT_HOME) return path.resolve(process.env.DESIGN_VAULT_HOME);
  return CLI_REPO_ROOT;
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

  const missing_fields = [];
  if (!summary) missing_fields.push('Summary');
  if (!polarity) missing_fields.push('Polarity');
  if (!archetype) missing_fields.push('Archetype');
  if (!geometry) missing_fields.push('Geometry');
  if (!density) missing_fields.push('Density');
  if (tags.length === 0) missing_fields.push('Tags');
  if (!bestFor) missing_fields.push('Best-For');

  return { summary, polarity, archetype, geometry, density, tags, best_for: bestFor, missing_fields };
}

function syncReferences(repoRoot) {
  const refsDir = path.join(repoRoot, 'references');
  fs.mkdirSync(refsDir, { recursive: true });

  const entries = fs.readdirSync(refsDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  const projects = [];
  const warnings = [];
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
    let dnaMeta = {
      summary: '',
      polarity: '',
      archetype: '',
      geometry: '',
      density: '',
      tags: [],
      best_for: '',
      missing_fields: [],
    };
    if (hasDna) {
      dnaMeta = extractDnaMeta(fs.readFileSync(dnaPath, 'utf-8'));
      if (dnaMeta.missing_fields.length > 0) {
        warnings.push({
          id: ent.name,
          reason: `unfilled dna.md fields (${dnaMeta.missing_fields.join(', ')})`,
        });
      }
    } else {
      warnings.push({
        id: ent.name,
        reason: 'missing dna.md',
      });
    }

    const projKb = images.reduce((sum, img) => sum + img.size_kb, 0);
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

  const index = {
    updated_at: new Date().toISOString(),
    project_count: projects.length,
    total_images: totalImages,
    total_size_mb: Number((totalKb / 1024).toFixed(2)),
    projects,
  };

  fs.writeFileSync(path.join(refsDir, 'index.json'), JSON.stringify(index, null, 2) + '\n', 'utf-8');
  return { index, warnings };
}

/* ===========================
 * sync (Vault Maintainer)
 * =========================== */
function cmdSync(flags) {
  const repoRoot = resolveOwnerRepoRoot(flags);
  const { index, warnings } = syncReferences(repoRoot);
  console.log(
    `Synced references/index.json -> ${index.project_count} projects, ${index.total_images} images (${index.total_size_mb} MB)`
  );
  for (const w of warnings) {
    console.warn(`  [WARN] "${w.id}": ${w.reason} — run \`/design-vault dna ${w.id}\` and re-run \`npm run sync\`.`);
  }
}

/* ===========================
 * ingest (Optimize & Slice Raw Mockups -> WebP + dna.md)
 * =========================== */
const CYRILLIC_MAP = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z',
  и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r',
  с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch',
  ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
};

function slugifyName(name) {
  const lower = name.toLowerCase();
  let translit = '';
  for (const ch of lower) {
    translit += CYRILLIC_MAP[ch] ?? ch;
  }
  return translit
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'screen';
}

function assertFfmpeg() {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    execFileSync('ffprobe', ['-version'], { stdio: 'ignore' });
  } catch {
    console.error('Error: `ffmpeg` and `ffprobe` are required for `design-vault ingest`.');
    console.error('Install ffmpeg (e.g. `winget install Gyan.FFmpeg` on Windows or `brew install ffmpeg` on macOS) and retry.');
    process.exit(1);
  }
}

function probeImage(filePath) {
  const raw = execFileSync(
    'ffprobe',
    ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'json', filePath],
    { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'pipe'] }
  );
  const parsed = JSON.parse(raw);
  const stream = parsed.streams?.[0];
  if (!stream?.width || !stream?.height) {
    throw new Error(`Could not read dimensions of ${filePath}`);
  }
  return { width: Number(stream.width), height: Number(stream.height) };
}

function classifyScreen(fileName, dims) {
  const base = path.basename(fileName, path.extname(fileName)).toLowerCase();
  const isMobile =
    dims.width <= 600 ||
    /(^|[\s_-])(360|375|390|414|428|моб|mob|mobile|phone|iphone)($|[\s_-])/i.test(base);

  if (isMobile) {
    if (/(menu|меню|modal|модал|popup|drawer|form|форма)/i.test(base)) {
      return { isMobile: true, role: 'mobile-ui', priority: 100 };
    }
    if (/(главн|home|main|index|landing)/i.test(base)) {
      return { isMobile: true, role: 'mobile-home', priority: 90 };
    }
    return { isMobile: true, role: 'mobile-inner', priority: 40 };
  }

  if (/(главн|home|main|index|landing)/i.test(base)) {
    return { isMobile: false, role: 'home', priority: 100 };
  }
  if (/(услуг|service|catalog|каталог|product|товар)/i.test(base) && !/(детал|detail|single)/i.test(base)) {
    return { isMobile: false, role: 'services', priority: 85 };
  }
  if (/(детал.*услуг|service.*detail|имплант|product.*detail)/i.test(base)) {
    return { isMobile: false, role: 'service-detail', priority: 82 };
  }
  if (/(врач|team|doctor|команд|specialist)/i.test(base) && !/(детал|detail)/i.test(base)) {
    return { isMobile: false, role: 'team', priority: 78 };
  }
  if (/(цен|price|pricing|тариф|прайс)/i.test(base)) {
    return { isMobile: false, role: 'pricing', priority: 76 };
  }
  if (/(кейс|case|portfolio|проект|project)/i.test(base)) {
    return { isMobile: false, role: 'cases', priority: 74 };
  }
  if (/(о клиник|о компан|about|о нас)/i.test(base)) {
    return { isMobile: false, role: 'about', priority: 72 };
  }
  if (/(отзыв|review|testimonial)/i.test(base)) {
    return { isMobile: false, role: 'reviews', priority: 68 };
  }
  if (/(контакт|contact)/i.test(base)) {
    return { isMobile: false, role: 'contacts', priority: 64 };
  }
  if (/(детал|detail)/i.test(base)) {
    return { isMobile: false, role: 'detail', priority: 60 };
  }
  return { isMobile: false, role: 'other', priority: 45 };
}

function selectSlices(scaledH, sliceH, maxSlices, overlap, keepBottom) {
  if (scaledH <= Math.round(sliceH * 1.18)) {
    return [{ y: 0, h: scaledH }];
  }

  const step = Math.max(200, sliceH - overlap);
  const all = [];
  for (let y = 0; y < scaledH; y += step) {
    const remaining = scaledH - y;
    if (remaining <= sliceH) {
      const startY = Math.max(0, scaledH - sliceH);
      const h = scaledH - startY;
      if (all.length === 0 || startY > all[all.length - 1].y + 80) {
        all.push({ y: startY, h });
      }
      break;
    }
    all.push({ y, h: sliceH });
  }

  if (all.length <= maxSlices) return all;
  if (maxSlices === 1) return [all[0]];

  if (!keepBottom) {
    return all.slice(0, maxSlices);
  }

  // Always preserve first (Hero) and last (Footer/bottom), evenly sample middle
  const picked = [all[0]];
  const innerCount = maxSlices - 2;
  for (let i = 1; i <= innerCount; i++) {
    const idx = Math.round((i * (all.length - 1)) / (maxSlices - 1));
    if (idx > 0 && idx < all.length - 1) picked.push(all[idx]);
  }
  picked.push(all[all.length - 1]);
  return picked;
}

function createDnaTemplate(slug, sourceNames) {
  return `# Design DNA — ${slug}

- **Summary:** <1-2 строки: характер стиля, настроение, сетка, ключевая фишка дизайнера>
- **Polarity:** light | dark | mixed
- **Archetype:** <например: editorial-minimal | soft-bento | industrial-tech | swiss-grid | brutalist | corporate-clean>
- **Geometry:** <например: sharp-0-2px | chamfer-45 | notched-bento | soft-rounded>
- **Density:** airy | balanced | dense
- **Tags:** <5-8 коротких тегов через запятую: стиль, настроение, акцент, композиция>
- **Best-For:** <каким нишам/брендам подойдёт этот визуальный язык>

## Palette
- **Canvas (\`--bg\`):** \`#...\`
- **Surface (\`--surface\`):** \`#...\`
- **Surface Alt (\`--surface-alt\`):** \`#...\`
- **Ink (\`--ink\`):** \`#...\`
- **Ink Muted (\`--ink-muted\`):** \`#...\`
- **Accent (\`--accent\`):** \`#...\`
- **Border (\`--border\`):** \`#...\`

## Typography
- **Display Font:** <название из Figma или ближайший Google Font>
- **Body Font:** <название из Figma или ближайший Google Font>
- **Scale & Rhythm:** H1 \`...\`, H2 \`...\`, Body \`...\`, Tracking \`...\`

## Layout, Surfaces & Radii
- **Grid & Container:** <max-width, колонки, плотность>
- **Radii:** <кнопки / карточки / бейджи>
- **Borders & Shadows:** <1px hairlines / flat tonal cards / soft elevation>
- **Photography & Media:** <кадрирование, скругления, соотношения сторон>

## Motion & Interactions
- **Pace & Easing:** <например: спокойная редакционная 500–700ms / чёткая инженерная 180–240ms / мягкая 300–450ms>
- **Hover & Micro-interactions:** <что происходит при наведении на кнопки, карточки, стрелки, инпуты>
- **Forbidden Motion:** <какие анимации ломают характер стиля — например, пружины, агрессивный параллакс, мигание>

## Signature Designer Moves
1. <характерный приём из Hero>
2. <характерный приём из карточек / таблиц / списков>
3. <характерный приём из шапки / футера / форм>

## Included Source Screens
${sourceNames.map((n) => `- ${n}`).join('\n')}
`;
}

function cmdIngest(positional, flags) {
  assertFfmpeg();
  const srcArg = positional[0];
  if (!srcArg) {
    console.error(
      'Usage: design-vault ingest <source-dir> [project-slug] [--mode core|all] [--width 1280] [--slice-height 2200] [--quality 76]'
    );
    process.exit(1);
  }

  const srcDir = path.resolve(srcArg);
  if (!fs.existsSync(srcDir) || !fs.statSync(srcDir).isDirectory()) {
    console.error(`Source directory not found: ${srcDir}`);
    process.exit(1);
  }

  const repoRoot = resolveOwnerRepoRoot(flags);
  const slug = slugifyName(positional[1] || path.basename(srcDir));
  const destDir = path.join(repoRoot, 'references', slug);

  const mode = flags.mode === 'all' ? 'all' : 'core';
  const maxWidth = Number(flags.width || 1280);
  const maxMobileWidth = Number(flags['mobile-width'] || 480);
  const sliceHeight = Number(flags['slice-height'] || 2200);
  const overlap = Number(flags.overlap ?? 80);
  const quality = Number(flags.quality || 76);
  const maxDesktop = Number(flags['max-desktop'] || 6);
  const maxMobile = Number(flags['max-mobile'] || 2);
  const maxSlicesHome = Number(flags['max-slices-home'] || 6);
  const maxSlicesInner = Number(flags['max-slices-inner'] || 3);
  const maxSlicesMobile = Number(flags['max-slices-mobile'] || 2);
  const noSlice = Boolean(flags['no-slice']);
  const explicitFiles =
    typeof flags.files === 'string'
      ? new Set(flags.files.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean))
      : null;

  // 1. Scan & deduplicate by lowercase stem (prefer png/webp over jpg when exact duplicate exists)
  const extRank = { '.png': 4, '.webp': 3, '.avif': 2, '.jpeg': 1, '.jpg': 1 };
  const rawEntries = [];
  function scanRaw(dir) {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      if (ent.name.startsWith('.')) continue;
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) scanRaw(full);
      else if (IMAGE_EXTS.has(path.extname(ent.name).toLowerCase())) {
        rawEntries.push({ full, name: ent.name, size: fs.statSync(full).size });
      }
    }
  }
  scanRaw(srcDir);

  if (rawEntries.length === 0) {
    console.error(`No image files found in ${srcDir}`);
    process.exit(1);
  }

  const totalSourceBytes = rawEntries.reduce((sum, f) => sum + f.size, 0);
  const byStem = new Map();
  for (const item of rawEntries) {
    const ext = path.extname(item.name).toLowerCase();
    const stem = path.basename(item.name, path.extname(item.name)).toLowerCase().trim();
    const prev = byStem.get(stem);
    if (!prev || (extRank[ext] || 0) > (extRank[path.extname(prev.name).toLowerCase()] || 0)) {
      byStem.set(stem, item);
    }
  }

  const candidates = [];
  for (const item of byStem.values()) {
    const dims = probeImage(item.full);
    const meta = classifyScreen(item.name, dims);
    candidates.push({ ...item, ...dims, ...meta });
  }

  // 2. Choose screens (explicit list, all, or curated core)
  let chosen;
  if (explicitFiles) {
    chosen = candidates.filter((c) => {
      const stem = path.basename(c.name, path.extname(c.name)).toLowerCase();
      return explicitFiles.has(c.name.toLowerCase()) || explicitFiles.has(stem);
    });
  } else if (mode === 'all') {
    chosen = [...candidates];
  } else {
    const desktops = candidates
      .filter((c) => !c.isMobile)
      .sort((a, b) => b.priority - a.priority || b.size - a.size);
    const mobiles = candidates
      .filter((c) => c.isMobile)
      .sort((a, b) => b.priority - a.priority || a.height - b.height);

    const pickedDesktop = [];
    const seenRoles = new Set();
    for (const d of desktops) {
      if (pickedDesktop.length >= maxDesktop) break;
      if (d.role !== 'other' && seenRoles.has(d.role)) continue;
      seenRoles.add(d.role);
      pickedDesktop.push(d);
    }
    for (const d of desktops) {
      if (pickedDesktop.length >= maxDesktop) break;
      if (!pickedDesktop.includes(d)) pickedDesktop.push(d);
    }

    const pickedMobile = mobiles.slice(0, maxMobile);
    chosen = [...pickedDesktop, ...pickedMobile];
  }

  // Sort chosen semantically: home -> other desktop -> mobile
  chosen.sort((a, b) => {
    if (a.isMobile !== b.isMobile) return a.isMobile ? 1 : -1;
    return b.priority - a.priority || a.name.localeCompare(b.name);
  });

  if (chosen.length === 0) {
    console.error('No matching screens selected for ingest.');
    process.exit(1);
  }

  // 3. Prepare destination folder (clear old images only, preserve dna.md / notes)
  fs.mkdirSync(destDir, { recursive: true });
  for (const ent of fs.readdirSync(destDir, { withFileTypes: true })) {
    if (ent.isFile() && IMAGE_EXTS.has(path.extname(ent.name).toLowerCase())) {
      fs.unlinkSync(path.join(destDir, ent.name));
    }
  }

  console.log(`Ingesting "${slug}" (${mode} mode): ${chosen.length} of ${rawEntries.length} source files...`);

  let totalOutBytes = 0;
  let totalOutFiles = 0;

  for (let i = 0; i < chosen.length; i++) {
    const item = chosen[i];
    const order = String(i + 1).padStart(2, '0');
    const cleanStem = slugifyName(path.basename(item.name, path.extname(item.name)));
    const targetW = item.isMobile ? Math.min(item.width, maxMobileWidth) : Math.min(item.width, maxWidth);
    const scaleRatio = targetW / item.width;
    const scaledH = Math.round(item.height * scaleRatio);

    let slices;
    if (noSlice) {
      const clampedH = Math.min(scaledH, 16000);
      slices = [{ y: 0, h: clampedH }];
    } else {
      const limit = item.isMobile
        ? maxSlicesMobile
        : item.role === 'home'
          ? maxSlicesHome
          : maxSlicesInner;
      const keepBottom = !item.isMobile;
      slices = selectSlices(scaledH, sliceHeight, limit, overlap, keepBottom);
    }

    for (let s = 0; s < slices.length; s++) {
      const sl = slices[s];
      const origY = Math.max(0, Math.min(item.height - 1, Math.round(sl.y / scaleRatio)));
      const origCropH = Math.max(1, Math.min(item.height - origY, Math.round(sl.h / scaleRatio)));

      const suffix = slices.length > 1 ? `-p${s + 1}` : '';
      const outName = `${order}-${cleanStem}${suffix}.webp`;
      const outPath = path.join(destDir, outName);

      const filters = [];
      if (slices.length > 1 || origCropH < item.height) {
        filters.push(`crop=${item.width}:${origCropH}:0:${origY}`);
      }
      if (targetW < item.width) {
        filters.push(`scale=${targetW}:-2:flags=lanczos`);
      }

      const ffArgs = ['-v', 'error', '-y', '-i', item.full];
      if (filters.length > 0) ffArgs.push('-vf', filters.join(','));
      ffArgs.push('-c:v', 'libwebp', '-quality', String(quality), '-compression_level', '6', outPath);

      execFileSync('ffmpeg', ffArgs, { stdio: ['ignore', 'pipe', 'pipe'] });
      const outSize = fs.statSync(outPath).size;
      totalOutBytes += outSize;
      totalOutFiles++;
    }
    console.log(`  [${order}] ${item.name} (${item.width}x${item.height}) -> ${slices.length} WebP slice(s)`);
  }

  const dnaPath = path.join(destDir, 'dna.md');
  if (!fs.existsSync(dnaPath)) {
    fs.writeFileSync(dnaPath, createDnaTemplate(slug, chosen.map((c) => c.name)), 'utf-8');
    console.log(`  [DNA] Created template: references/${slug}/dna.md`);
  } else {
    console.log(`  [DNA] Preserved existing: references/${slug}/dna.md`);
  }

  const { index } = syncReferences(repoRoot);
  const srcMb = (totalSourceBytes / (1024 * 1024)).toFixed(2);
  const outMb = (totalOutBytes / (1024 * 1024)).toFixed(2);
  const pct = totalSourceBytes > 0 ? ((1 - totalOutBytes / totalSourceBytes) * 100).toFixed(1) : '0.0';

  console.log('');
  console.log(`Done! "${slug}" optimized: ${srcMb} MB -> ${outMb} MB (-${pct}%), ${totalOutFiles} crisp WebP images.`);
  console.log(`Vault index updated: ${index.project_count} project(s), ${index.total_images} images (${index.total_size_mb} MB total).`);
  console.log(`Next step: run \`/design-vault dna ${slug}\` to fill style tags & DNA, then \`npm run sync\`.`);
}

/* ===========================
 * install (Portable GitHub-first skill installer — zero hardcoded local paths)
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
  const rawSource = typeof flags.source === 'string' ? flags.source.trim() : '';
  const branch = typeof flags.branch === 'string' ? flags.branch.trim() : DEFAULT_BRANCH;

  if (rawSource && !isRemoteGitUrl(rawSource)) {
    console.error(
      `Refusing to bind installed skill to a local filesystem path ("${rawSource}"). Pass a remote Git URL (e.g. --source "${DEFAULT_REPO_URL}") so the skill works for everyone.`
    );
    process.exit(1);
  }

  const repoUrl = normalizeRepoUrl(rawSource || DEFAULT_REPO_URL);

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

  const skillMd = fs.readFileSync(path.join(SKILL_SRC_DIR, 'SKILL.md'), 'utf-8');
  let vaultScript = fs.readFileSync(VAULT_RUNTIME, 'utf-8');

  if (repoUrl !== DEFAULT_REPO_URL) {
    vaultScript = vaultScript.replace(
      /const DEFAULT_REPO_URL = '[^']+';/,
      `const DEFAULT_REPO_URL = ${JSON.stringify(repoUrl)};`
    );
  }
  if (branch !== DEFAULT_BRANCH) {
    vaultScript = vaultScript.replace(
      /const DEFAULT_BRANCH = '[^']+';/,
      `const DEFAULT_BRANCH = ${JSON.stringify(branch)};`
    );
  }

  let installedRuntime = '';
  for (const destRoot of destRoots) {
    const destSkill = path.join(destRoot, 'design-vault');
    const destScripts = path.join(destSkill, 'scripts');

    // Clean previous installation so obsolete files (e.g. old references/*.md) never linger
    fs.rmSync(destSkill, { recursive: true, force: true });
    fs.mkdirSync(destScripts, { recursive: true });

    fs.writeFileSync(path.join(destSkill, 'SKILL.md'), skillMd, 'utf-8');
    installedRuntime = path.join(destScripts, 'vault.mjs');
    fs.writeFileSync(installedRuntime, vaultScript, 'utf-8');

    console.log(`  [OK] Installed portable design-vault skill -> ${destSkill}`);
  }

  if (!flags['no-prefetch'] && installedRuntime) {
    console.log(`Syncing designer mockups from ${repoUrl}...`);
    const syncRes = spawnSync(process.execPath, [installedRuntime, 'update'], { stdio: 'inherit' });
    if (syncRes.status !== 0) {
      console.log('  [WARN] Initial GitHub prefetch skipped (offline or auth required). Skill will sync on first run.');
    }
  }

  console.log('');
  console.log(`Ready! Portable skill installed with GitHub source: ${repoUrl} (zero local paths hardcoded).`);
  console.log('In your AI agent (Antigravity / Claude Code / Codex), just ask:');
  console.log('  - "Сделай сайт для стоматологии" (или /design-vault init)');
  console.log('  - /design-vault doctor   — verify GitHub sync & vision access to mockups');
  console.log('  - /design-vault critique — visually compare rendered site against Anchor');
  console.log('  - /design-vault update   — pull latest designer mockups from GitHub');
}

function delegateRuntime(rawArgs) {
  const res = spawnSync(process.execPath, [VAULT_RUNTIME, ...rawArgs], { stdio: 'inherit' });
  process.exit(res.status ?? 1);
}

function printHelp() {
  console.log(`design-vault — Zero-dependency GitHub mockup library & portable AI design skill

Commands:
  install [--providers antigravity,claude,codex|all] [--scope project|global] [--source <git-url>] [--dir <path>]
  ingest <source-dir> [slug]  Optimize & slice raw PNG/JPG mockups into compact WebP + dna.md
  sync                        Scan local references/<folders> and update references/index.json
  list                        Sync from GitHub & list designer projects with structured style tags
  preview <id1> [id2] [id3]   Return local Hero preview paths for 1–3 shortlisted candidates
  show <project-folder>       Sync from GitHub & print dna.md + desktop/mobile image paths
  update                      Force-pull latest designer mockups from GitHub
  doctor [project-dir]        Verify GitHub sync, mockup readability & skill installation
  audit [project-dir]         Optional technical CSS/HTML sanity linter (not a visual score)
`);
}

async function main() {
  const rawArgs = process.argv.slice(2);
  const { positional, flags } = parseArgs(rawArgs);
  const cmd = positional[0];
  const rest = positional.slice(1);

  switch (cmd) {
    case 'install':
      await cmdInstall(flags);
      break;
    case 'ingest':
      cmdIngest(rest, flags);
      break;
    case 'sync':
      cmdSync(flags);
      break;
    case 'list':
    case 'preview':
    case 'show':
    case 'update':
    case 'doctor':
    case 'audit':
      delegateRuntime(rawArgs);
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
