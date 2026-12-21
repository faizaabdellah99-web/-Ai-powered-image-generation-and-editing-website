import path from 'node:path';
import { fileURLToPath } from 'node:url';

const backendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

try {
  process.loadEnvFile(path.join(backendDir, '.env')); // works regardless of cwd
} catch (err) {
  if (err.code !== 'ENOENT') throw err;
}

const env = process.env;
const isProduction = env.NODE_ENV === 'production';

// Minimum rembg timeout: 300 s. Default: 600 s (covers first-run model download
// + CPU inference on slow hardware). Override with REMBG_TIMEOUT_MS in .env.
const REMBG_TIMEOUT_MIN_MS = 300_000;
const rembgTimeoutRaw = Number(env.REMBG_TIMEOUT_MS);
const rembgTimeoutMs = Number.isFinite(rembgTimeoutRaw) && rembgTimeoutRaw >= REMBG_TIMEOUT_MIN_MS
  ? rembgTimeoutRaw
  : 600_000;

export const config = {
  port:        Number(env.PORT) || 4000,
  mongoUri:    env.MONGODB_URI  || 'mongodb://127.0.0.1:27017/canvas-ai',
  jwtSecret:   env.JWT_SECRET   || '',

  // Local rembg HTTP sidecar: POST /api/remove  (https://github.com/danielgatis/rembg)
  // Start with: rembg s --port 7000 --no-ui
  rembgUrl:        (env.REMBG_URL   || 'http://127.0.0.1:7000').replace(/\/$/, ''),
  rembgModel:       env.REMBG_MODEL || 'u2netp',
  rembgTimeoutMs,

  uploadDir:   path.resolve(backendDir, env.UPLOAD_DIR || './uploads'),
  testTopup:   env.ENABLE_TEST_TOPUP ? env.ENABLE_TEST_TOPUP === 'true' : !isProduction,
  signupCredits: 5,
  topupAmount:   10,
};

export function assertConfig() {
  if (config.jwtSecret.length < 32) {
    throw new Error('JWT_SECRET must be set to at least 32 characters (see .env.example)');
  }
}
