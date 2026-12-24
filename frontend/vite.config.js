import { defineConfig } from 'vite';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

function offlineShell() {
  const template = fileURLToPath(new URL('./service-worker.js', import.meta.url));
  return {
    name: 'krikbuzz-offline-shell',
    apply: 'build',
    writeBundle({ dir }, bundle) {
      const files = [
        'index.html',
        'icon-192.png',
        'icon-512.png',
        'manifest.webmanifest',
        ...Object.keys(bundle).filter((key) => key.startsWith('assets/') && !key.endsWith('.map')),
      ].sort();
      const source = readFileSync(template, 'utf8');
      const hash = createHash('sha256').update(source);
      for (const name of files) hash.update(name).update(readFileSync(join(dir, name)));
      const worker = source
        .replace('__VERSION__', JSON.stringify(hash.digest('hex').slice(0, 16)))
        .replace('__ASSETS__', JSON.stringify(files.map((file) => '/' + file)));
      writeFileSync(join(dir, 'sw.js'), worker);
    },
  };
}

// This app only bundles a browser client. Lucide's React Server Component
// directive isn't needed here. Leave all other build warnings visible.
export default defineConfig({
  plugins: [offlineShell()],
  build: {
    rollupOptions: {
      onwarn(warning, warn) {
        if (
          warning.code === 'MODULE_LEVEL_DIRECTIVE' &&
          warning.id?.includes('lucide-react') &&
          warning.message.includes('use client')
        )
          return;
        warn(warning);
      },
    },
  },
});
