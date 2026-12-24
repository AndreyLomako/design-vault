#!/usr/bin/env node
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CLI_REPO_ROOT = path.resolve(__dirname, '..');
const GLOBAL_HOME = path.join(os.homedir(), '.design-vault');
const GLOBAL_CONFIG_PATH = path.join(GLOBAL_HOME, 'config.json');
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

function readJsonSafe(filePath, fallback = null) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  } catch {
    return fallback;
  }
}

function resolveRepoRoot(flags = {}) {
  if (typeof flags.vault === 'string') return path.resolve(flags.vault);
  if (process.env.DESIGN_VAULT_HOME) return path.resolve(process.env.DESIGN_VAULT_HOME);

  const isNpxCache = CLI_REPO_ROOT.includes('_npx') || CLI_REPO_ROOT.includes('npm-cache');
  if (!isNpxCache && fs.existsSync(path.join(CLI_REPO_ROOT, 'references'))) {
    return CLI_REPO_ROOT;
  }

  const cfg = readJsonSafe(GLOBAL_CONFIG_PATH);
  if (cfg?.repoRoot && fs.existsSync(path.join(cfg.repoRoot, 'references'))) {
    return cfg.repoRoot;
  }

  const synced = path.join(GLOBAL_HOME, 'repo');
  if (fs.existsSync(path.join(synced, 'references'))) {
    return synced;
  }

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

function syncReferences(repoRoot) {
  const refsDir = path.join(repoRoot, 'references');
  fs.mkdirSync(refsDir, { recursive: true });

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

    const projKb = images.reduce((sum, img) => sum + img.size_kb, 0);
    totalImages += images.length;
    totalKb += projKb;

    projects.push({
      id: ent.name,
      image_count: images.length,
      size_mb: Number((projKb / 1024).toFixed(2)),
      notes,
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
  return index;
}

function loadIndex(repoRoot) {
  const idxPath = path.join(repoRoot, 'references', 'index.json');
  const data = readJsonSafe(idxPath);
  if (!data || !Array.isArray(data.projects)) {
    return syncReferences(repoRoot);
  }
  return data;
}

/* ===========================
 * sync / list / show
 * =========================== */
function cmdSync(flags) {
  const repoRoot = resolveRepoRoot(flags);
  const index = syncReferences(repoRoot);
  console.log(
    `Synced references/index.json -> ${index.project_count} projects, ${index.total_images} images (${index.total_size_mb} MB)`
  );
}

function cmdList(flags) {
  const repoRoot = resolveRepoRoot(flags);
  const index = syncReferences(repoRoot);
  const refsRoot = toPosix(path.join(repoRoot, 'references'));
  console.log(
    JSON.stringify(
      {
        references_dir: refsRoot,
        project_count: index.project_count,
        total_images: index.total_images,
        projects: index.projects.map((p) => ({
          id: p.id,
          image_count: p.image_count,
          notes: p.notes,
          preview_image: p.images[0] ? `${refsRoot}/${p.images[0]}` : null,
        })),
      },
      null,
      2
    )
  );
}

function cmdShow(positional, flags) {
  const projectId = positional[0];
  if (!projectId) {
    console.error('Usage: design-vault show <project-folder>');
    process.exit(1);
  }
  const repoRoot = resolveRepoRoot(flags);
  const index = loadIndex(repoRoot);
  const project = index.projects.find((p) => p.id.toLowerCase() === projectId.toLowerCase());
  if (!project) {
    console.error(`Project "${projectId}" not found in references/. Run \`design-vault list\` to see available folders.`);
    process.exit(1);
  }
  const refsRoot = toPosix(path.join(repoRoot, 'references'));
  console.log(
    JSON.stringify(
      {
        id: project.id,
        notes: project.notes,
        image_count: project.image_count,
        images: project.images.map((rel) => `${refsRoot}/${rel}`),
      },
      null,
      2
    )
  );
}

/* ===========================
 * install / update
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

  let repoRoot;
  if (source && (/^(https?:\/\/|git@|ssh:\/\/)/.test(source) || source.endsWith('.git'))) {
    const syncDir = path.join(GLOBAL_HOME, 'repo');
    if (fs.existsSync(path.join(syncDir, '.git'))) {
      console.log(`Updating synced Design Vault in ${syncDir}...`);
      execFileSync('git', ['-C', syncDir, 'pull', '--ff-only'], { stdio: 'inherit' });
    } else {
      console.log(`Cloning Design Vault (shallow) into ${syncDir}...`);
      execFileSync('git', ['clone', '--depth', '1', source, syncDir], { stdio: 'inherit' });
    }
    repoRoot = syncDir;
  } else if (source && fs.existsSync(path.resolve(source))) {
    repoRoot = path.resolve(source);
  } else {
    const isNpxCache = CLI_REPO_ROOT.includes('_npx') || CLI_REPO_ROOT.includes('npm-cache');
    if (isNpxCache) {
      const syncDir = path.join(GLOBAL_HOME, 'repo');
      fs.mkdirSync(syncDir, { recursive: true });
      await fsp.cp(path.join(CLI_REPO_ROOT, 'bin'), path.join(syncDir, 'bin'), { recursive: true, force: true });
      await fsp.cp(path.join(CLI_REPO_ROOT, 'skill'), path.join(syncDir, 'skill'), { recursive: true, force: true });
      if (fs.existsSync(path.join(CLI_REPO_ROOT, 'references'))) {
        await fsp.cp(path.join(CLI_REPO_ROOT, 'references'), path.join(syncDir, 'references'), { recursive: true, force: true });
      }
      repoRoot = syncDir;
    } else {
      repoRoot = CLI_REPO_ROOT;
    }
  }

  const index = syncReferences(repoRoot);

  fs.writeFileSync(
    GLOBAL_CONFIG_PATH,
    JSON.stringify({ repoRoot, installedAt: new Date().toISOString() }, null, 2) + '\n',
    'utf-8'
  );

  const skillSrcDir = path.join(repoRoot, 'skill', 'design-vault');
  const cliPath = toPosix(path.join(repoRoot, 'bin', 'cli.mjs'));
  const refsPath = toPosix(path.join(repoRoot, 'references'));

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

  const template = fs.readFileSync(path.join(skillSrcDir, 'SKILL.md'), 'utf-8');
  const rendered = template
    .replaceAll('{{CLI_CMD}}', `node "${cliPath}"`)
    .replaceAll('{{REFS_DIR}}', refsPath);

  for (const destRoot of destRoots) {
    const destSkill = path.join(destRoot, 'design-vault');
    const destRefs = path.join(destSkill, 'references');
    fs.mkdirSync(destRefs, { recursive: true });
    fs.writeFileSync(path.join(destSkill, 'SKILL.md'), rendered, 'utf-8');

    const srcRefs = path.join(skillSrcDir, 'references');
    if (fs.existsSync(srcRefs)) {
      for (const f of fs.readdirSync(srcRefs)) {
        fs.copyFileSync(path.join(srcRefs, f), path.join(destRefs, f));
      }
    }
    console.log(`  [OK] Installed design-vault skill -> ${destSkill}`);
  }

  console.log('');
  console.log(`Ready! Connected to ${index.project_count} designer projects (${index.total_images} images) at ${refsPath}`);
  console.log('In your AI agent (Antigravity / Claude Code / Codex), just ask:');
  console.log('  - "Сделай сайт для стоматологии" (или /design-vault init)');
  console.log('  - /design-vault doctor   — verify agent can read our mockups');
  console.log('  - /design-vault audit    — check code for AI slop & DESIGN.md compliance');
  console.log('  - /design-vault update   — pull latest designer mockups from Git');
}

function cmdUpdate(flags) {
  const repoRoot = resolveRepoRoot(flags);
  if (!fs.existsSync(path.join(repoRoot, '.git'))) {
    console.log(`Vault at ${repoRoot} is not a Git clone. Re-run install with --source <git-url>.`);
    return;
  }
  console.log(`Pulling latest designer mockups in ${repoRoot}...`);
  execFileSync('git', ['-C', repoRoot, 'pull', '--ff-only'], { stdio: 'inherit' });
  const index = syncReferences(repoRoot);
  console.log(`Updated! ${index.project_count} projects, ${index.total_images} images ready.`);
}

/* ===========================
 * doctor
 * =========================== */
function cmdDoctor(positional, flags) {
  const repoRoot = resolveRepoRoot(flags);
  const projectDir = positional[0] ? path.resolve(positional[0]) : process.cwd();
  const index = syncReferences(repoRoot);
  const refsDir = path.join(repoRoot, 'references');

  let readableSample = 0;
  let missingSample = 0;
  for (const p of index.projects.slice(0, 5)) {
    for (const rel of p.images.slice(0, 3)) {
      const full = path.join(refsDir, rel);
      if (fs.existsSync(full) && fs.statSync(full).size > 100) readableSample++;
      else missingSample++;
    }
  }

  const hasSkill =
    fs.existsSync(path.join(projectDir, '.agents', 'skills', 'design-vault', 'SKILL.md')) ||
    fs.existsSync(path.join(projectDir, '.claude', 'skills', 'design-vault', 'SKILL.md')) ||
    fs.existsSync(path.join(os.homedir(), '.gemini', 'config', 'skills', 'design-vault', 'SKILL.md')) ||
    fs.existsSync(path.join(os.homedir(), '.claude', 'skills', 'design-vault', 'SKILL.md')) ||
    fs.existsSync(path.join(os.homedir(), '.codex', 'skills', 'design-vault', 'SKILL.md'));

  const hasDesignMd = fs.existsSync(path.join(projectDir, 'DESIGN.md'));

  const checks = [
    {
      name: 'References library indexed',
      ok: true,
      detail: `${index.project_count} projects, ${index.total_images} images (${index.total_size_mb} MB) in ${toPosix(refsDir)}`,
    },
    {
      name: 'Mockup image readability',
      ok: missingSample === 0,
      detail:
        index.total_images === 0
          ? 'No mockups added yet — drop project folders into references/'
          : `${readableSample} sample images verified readable, ${missingSample} missing`,
    },
    {
      name: 'Universal skill installed',
      ok: hasSkill,
      severity: hasSkill ? 'ok' : 'warn',
      detail: hasSkill ? 'Found in agent skills folder' : 'Not installed in current folder (run `design-vault install`)',
    },
    {
      name: 'Project DESIGN.md',
      ok: hasDesignMd,
      severity: hasDesignMd ? 'ok' : 'info',
      detail: hasDesignMd ? 'Present' : 'Will be created when agent plans the site',
    },
  ];

  if (flags.json) {
    console.log(JSON.stringify({ repoRoot, projectDir, checks }, null, 2));
  } else {
    console.log(`Design Vault Doctor (${repoRoot})`);
    console.log('─'.repeat(60));
    for (const c of checks) {
      const tag = c.ok ? '[PASS]' : c.severity === 'warn' ? '[WARN]' : c.severity === 'info' ? '[INFO]' : '[FAIL]';
      console.log(`  ${tag} ${c.name}: ${c.detail}`);
    }
  }

  if (checks.some((c) => !c.ok && !c.severity)) process.exit(1);
}

/* ===========================
 * audit (Deterministic Anti-AI-Slop Check)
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

function cmdAudit(positional, flags) {
  const targetDir = positional[0] ? path.resolve(positional[0]) : process.cwd();
  const issues = [];
  const add = (severity, rule, message, file = '') =>
    issues.push({ severity, rule, message, file: file ? toPosix(path.relative(targetDir, file)) : '' });

  const designMdPath = path.join(targetDir, 'DESIGN.md');
  let designMdLower = '';
  if (!fs.existsSync(designMdPath)) {
    add('P0', 'missing-design-md', 'DESIGN.md is missing. Study a mockup from references/ and write DESIGN.md before coding!');
  } else {
    const text = fs.readFileSync(designMdPath, 'utf-8');
    designMdLower = text.toLowerCase();
    if (!/anchor[_\s-]*project\**\s*:\**\s*\S+/i.test(text) && !/anchor[_\s-]*slug\**\s*:\**\s*\S+/i.test(text)) {
      add('P0', 'missing-anchor-reference', 'DESIGN.md must name the chosen `Anchor-Project: <folder>` from references/.');
    }
  }

  const files = walkSourceFiles(targetDir);
  if (files.length === 0) {
    add('P1', 'no-ui-files', 'No UI source files (.html/.css/.tsx/.jsx/.vue/.svelte) found.');
  }

  const allowsPurpleGradient =
    designMdLower.includes('allow-ai-gradient') ||
    designMdLower.includes('purple gradient') ||
    designMdLower.includes('#6366f1') ||
    designMdLower.includes('#8b5cf6');
  const allowsGlass =
    designMdLower.includes('glassmorphism') &&
    !designMdLower.includes('zero glassmorphism') &&
    !designMdLower.includes('no glassmorphism');

  const slopGradients = [
    /\b(from|via|to)-(purple|indigo|violet|fuchsia)-(400|500|600|700)\b/gi,
    /linear-gradient\([^)]*(#6366f1|#8b5cf6|#a855f7|#ec4899)/gi,
  ];
  const placeholders = [/\blorem ipsum\b/i, /\bacme corp\b/i, /\brevolutionize your\b/i, /\bsupercharge your\b/i, /\bjohn doe\b/i];
  const emojiHeading = /<h[1-3][^>]*>[^<]*[🚀✨🔥💡⚡🎯][^<]*<\/h[1-3]>/gi;

  let cssVarDecls = 0;
  let cssVarUses = 0;
  const radii = new Set();

  for (const file of files) {
    const content = fs.readFileSync(file, 'utf-8');
    cssVarDecls += (content.match(/--[a-z][a-z0-9-]*\s*:/g) ?? []).length;
    cssVarUses += (content.match(/var\(--[a-z][a-z0-9-]*/g) ?? []).length;

    if (!allowsPurpleGradient) {
      for (const re of slopGradients) {
        const m = content.match(re);
        if (m) {
          add('P0', 'ai-slop-gradient', `Uninvited purple/indigo AI gradient (${m[0]}).`, file);
          break;
        }
      }
    }

    if (!allowsGlass && /blur-3xl[\s\S]{0,80}(purple|indigo|pink|cyan|violet)/i.test(content)) {
      add('P0', 'ai-slop-glow-orb', 'Decorative glowing blur-3xl orb detected.', file);
    }

    for (const re of placeholders) {
      const m = content.match(re);
      if (m) add('P1', 'placeholder-copy', `Placeholder text detected: "${m[0]}".`, file);
    }

    if (emojiHeading.test(content)) {
      add('P2', 'emoji-heading-slop', 'Decorative emoji inside heading tag (h1-h3).', file);
    }

    for (const r of content.match(/\brounded-(none|sm|md|lg|xl|2xl|3xl)\b/g) ?? []) {
      radii.add(r);
    }
  }

  if (files.length > 0 && cssVarDecls < 3) {
    add('P1', 'missing-css-tokens', `Only ${cssVarDecls} CSS variables found. Define design tokens from DESIGN.md in :root / @theme.`);
  }
  if (files.length > 0 && cssVarDecls >= 3 && cssVarUses === 0) {
    add('P2', 'unused-css-tokens', 'CSS tokens declared but never referenced via var(--...).');
  }
  if (radii.size >= 5) {
    add('P1', 'inconsistent-radii', `Too many mixed border-radius classes (${[...radii].join(', ')}). Keep 1-2 consistent radii.`);
  }

  const p0 = issues.filter((i) => i.severity === 'P0').length;
  const p1 = issues.filter((i) => i.severity === 'P1').length;
  const p2 = issues.filter((i) => i.severity === 'P2').length;
  const score = Math.max(0, 100 - p0 * 25 - p1 * 10 - p2 * 4);
  const passed = p0 === 0;

  if (flags.json) {
    console.log(JSON.stringify({ passed, score, files_scanned: files.length, p0, p1, p2, issues }, null, 2));
  } else {
    console.log(`Design Vault Audit — ${targetDir}`);
    console.log('─'.repeat(60));
    console.log(`  Score: ${score}/100 | Files: ${files.length} | P0: ${p0}, P1: ${p1}, P2: ${p2}`);
    if (issues.length === 0) console.log('  [PASS] Clean! Zero AI-slop violations.');
    else {
      for (const iss of issues) {
        console.log(`  [${iss.severity}] ${iss.rule}${iss.file ? ` (${iss.file})` : ''}: ${iss.message}`);
      }
    }
  }

  if (!passed) process.exit(1);
}

function printHelp() {
  console.log(`design-vault — Zero-dependency Git mockup library & universal AI design skill

Commands:
  install [--providers antigravity,claude,codex|all] [--scope project|global] [--source <git-url|path>] [--dir <path>]
  sync                        Scan references/<folders> and update references/index.json
  list                        List all designer mockup projects in references/
  show <project-folder>       Print all image paths & notes of a mockup project
  update                      Pull latest designer mockups from Git
  doctor [project-dir]        Verify library, images, and skill installation
  audit [project-dir]         Run deterministic Anti-AI-Slop & DESIGN.md check
`);
}

async function main() {
  const { positional, flags } = parseArgs(process.argv.slice(2));
  const cmd = positional[0];
  const rest = positional.slice(1);

  switch (cmd) {
    case 'install': await cmdInstall(flags); break;
    case 'sync': cmdSync(flags); break;
    case 'list': cmdList(flags); break;
    case 'show': cmdShow(rest, flags); break;
    case 'update': cmdUpdate(flags); break;
    case 'doctor': cmdDoctor(rest, flags); break;
    case 'audit': cmdAudit(rest, flags); break;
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
