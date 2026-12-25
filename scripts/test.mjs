import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const CLI = path.join(REPO_ROOT, 'bin', 'cli.mjs');

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

function runNode(scriptPath, args, { expectFail = false, env = {}, includeStderr = false } = {}) {
  try {
    const res = execFileSync(process.execPath, [scriptPath, ...args], {
      cwd: REPO_ROOT,
      env: { ...process.env, ...env },
      encoding: 'utf-8',
      stdio: ['ignore', 'pipe', includeStderr ? 'pipe' : 'pipe'],
    });
    if (expectFail) throw new Error(`Expected failure for: ${args.join(' ')}`);
    return res;
  } catch (err) {
    if (expectFail) return `${err.stdout ?? ''}\n${err.stderr ?? ''}`;
    throw new Error(`Command failed (${args.join(' ')}): ${err.stderr || err.message}`);
  }
}

async function main() {
  console.log('Running zero-dependency Design Vault E2E test...');

  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'dv-clean-'));
  const sampleProjDir = path.join(REPO_ROOT, 'references', '__test_editorial_arch__');

  try {
    // 1a. Unfilled dna.md template triggers warning & placeholders are NOT written into index.json
    await fsp.mkdir(sampleProjDir, { recursive: true });
    const pngStub = Buffer.alloc(512, 0);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(pngStub, 0);
    await fsp.writeFile(path.join(sampleProjDir, '01-home.png'), pngStub);
    await fsp.writeFile(path.join(sampleProjDir, '02-390-mobile.webp'), pngStub);
    await fsp.writeFile(
      path.join(sampleProjDir, 'dna.md'),
      '# Design DNA\n- **Summary:** <1-2 строки>\n- **Polarity:** light | dark | mixed\n- **Archetype:** <например: editorial-minimal>\n- **Geometry:** <например: sharp-0-2px>\n- **Density:** airy | balanced | dense\n- **Tags:** <5-8 коротких тегов>\n- **Best-For:** <каким нишам подойдёт>\n',
      'utf-8'
    );

    const warnSync = spawnSync(process.execPath, [CLI, 'sync'], { cwd: REPO_ROOT, encoding: 'utf-8' });
    assert(warnSync.status === 0, `sync failed on template: ${warnSync.stderr}`);
    assert(
      warnSync.stderr.includes('[WARN]') && warnSync.stderr.includes('__test_editorial_arch__'),
      `sync did not warn about unfilled dna.md template: ${warnSync.stderr}`
    );
    const placeholderList = JSON.parse(runNode(CLI, ['list', '--vault', REPO_ROOT]));
    const placeholderProj = placeholderList.projects.find((p) => p.id === '__test_editorial_arch__');
    assert(
      placeholderProj.polarity === '' &&
        placeholderProj.archetype === '' &&
        placeholderProj.geometry === '' &&
        placeholderProj.density === '' &&
        placeholderProj.tags.length === 0 &&
        placeholderProj.notes === '' &&
        placeholderProj.best_for === '',
      `Placeholders leaked into index/list: ${JSON.stringify(placeholderProj)}`
    );

    // 1b. Filled dna.md -> sync + grouped desktop/mobile show
    await fsp.writeFile(
      path.join(sampleProjDir, 'dna.md'),
      '# Design DNA\n- **Summary:** Эталон швейцарской сетки и воздуха\n- **Polarity:** dark (глубокий графит)\n- **Archetype:** swiss-editorial\n- **Geometry:** sharp-0px\n- **Density:** airy\n- **Tags:** swiss, monochrome, editorial, sharp\n- **Best-For:** Архитектурные бюро, студии дизайна\n- **Borders & Shadows:** Полный отказ от `box-shadow`.\n',
      'utf-8'
    );

    runNode(CLI, ['sync']);
    const listOut = JSON.parse(runNode(CLI, ['list', '--vault', REPO_ROOT]));
    const foundProj = listOut.projects.find((p) => p.id === '__test_editorial_arch__');
    assert(foundProj && foundProj.has_dna === true, 'Synced project or dna.md flag missing in list');
    assert(foundProj.notes.includes('швейцарской сетки'), 'Summary from dna.md not extracted into notes');
    assert(foundProj.polarity === 'dark', `Expected polarity=dark, got ${foundProj.polarity}`);
    assert(foundProj.archetype === 'swiss-editorial', `Expected archetype=swiss-editorial, got ${foundProj.archetype}`);
    assert(foundProj.geometry === 'sharp-0px', `Expected geometry=sharp-0px, got ${foundProj.geometry}`);
    assert(foundProj.density === 'airy', `Expected density=airy, got ${foundProj.density}`);
    assert(Array.isArray(foundProj.tags) && foundProj.tags.includes('swiss'), 'Tags not extracted from dna.md');
    assert(foundProj.best_for.includes('Архитектурные бюро'), 'Best-For not extracted from dna.md');
    assert(listOut.archetype_groups && listOut.archetype_groups['swiss-editorial']?.includes('__test_editorial_arch__'), 'archetype_groups missing synced project');

    // Filter & anti-bias flags on list + preview triage command
    const darkList = JSON.parse(runNode(CLI, ['list', '--vault', REPO_ROOT, '--polarity', 'dark']));
    assert(darkList.projects.every((p) => p.polarity === 'dark') && darkList.projects.some((p) => p.id === '__test_editorial_arch__'), '--polarity filter failed');

    const excludedList = JSON.parse(runNode(CLI, ['list', '--vault', REPO_ROOT, '--exclude', 'acadest,__test_editorial_arch__']));
    assert(!excludedList.projects.some((p) => p.id === 'acadest' || p.id === '__test_editorial_arch__'), '--exclude filter failed');

    const queryList = JSON.parse(runNode(CLI, ['list', '--vault', REPO_ROOT, '--query', 'chamfered industrial']));
    assert(queryList.projects.length >= 1 && queryList.projects[0].id === 'hasstings', '--query relevance ranking failed');

    const shuffledList = JSON.parse(runNode(CLI, ['list', '--vault', REPO_ROOT, '--shuffle']));
    assert(shuffledList.order === 'shuffled' && shuffledList.project_count === listOut.project_count, '--shuffle failed');

    const previewOut = JSON.parse(runNode(CLI, ['preview', 'hasstings', '__test_editorial_arch__', '--vault', REPO_ROOT]));
    assert(previewOut.candidates.length === 2, 'preview did not return 2 candidates');
    assert(previewOut.candidates.every((c) => c.preview_image && fs.existsSync(c.preview_image)), 'preview did not return readable local Hero images');

    const showOut = JSON.parse(runNode(CLI, ['show', '__test_editorial_arch__', '--vault', REPO_ROOT]));
    assert(showOut.desktop_images.length === 1 && showOut.mobile_images.length === 1, 'show did not split desktop/mobile images');
    assert(showOut.dna_file && fs.existsSync(showOut.dna_file), 'show did not return readable dna_file');
    console.log('  [1/5] Maintainer sync / structured list filters / preview / show OK');

    // 2. Portable install: zero hardcoded local paths, cleans stale files, rejects local --source
    const clientProj = path.join(tmpDir, 'dentistry-order');
    const staleFile = path.join(clientProj, '.agents', 'skills', 'design-vault', 'references', 'design-plan-template.md');
    await fsp.mkdir(path.dirname(staleFile), { recursive: true });
    await fsp.writeFile(staleFile, 'stale', 'utf-8');

    const localReject = runNode(CLI, ['install', '--source', REPO_ROOT, '--dir', clientProj, '--no-prefetch'], { expectFail: true });
    assert(localReject.includes('Refusing to bind installed skill to a local filesystem path'), 'install did not reject local --source');

    runNode(CLI, ['install', '--providers', 'all', '--dir', clientProj, '--no-prefetch']);

    const agySkill = path.join(clientProj, '.agents', 'skills', 'design-vault', 'SKILL.md');
    const agyRuntime = path.join(clientProj, '.agents', 'skills', 'design-vault', 'scripts', 'vault.mjs');
    const claudeSkill = path.join(clientProj, '.claude', 'skills', 'design-vault', 'SKILL.md');
    assert(fs.existsSync(agySkill) && fs.existsSync(agyRuntime) && fs.existsSync(claudeSkill), 'Portable skill files missing');
    assert(!fs.existsSync(staleFile), 'Stale legacy template file was not cleaned on reinstall');

    const skillText = fs.readFileSync(agySkill, 'utf-8');
    assert(!skillText.includes('{{CLI_CMD}}') && !skillText.includes('{{REFS_DIR}}'), 'Unresolved placeholders in SKILL.md');
    assert(!/[A-Z]:\/Users\//i.test(skillText) && !skillText.includes(os.homedir()), 'SKILL.md leaked local machine path!');
    console.log('  [2/5] Portable install (zero local paths, stale cleanup, rejects local source) OK');

    // 3. Live GitHub sync from installed runtime into isolated cache (no local vault reference!)
    const isolatedCache = path.join(tmpDir, 'gh-cache');
    const ghList = JSON.parse(runNode(agyRuntime, ['list'], { env: { DESIGN_VAULT_CACHE: isolatedCache } }));
    assert(ghList.source.includes('github.com/AndreyLomako/design-vault'), `Expected GitHub source, got: ${ghList.source}`);
    assert(ghList.project_count >= 1, 'GitHub sync returned 0 projects');

    const ghShow = JSON.parse(runNode(agyRuntime, ['show', ghList.projects[0].id], { env: { DESIGN_VAULT_CACHE: isolatedCache } }));
    assert(ghShow.images.length > 0 && fs.existsSync(ghShow.images[0]), 'GitHub synced image is not readable on disk');
    assert(ghShow.images[0].startsWith(isolatedCache.split(path.sep).join('/')), 'Image was not loaded from isolated GitHub cache!');

    const doctor = JSON.parse(
      runNode(agyRuntime, ['doctor', clientProj, '--json'], { env: { DESIGN_VAULT_CACHE: isolatedCache } })
    );
    assert(doctor.checks.every((c) => c.ok), `Doctor failed: ${JSON.stringify(doctor)}`);
    console.log(`  [3/5] Live GitHub sync via installed runtime (${ghList.transport}, ${ghList.project_count} projects) & doctor OK`);

    // 4. Tech Linter (audit) catches AI slop, mixed vanilla CSS radii, and Anchor-forbidden shadows
    const badSite = path.join(tmpDir, 'bad-site');
    await fsp.mkdir(badSite, { recursive: true });
    await fsp.writeFile(
      path.join(badSite, 'index.html'),
      `<div class="bg-gradient-to-r from-purple-600 to-indigo-600"><div class="blur-3xl bg-purple-500"></div><h1>🚀 Revolutionize your smile</h1><p>Lorem ipsum</p></div>`,
      'utf-8'
    );
    await fsp.writeFile(
      path.join(badSite, 'styles.css'),
      `/* design-vault: __test_editorial_arch__ */
       .a { border-radius: 4px; box-shadow: 0 4px 12px rgba(0,0,0,.1); }
       .b { border-radius: 8px; box-shadow: 0 8px 20px rgba(0,0,0,.15); }
       .c { border-radius: 12px; box-shadow: 0 12px 24px rgba(0,0,0,.2); }
       .d { border-radius: 16px; }
       .e { border-radius: 24px; }`,
      'utf-8'
    );
    const badAudit = JSON.parse(runNode(CLI, ['audit', badSite, '--vault', REPO_ROOT, '--json'], { expectFail: true }));
    assert(badAudit.passed === false && badAudit.errors >= 2, 'Audit did not fail on AI-slop errors');
    assert(badAudit.score === undefined, 'Audit must not emit misleading 100/100 score');
    assert(badAudit.issues.some((i) => i.rule === 'inconsistent-css-radii'), 'Audit missed mixed vanilla CSS border-radius');
    assert(badAudit.issues.some((i) => i.rule === 'anchor-forbids-shadows'), 'Audit missed Anchor-forbidden box-shadow');
    console.log(`  [4/5] Tech Linter caught AI slop + vanilla CSS radii + Anchor shadow violations (errors: ${badAudit.errors}, warnings: ${badAudit.warnings})`);

    // 5. Tech Linter passes clean site WITHOUT DESIGN.md
    const cleanSite = path.join(tmpDir, 'construction-order');
    await fsp.mkdir(cleanSite, { recursive: true });
    await fsp.writeFile(
      path.join(cleanSite, 'styles.css'),
      `/* design-vault: __test_editorial_arch__ */
       :root { --bg: #F0EFEB; --ink: #2B2523; --accent: #352621; }
       body { background: var(--bg); color: var(--ink); }
       .btn { border-radius: 2px; background: var(--accent); }`,
      'utf-8'
    );
    await fsp.writeFile(
      path.join(cleanSite, 'index.html'),
      `<main><h1>Строительство коммерческих объектов под ключ</h1></main>`,
      'utf-8'
    );
    const cleanAudit = JSON.parse(runNode(CLI, ['audit', cleanSite, '--vault', REPO_ROOT, '--json']));
    assert(cleanAudit.passed === true && cleanAudit.errors === 0 && cleanAudit.warnings === 0, `Clean site without DESIGN.md failed audit: ${JSON.stringify(cleanAudit)}`);
    console.log('  [5/5] Tech Linter passed clean site WITHOUT DESIGN.md OK');

    console.log('\nALL ZERO-DEPENDENCY TESTS PASSED!');
  } finally {
    await fsp.rm(sampleProjDir, { recursive: true, force: true }).catch(() => undefined);
    runNode(CLI, ['sync']);
    await fsp.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

main().catch((err) => {
  console.error('\nTEST FAILED:', err);
  process.exit(1);
});
