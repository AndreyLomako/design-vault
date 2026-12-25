import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const CLI = path.join(REPO_ROOT, 'bin', 'cli.mjs');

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
    if (expectFail) throw new Error(`Expected failure for: ${args.join(' ')}`);
    return out;
  } catch (err) {
    if (expectFail) return `${err.stdout ?? ''}\n${err.stderr ?? ''}`;
    throw new Error(`CLI failed (${args.join(' ')}): ${err.stderr || err.message}`);
  }
}

async function main() {
  console.log('Running zero-dependency Design Vault E2E test...');

  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'dv-clean-'));
  const sampleProjDir = path.join(REPO_ROOT, 'references', '__test_editorial_arch__');

  try {
    // 1. Drop a sample mockup folder directly into references/
    await fsp.mkdir(sampleProjDir, { recursive: true });
    // Minimal valid 1x1 PNG (>100 bytes padded comment/chunks or simple buffer)
    const pngStub = Buffer.alloc(512, 0);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(pngStub, 0);
    await fsp.writeFile(path.join(sampleProjDir, '01-home.png'), pngStub);
    await fsp.writeFile(path.join(sampleProjDir, '02-modal.webp'), pngStub);
    await fsp.writeFile(
      path.join(sampleProjDir, 'dna.md'),
      '# Design DNA\n- **Summary:** Эталон швейцарской сетки и воздуха\n',
      'utf-8'
    );

    runCli(['sync']);
    const listOut = JSON.parse(runCli(['list']));
    const foundProj = listOut.projects.find((p) => p.id === '__test_editorial_arch__');
    assert(foundProj && foundProj.has_dna === true, 'Synced project or dna.md flag missing in list');
    assert(foundProj.notes.includes('швейцарской сетки'), 'Summary from dna.md not extracted into notes');

    const showOut = JSON.parse(runCli(['show', '__test_editorial_arch__']));
    assert(showOut.images.length === 2 && fs.existsSync(showOut.images[0]), 'show returned invalid image paths');
    assert(showOut.dna_file && fs.existsSync(showOut.dna_file), 'show did not return readable dna_file');
    console.log('  [1/4] Drop folder into references/ -> sync / list / show (+ dna.md) OK');

    // 2. Install universal skill into a fresh client project (Antigravity + Claude + Codex)
    const clientProj = path.join(tmpDir, 'dentistry-order');
    await fsp.mkdir(clientProj, { recursive: true });
    runCli(['install', '--providers', 'all', '--dir', clientProj]);

    const agySkill = path.join(clientProj, '.agents', 'skills', 'design-vault', 'SKILL.md');
    const claudeSkill = path.join(clientProj, '.claude', 'skills', 'design-vault', 'SKILL.md');
    assert(fs.existsSync(agySkill) && fs.existsSync(claudeSkill), 'Universal skill not installed');
    assert(!fs.readFileSync(agySkill, 'utf-8').includes('{{CLI_CMD}}'), 'CLI placeholder not resolved');

    const doctor = JSON.parse(runCli(['doctor', clientProj, '--json']));
    assert(doctor.checks.every((c) => c.ok || c.severity === 'info'), `Doctor failed: ${JSON.stringify(doctor)}`);
    console.log('  [2/4] Universal install (Antigravity / Claude Code / Codex) & doctor OK');

    // 3. Anti-Slop Audit catches bad AI-slop site
    const badSite = path.join(tmpDir, 'bad-site');
    await fsp.mkdir(badSite, { recursive: true });
    await fsp.writeFile(
      path.join(badSite, 'index.html'),
      `<div class="bg-gradient-to-r from-purple-600 to-indigo-600"><div class="blur-3xl bg-purple-500"></div><h1>🚀 Revolutionize your smile</h1><p>Lorem ipsum</p></div>`,
      'utf-8'
    );
    const badAudit = JSON.parse(runCli(['audit', badSite, '--json'], true));
    assert(badAudit.passed === false && badAudit.p0 >= 2, 'Audit did not catch AI slop');
    console.log(`  [3/4] Anti-Slop Audit caught bad AI site (score: ${badAudit.score}/100, P0: ${badAudit.p0})`);

    // 4. Anti-Slop Audit passes clean site built with DESIGN.md
    const cleanSite = path.join(tmpDir, 'construction-order');
    await fsp.mkdir(cleanSite, { recursive: true });
    await fsp.writeFile(
      path.join(cleanSite, 'DESIGN.md'),
      `# Design System & Page Plan\n- **Anchor-Project:** \`__test_editorial_arch__\`\n`,
      'utf-8'
    );
    await fsp.writeFile(
      path.join(cleanSite, 'styles.css'),
      `:root { --bg: #F6F5F1; --ink: #141413; --accent: #C84B31; } body { background: var(--bg); color: var(--ink); }`,
      'utf-8'
    );
    await fsp.writeFile(
      path.join(cleanSite, 'index.html'),
      `<main><h1>Строительство коммерческих объектов под ключ</h1></main>`,
      'utf-8'
    );
    const cleanAudit = JSON.parse(runCli(['audit', cleanSite, '--json']));
    assert(cleanAudit.passed === true && cleanAudit.score === 100, `Clean site failed audit: ${JSON.stringify(cleanAudit)}`);
    console.log(`  [4/4] Anti-Slop Audit passed clean DESIGN.md site (score: ${cleanAudit.score}/100)`);

    console.log('\nALL ZERO-DEPENDENCY TESTS PASSED!');
  } finally {
    await fsp.rm(sampleProjDir, { recursive: true, force: true }).catch(() => undefined);
    runCli(['sync']);
    await fsp.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

main().catch((err) => {
  console.error('\nTEST FAILED:', err);
  process.exit(1);
});
