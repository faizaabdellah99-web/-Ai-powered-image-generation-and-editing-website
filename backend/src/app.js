import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import authRoutes from './routes/auth.js';
import creditRoutes from './routes/credits.js';
import aiRoutes from './routes/ai.js';
import assetRoutes from './routes/assets.js';
import designRoutes from './routes/designs.js';
import { errorHandler } from './middleware/errors.js';

export function createApp() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (req, res) => res.json({ ok: true }));
  app.get('/api/config', (req, res) =>
    res.json({ aiProvider: config.aiProvider, testTopup: config.testTopup, topupAmount: config.topupAmount })
  );

  app.use('/api/auth', authRoutes);
  app.use('/api/credits', creditRoutes);
  app.use('/api/ai', aiRoutes);
  app.use('/api/assets', assetRoutes);
  app.use('/api/designs', designRoutes);
  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

  // In production, serve the built React app from the same origin.
  const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../frontend/dist');
  if (fs.existsSync(dist)) app.use(express.static(dist));

  app.use(errorHandler);
  return app;
}
