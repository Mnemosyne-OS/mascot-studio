import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type UserConfig } from 'vite';
import react from '@vitejs/plugin-react';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MASCOT_LIB_ENTRY = path.resolve(HERE, './mascot-lib/src/index.mjs');
const MASCOT_LIB_ASSETS = path.resolve(HERE, './mascot-lib/assets');

// Standard configuration for Mnemosyne OS Cartridges
export default defineConfig({
  plugins: [react()],
  base: './',
  publicDir: MASCOT_LIB_ASSETS,
  resolve: {
    alias: {
      '@mascot-engine': MASCOT_LIB_ENTRY,
    },
  },
  server: {
    host: '127.0.0.1',
    port: 5260,
    strictPort: true,
    cors: true,
  },
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    emptyOutDir: true,
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test-setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
  },
} as UserConfig & { test: Record<string, unknown> });
