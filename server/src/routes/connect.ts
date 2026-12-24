import { execFileSync } from 'node:child_process';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { config } from '../config.js';

function getGitInfo() {
  let remoteUrl = '';
  let dirtyFiles = 0;
  try {
    remoteUrl = execFileSync('git', ['-C', config.repoRoot, 'remote', 'get-url', 'origin'], {
      stdio: ['ignore', 'pipe', 'ignore'],
      encoding: 'utf-8',
    }).trim();
  } catch {
    remoteUrl = '';
  }
  try {
    const st = execFileSync('git', ['-C', config.repoRoot, 'status', '--porcelain', 'vault/'], {
      stdio: ['ignore', 'pipe', 'ignore'],
      encoding: 'utf-8',
    }).trim();
    dirtyFiles = st ? st.split('\n').length : 0;
  } catch {
    dirtyFiles = 0;
  }
  return { remoteUrl, dirtyFiles };
}

export async function registerConnectRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/connect/config', async () => {
    const { remoteUrl, dirtyFiles } = getGitInfo();
    const repoSpec = remoteUrl || 'https://github.com/<your-org>/<your-design-vault-repo>.git';
    const localCli = path.join(config.repoRoot, 'bin', 'design-vault.mjs').split(path.sep).join('/');

    return {
      mode: 'git-first',
      repoRoot: config.repoRoot,
      remoteUrl,
      dirtyVaultFiles: dirtyFiles,
      installFromGit: `npx --yes github:<your-org>/<your-repo> install --source "${repoSpec}"`,
      installLocal: `node "${localCli}" install --providers all`,
      publishCommands: `git add vault/\ngit commit -m "vault: add new designer mockups"\ngit push`,
      clients: {
        antigravity: {
          title: 'Antigravity',
          installCmd: `node "${localCli}" install --providers antigravity`,
          skillPath: '.agents/skills/design-vault/SKILL.md',
          initCmd: '/design-vault init',
          auditCmd: '/design-vault audit',
          critiqueCmd: '/design-vault critique',
          updateCmd: '/design-vault update',
          doctorCmd: '/design-vault doctor',
        },
        claude: {
          title: 'Claude Code',
          installCmd: `node "${localCli}" install --providers claude`,
          skillPath: '.claude/skills/design-vault/SKILL.md',
          initCmd: '/design-vault init',
          auditCmd: '/design-vault audit',
          critiqueCmd: '/design-vault critique',
          updateCmd: '/design-vault update',
          doctorCmd: '/design-vault doctor',
        },
        codex: {
          title: 'OpenAI Codex',
          installCmd: `node "${localCli}" install --providers codex`,
          skillPath: '.agents/skills/design-vault/SKILL.md',
          initCmd: '$design-vault init',
          auditCmd: '$design-vault audit',
          critiqueCmd: '$design-vault critique',
          updateCmd: '$design-vault update',
          doctorCmd: '$design-vault doctor',
        },
      },
    };
  });
}
