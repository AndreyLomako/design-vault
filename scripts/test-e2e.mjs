import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import sharp from '../server/node_modules/sharp/lib/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const CLI = path.join(REPO_ROOT, 'bin', 'design-vault.mjs');
const PORT = 4319;
const BASE_URL = `http://127.0.0.1:${PORT}`;

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

function runCli(args, expectFail = false) {
  try {
    const out = execFileSync(process.execPath, [CLI, ...args], {
      cwd: REPO_ROOT,
      encoding: 'utf-8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    if (expectFail) throw new Error(`Expected CLI to fail for: ${args.join(' ')}`);
    return out;
  } catch (err) {
    if (expectFail) {
      return `${err.stdout ?? ''}\n${err.stderr ?? ''}`;
    }
    throw new Error(`CLI failed (${args.join(' ')}): ${err.stderr || err.message}`);
  }
}

async function createSyntheticLandingPng() {
  const svg = `
  <svg width="1440" height="4200" xmlns="http://www.w3.org/2000/svg">
    <rect x="0" y="0" width="1440" height="1080" fill="#141413"/>
    <rect x="96" y="280" width="920" height="140" fill="#F6F5F1"/>
    <rect x="96" y="560" width="260" height="60" fill="#C84B31"/>
    <rect x="0" y="1080" width="1440" height="120" fill="#F6F5F1"/>
    <rect x="0" y="1200" width="1440" height="1060" fill="#F6F5F1"/>
    <rect x="96" y="1380" width="390" height="360" fill="#FFFFFF" stroke="#E3E0D8" stroke-width="2"/>
    <rect x="525" y="1380" width="390" height="360" fill="#FFFFFF" stroke="#E3E0D8" stroke-width="2"/>
    <rect x="0" y="2260" width="1440" height="120" fill="#FFFFFF"/>
    <rect x="0" y="2380" width="1440" height="1040" fill="#FFFFFF"/>
    <rect x="96" y="2580" width="600" height="720" fill="#F6F5F1"/>
    <rect x="0" y="3420" width="1440" height="780" fill="#141413"/>
  </svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

async function waitForHealth() {
  for (let i = 0; i < 25; i++) {
    try {
      const res = await fetch(`${BASE_URL}/health`);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('Local Web Studio server did not start in time');
}

async function main() {
  console.log('Running Design Vault Git-First E2E Test...');

  const serverProc = spawn(process.execPath, [path.join(REPO_ROOT, 'server', 'dist', 'index.js')], {
    cwd: REPO_ROOT,
    env: { ...process.env, PORT: String(PORT), VAULT_ROOT: REPO_ROOT, LOG_LEVEL: 'error' },
    stdio: 'pipe',
  });

  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'dv-e2e-'));
  let createdSlug = null;

  try {
    await waitForHealth();
    const html = await fetch(`${BASE_URL}/`).then((r) => r.text());
    assert(html.includes('Design Vault'), 'Web Studio UI not served');
    console.log('  [1/7] Zero-Docker Web Studio server & UI OK');

    // 2. Create project + upload tall 1440x4200 mockup -> file-based vault/
    const createRes = await fetch(`${BASE_URL}/api/projects`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'E2E Test Clinic',
        niche: 'medicine',
        mood: 'warm swiss editorial',
        style_tags: ['editorial', 'minimal'],
        is_gold_standard: true,
      }),
    }).then((r) => r.json());
    createdSlug = createRes.project.slug;
    assert(createdSlug, 'Failed to create project');

    const pngBuf = await createSyntheticLandingPng();
    const form = new FormData();
    form.append('page_type', 'home');
    form.append('files', new Blob([pngBuf], { type: 'image/png' }), 'home-landing.png');
    const uploadRes = await fetch(`${BASE_URL}/api/projects/${createdSlug}/screens`, {
      method: 'POST',
      body: form,
    }).then((r) => r.json());

    const screen = uploadRes.screens[0];
    assert(screen.width === 1280, `Expected 1280px normalized width, got ${screen.width}`);
    assert(screen.slices.length >= 3, `Expected >=3 smart slices, got ${screen.slices.length}`);
    assert(
      fs.existsSync(path.join(REPO_ROOT, 'vault', 'projects', createdSlug, 'project.json')),
      'project.json not saved in vault/'
    );
    console.log(
      `  [2/7] Upload + Git-friendly 1280px WebP Smart Slicing OK (${screen.slices.length} slices, ${screen.palette.length} hex colors)`
    );

    // 3. CLI list --pending & slices (real readable WebP paths!)
    const pending = JSON.parse(runCli(['list', '--pending']));
    assert(pending.projects.some((p) => p.slug === createdSlug), 'Pending project missing in CLI list');

    const slicesOut = JSON.parse(runCli(['slices', createdSlug, '--limit', '3']));
    assert(slicesOut.selected_slices.length === 3, 'Expected 3 selected slices');
    for (const sl of slicesOut.selected_slices) {
      assert(fs.existsSync(sl.image_path) && fs.statSync(sl.image_path).size > 300, `Slice missing: ${sl.image_path}`);
    }
    console.log('  [3/7] CLI list --pending & slices WebP paths OK');

    // 4. CLI save-dna (Agent-Native Indexing) + search + dna + components
    const dnaFile = path.join(tmpDir, 'dna.json');
    await fsp.writeFile(
      dnaFile,
      JSON.stringify({
        niche: 'dentistry-medicine',
        mood: 'warm swiss editorial',
        style_tags: ['editorial', 'swiss-grid', 'warm-minimal'],
        polarity: 'light',
        design_dna: {
          aesthetic_archetype: 'Warm Swiss Editorial Medical',
          summary: 'Calm high-trust layout with dark editorial hero and warm paper service grids.',
          signature_moves: ['1px stone dividers', 'dark-to-light rhythm', 'restrained terracotta accent'],
          best_used_for: ['dentistry', 'medical'],
        },
        slice_annotations: [
          { slice_id: screen.slices[0].id, section_type: 'hero', components: ['split-hero'], caption: 'Dark hero' },
          { slice_id: screen.slices[1].id, section_type: 'services', components: ['service-grid'], caption: 'Services grid' },
        ],
      }),
      'utf-8'
    );

    const saveOut = JSON.parse(runCli(['save-dna', createdSlug, '--file', dnaFile]));
    assert(saveOut.saved === true && saveOut.updated_slices === 2, 'CLI save-dna failed');

    const searchOut = JSON.parse(runCli(['search', 'dentistry', '--niche', 'dentistry']));
    assert(searchOut.matches[0]?.project?.slug === createdSlug, 'CLI search ranking failed');

    const compOut = JSON.parse(runCli(['components', 'services']));
    assert(compOut.matches.length >= 1 && fs.existsSync(compOut.matches[0].image_path), 'CLI components failed');
    console.log('  [4/7] CLI save-dna, search & components OK');

    // 5. CLI install into a simulated teammate project (Antigravity + Claude Code + Codex) + doctor
    const teammateProj = path.join(tmpDir, 'dentistry-site');
    await fsp.mkdir(teammateProj, { recursive: true });
    runCli(['install', '--providers', 'all', '--dir', teammateProj]);

    const agySkill = path.join(teammateProj, '.agents', 'skills', 'design-vault', 'SKILL.md');
    const claudeSkill = path.join(teammateProj, '.claude', 'skills', 'design-vault', 'SKILL.md');
    assert(fs.existsSync(agySkill) && fs.existsSync(claudeSkill), 'Universal skill not installed for all agents');
    const skillText = fs.readFileSync(agySkill, 'utf-8');
    assert(!skillText.includes('{{CLI_CMD}}'), 'Template placeholders not substituted in SKILL.md');

    const doctorJson = JSON.parse(runCli(['doctor', teammateProj, '--json']));
    assert(doctorJson.checks.every((c) => c.ok || c.severity === 'info'), `Doctor failed: ${JSON.stringify(doctorJson)}`);
    console.log('  [5/7] CLI install (Antigravity / Claude Code / Codex) & doctor self-test OK');

    // 6. Deterministic Anti-AI-Slop Audit: BAD site must FAIL
    const badSite = path.join(tmpDir, 'bad-slop-site');
    await fsp.mkdir(badSite, { recursive: true });
    await fsp.writeFile(
      path.join(badSite, 'index.html'),
      `<div class="bg-gradient-to-r from-purple-600 to-indigo-600 rounded-none rounded-sm rounded-md rounded-lg rounded-2xl rounded-3xl">
         <div class="blur-3xl bg-purple-500"></div>
         <h1>🚀 Revolutionize your clinic!</h1>
         <p>Lorem ipsum dolor sit amet</p>
       </div>`,
      'utf-8'
    );
    const badAuditOut = runCli(['audit', badSite, '--json'], true);
    const badAudit = JSON.parse(badAuditOut);
    assert(badAudit.passed === false && badAudit.p0 >= 2, `Bad site should fail audit with P0s: ${badAuditOut}`);
    console.log(`  [6/7] Anti-Slop Auditor caught AI-slop site (score: ${badAudit.score}/100, P0: ${badAudit.p0})`);

    // 7. Deterministic Anti-AI-Slop Audit: CLEAN site locked to DESIGN.md must PASS 100/100
    const cleanSite = path.join(tmpDir, 'clean-dentistry-site');
    await fsp.mkdir(cleanSite, { recursive: true });
    await fsp.writeFile(
      path.join(cleanSite, 'DESIGN.md'),
      `# Project Design System\n- **Anchor-Slug:** \`${createdSlug}\`\n`,
      'utf-8'
    );
    await fsp.writeFile(
      path.join(cleanSite, 'styles.css'),
      `:root { --bg: #F6F5F1; --surface: #FFFFFF; --ink: #141413; --accent: #C84B31; }
       body { background: var(--bg); color: var(--ink); }
       .btn { background: var(--accent); color: var(--surface); }`,
      'utf-8'
    );
    await fsp.writeFile(
      path.join(cleanSite, 'index.html'),
      `<main><h1>Эстетическая стоматология в центре Москвы</h1><button class="btn">Записаться на приём</button></main>`,
      'utf-8'
    );
    const cleanAudit = JSON.parse(runCli(['audit', cleanSite, '--json']));
    assert(cleanAudit.passed === true && cleanAudit.score === 100, `Clean site should pass 100/100: ${JSON.stringify(cleanAudit)}`);
    console.log(`  [7/7] Anti-Slop Auditor passed clean DESIGN.md site (score: ${cleanAudit.score}/100)`);

    console.log('\nALL GIT-FIRST E2E CHECKS PASSED!');
  } finally {
    if (createdSlug) {
      await fetch(`${BASE_URL}/api/projects/${createdSlug}`, { method: 'DELETE' }).catch(() => undefined);
    }
    serverProc.kill();
    await fsp.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

main().catch((err) => {
  console.error('\nE2E TEST FAILED:', err);
  process.exit(1);
});
