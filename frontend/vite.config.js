import { defineConfig } from 'vite';

// This app only bundles a browser client. Lucide's React Server Component
// directive isn't needed here. Leave all other build warnings visible.
export default defineConfig({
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
