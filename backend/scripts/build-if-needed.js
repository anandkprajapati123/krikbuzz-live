import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

// A production image can omit dev dependencies after building the client.
if (process.env.NODE_ENV !== 'production' || !existsSync('frontend/dist/index.html')) {
  const { build } = await import('vite');
  await build({ root: resolve('frontend') });
}
