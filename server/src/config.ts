import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(process.env.VAULT_ROOT ?? path.resolve(__dirname, '..', '..'));

export const config = {
  port: Number(process.env.PORT ?? 4310),
  host: process.env.HOST ?? '127.0.0.1',
  repoRoot,
  vaultDir: path.join(repoRoot, 'vault'),
  studioDistDir: path.join(repoRoot, 'studio', 'dist'),
  skillDir: path.join(repoRoot, 'skill'),
};
