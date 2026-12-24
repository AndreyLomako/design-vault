import fs from 'node:fs';
import fsPromises from 'node:fs/promises';
import path from 'node:path';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import { config } from './config.js';
import { waitForDatabase } from './db/pool.js';
import { runMigrations } from './db/migrate.js';
import { registerProjectRoutes } from './routes/projects.js';
import { registerConnectRoutes } from './routes/connect.js';
import { registerMcpRoute } from './mcp/mcpServer.js';

async function start() {
  await fsPromises.mkdir(config.vaultDir, { recursive: true });
  await waitForDatabase();
  await runMigrations();

  const app = Fastify({
    logger: {
      level: process.env.LOG_LEVEL ?? 'info',
    },
    bodyLimit: 50 * 1024 * 1024,
  });

  await app.register(cors, {
    origin: true,
    credentials: true,
  });

  await app.register(multipart, {
    limits: {
      fileSize: 40 * 1024 * 1024, // 40MB per mockup
      files: 60, // up to 60 screens in one batch
    },
  });

  // Optional API token protection for Studio API when deployed publicly
  if (config.protectStudio) {
    app.addHook('onRequest', async (req, reply) => {
      if (
        req.url.startsWith('/api/') &&
        !req.url.startsWith('/api/connect/install.') &&
        !req.url.startsWith('/api/connect/skill/')
      ) {
        const auth = req.headers.authorization;
        const ok = auth === `Bearer ${config.apiToken}`;
        if (!ok) {
          return reply.code(401).send({ error: 'Unauthorized' });
        }
      }
    });
  }

  // Healthcheck
  app.get('/health', async () => ({
    status: 'ok',
    service: 'design-vault',
    mcpEndpoint: '/mcp',
  }));

  // Serve processed mockup images & slices
  await app.register(fastifyStatic, {
    root: config.vaultDir,
    prefix: '/media/',
    decorateReply: false,
    maxAge: '7d',
  });

  // REST API + Connect snippets + Remote MCP
  await registerProjectRoutes(app);
  await registerConnectRoutes(app);
  await registerMcpRoute(app);

  // Serve built Web Studio UI if present
  if (fs.existsSync(config.studioDistDir)) {
    await app.register(fastifyStatic, {
      root: config.studioDistDir,
      prefix: '/',
      wildcard: false,
    });

    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith('/api/') || req.url.startsWith('/mcp') || req.url.startsWith('/media/')) {
        return reply.code(404).send({ error: 'Not found' });
      }
      const indexPath = path.join(config.studioDistDir, 'index.html');
      return reply.type('text/html; charset=utf-8').send(fs.createReadStream(indexPath));
    });
  }

  await app.listen({ port: config.port, host: config.host });
  app.log.info(`Design Vault ready at http://localhost:${config.port} (MCP: /mcp)`);
}

start().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
