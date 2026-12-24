import fs from 'node:fs';
import path from 'node:path';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import { config } from './config.js';
import { ensureVaultReady } from './services/vaultStore.js';
import { registerProjectRoutes } from './routes/projects.js';
import { registerConnectRoutes } from './routes/connect.js';

async function start() {
  await ensureVaultReady();

  const app = Fastify({
    logger: { level: process.env.LOG_LEVEL ?? 'info' },
    bodyLimit: 50 * 1024 * 1024,
  });

  await app.register(cors, { origin: true });
  await app.register(multipart, {
    limits: {
      fileSize: 40 * 1024 * 1024,
      files: 60,
    },
  });

  app.get('/health', async () => ({
    status: 'ok',
    mode: 'git-first',
    vaultDir: config.vaultDir,
  }));

  await app.register(fastifyStatic, {
    root: config.vaultDir,
    prefix: '/media/',
    decorateReply: false,
    maxAge: '1d',
  });

  await registerProjectRoutes(app);
  await registerConnectRoutes(app);

  if (fs.existsSync(config.studioDistDir)) {
    await app.register(fastifyStatic, {
      root: config.studioDistDir,
      prefix: '/',
      wildcard: false,
    });

    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith('/api/') || req.url.startsWith('/media/')) {
        return reply.code(404).send({ error: 'Not found' });
      }
      return reply.type('text/html; charset=utf-8').send(fs.createReadStream(path.join(config.studioDistDir, 'index.html')));
    });
  }

  await app.listen({ port: config.port, host: config.host });
  console.log(`\n  Design Vault Studio ready -> http://localhost:${config.port}`);
  console.log(`  Git-tracked vault folder  -> ${config.vaultDir}\n`);
}

start().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
