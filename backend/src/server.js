import { assertConfig, config } from './config.js';
import { connectDb } from './db.js';
import { createApp } from './app.js';

try {
  assertConfig();
  await connectDb();
  createApp().listen(config.port, () => {
    console.log(`API on http://localhost:${config.port} (AI provider: ${config.aiProvider})`);
  });
} catch (err) {
  console.error('Startup failed:', err.message);
  process.exit(1);
}
