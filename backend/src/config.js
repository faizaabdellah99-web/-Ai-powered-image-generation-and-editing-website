import path from 'node:path';

try {
  process.loadEnvFile(); // reads backend/.env when started from backend/
} catch (err) {
  if (err.code !== 'ENOENT') throw err;
}

const env = process.env;
const isProduction = env.NODE_ENV === 'production';

export const config = {
  port: Number(env.PORT) || 4000,
  mongoUri: env.MONGODB_URI || 'mongodb://127.0.0.1:27017/canvas-ai',
  jwtSecret: env.JWT_SECRET || '',
  aiProvider: env.AI_PROVIDER || 'mock',
  stabilityKey: env.STABILITY_API_KEY || '',
  uploadDir: path.resolve(env.UPLOAD_DIR || './uploads'),
  testTopup: env.ENABLE_TEST_TOPUP ? env.ENABLE_TEST_TOPUP === 'true' : !isProduction,
  signupCredits: 5,
  topupAmount: 10,
};

export function assertConfig() {
  if (config.jwtSecret.length < 32) {
    throw new Error('JWT_SECRET must be set to at least 32 characters (see .env.example)');
  }
  if (!['mock', 'stability'].includes(config.aiProvider)) {
    throw new Error('AI_PROVIDER must be "mock" or "stability"');
  }
  if (config.aiProvider === 'stability' && !config.stabilityKey) {
    throw new Error('STABILITY_API_KEY is required when AI_PROVIDER=stability');
  }
}
