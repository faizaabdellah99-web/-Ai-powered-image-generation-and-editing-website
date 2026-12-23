import { assertConfig, config } from './config.js';
import { connectDb } from './db.js';
import { createApp } from './app.js';
import { clearStaleHolds, MAX_HOLD_TTL } from './services/credits.js';

try {
  assertConfig();
  await connectDb();
  createApp().listen(config.port, () => {
    console.log(`FrameLab API running on http://localhost:${config.port}`);
  });

  // Clean up expired credit holds every 2 minutes
  setInterval(() => clearStaleHolds(null, MAX_HOLD_TTL), 2 * 60 * 1000).unref();
} catch (err) {
  console.error('Startup failed:', err.message);
  process.exit(1);
}
