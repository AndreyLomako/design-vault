import fs from 'node:fs/promises';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { config } from '../config.js';

export async function registerConnectRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/connect/config', async (req) => {
    const hostHeader = req.headers.host;
    const proto = (req.headers['x-forwarded-proto'] as string) || 'http';
    const baseUrl =
      config.publicUrl && !config.publicUrl.includes('localhost')
        ? config.publicUrl
        : hostHeader
          ? `${proto}://${hostHeader}`
          : config.publicUrl;

    const mcpUrl = `${baseUrl}/mcp`;
    const token = config.apiToken;

    return {
      baseUrl,
      mcpUrl,
      token,
      clients: {
        antigravity: {
          title: 'Antigravity',
          mcpConfigPath: '.agents/plugins/design-vault/mcp_config.json (или ~/.gemini/config/mcp_config.json)',
          mcpConfigJson: JSON.stringify(
            {
              mcpServers: {
                'design-vault': {
                  url: `${mcpUrl}?token=${token}`,
                  headers: {
                    Authorization: `Bearer ${token}`,
                  },
                },
              },
            },
            null,
            2
          ),
          skillPath: '.agents/plugins/design-vault/ (plugin.json + mcp_config.json + skills/design-vault/SKILL.md)',
          installPs1: `iwr -useb "${baseUrl}/api/connect/install.ps1" | iex`,
          installSh: `curl -fsSL "${baseUrl}/api/connect/install.sh" | bash -s -- --url "${baseUrl}" --token "${token}" --target antigravity`,
        },
        claude: {
          title: 'Claude Code',
          mcpCommand: `claude mcp add --transport http design-vault "${mcpUrl}" --header "Authorization: Bearer ${token}"`,
          skillPath: '.claude/skills/design-vault/SKILL.md',
          installSh: `curl -fsSL "${baseUrl}/api/connect/install.sh" | bash -s -- --url "${baseUrl}" --token "${token}" --target claude`,
        },
        codex: {
          title: 'OpenAI Codex',
          mcpCommand: `codex mcp add design-vault --url "${mcpUrl}"`,
          configToml: `[mcp_servers.design-vault]\nurl = "${mcpUrl}"\nhttp_headers = { Authorization = "Bearer ${token}" }`,
          skillPath: '.agents/skills/design-vault/SKILL.md',
          installSh: `curl -fsSL "${baseUrl}/api/connect/install.sh" | bash -s -- --url "${baseUrl}" --token "${token}" --target codex`,
        },
      },
    };
  });

  app.get('/api/connect/skill/SKILL.md', async (_req, reply) => {
    const filePath = path.join(config.skillDir, 'design-vault', 'SKILL.md');
    const content = await fs.readFile(filePath, 'utf-8');
    return reply.type('text/markdown; charset=utf-8').send(content);
  });

  app.get<{ Params: { filename: string } }>(
    '/api/connect/skill/references/:filename',
    async (req, reply) => {
      const safeName = path.basename(req.params.filename);
      const filePath = path.join(config.skillDir, 'design-vault', 'references', safeName);
      try {
        const content = await fs.readFile(filePath, 'utf-8');
        return reply.type('text/markdown; charset=utf-8').send(content);
      } catch {
        return reply.code(404).send({ error: 'Reference file not found' });
      }
    }
  );

  app.get('/api/connect/install.ps1', async (_req, reply) => {
    const filePath = path.join(config.skillDir, 'install.ps1');
    const content = await fs.readFile(filePath, 'utf-8');
    return reply.type('text/plain; charset=utf-8').send(content);
  });

  app.get('/api/connect/install.sh', async (_req, reply) => {
    const filePath = path.join(config.skillDir, 'install.sh');
    const content = await fs.readFile(filePath, 'utf-8');
    return reply.type('text/plain; charset=utf-8').send(content);
  });
}
