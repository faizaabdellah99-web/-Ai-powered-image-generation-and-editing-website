import { assertConfig, config } from './config.js';
import { connectDb } from './db.js';
import { createApp } from './app.js';
import { clearStaleHolds, MAX_HOLD_TTL } from './services/credits.js';

try {
  assertConfig();
  await connectDb();
  createApp().listen(config.port, () => {
    console.log(
      `API on http://localhost:${config.port} (AI: Pollinations.ai | rembg: ${config.rembgUrl}, model=${config.rembgModel})`,
    );
  });

  // Periodic sweep: expire stale holds across ALL users every 2 minutes.
  // Uses MAX_HOLD_TTL so a legitimate long-running rembg request is never
  // prematurely unlocked by the background sweep.
  const SWEEP_INTERVAL_MS = 2 * 60 * 1000; // 2 minutes
  setInterval(() => clearStaleHolds(null, MAX_HOLD_TTL), SWEEP_INTERVAL_MS).unref();
  console.log(`[credits] stale-hold sweep scheduled every ${SWEEP_INTERVAL_MS / 1000} s (TTL=${MAX_HOLD_TTL} ms)`);
} catch (err) {
  console.error('Startup failed:', err.message);
  process.exit(1);
}
