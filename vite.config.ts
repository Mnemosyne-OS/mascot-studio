import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin, type UserConfig } from 'vite';
import react from '@vitejs/plugin-react';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MASCOT_LIB_ENTRY = path.resolve(HERE, './mascot-lib/src/index.mjs');
const MASCOT_LIB_ASSETS = path.resolve(HERE, './mascot-lib/assets');
const FUR_DIR = path.resolve(HERE, 'fur');

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mp4': 'video/mp4',
};

/**
 * The fur stage is a static page with its own vendored three.js (no npm dependency).
 * `publicDir` already belongs to mascot-lib's assets, so this plugin serves `fur/` in dev
 * and copies it next to the build, in `<outDir>/fur/`. The out dir is read from the resolved
 * config: the host builds `apps/*` cartridges into its own folder (doc 290), not `dist/`.
 */
function furStage(): Plugin {
  let outDir = path.resolve(HERE, 'dist');
  let building = false;
  return {
    name: 'mascot-fur-stage',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
      // Vitest resolves this config too, with outDir 'dummy-non-existing-folder', and fires
      // closeBundle when it closes: copy only for a real build
      building = config.command === 'build' && !process.env.VITEST;
    },
    // fur/ is copied, never imported: name its files as build inputs, so the host's build
    // stamp (getWatchFiles, doc 290) rebuilds the cartridge when the stage page changes
    buildStart() {
      for (const rel of fs.readdirSync(FUR_DIR, { recursive: true }) as string[]) {
        const abs = path.join(FUR_DIR, rel);
        if (fs.statSync(abs).isFile()) this.addWatchFile(abs);
      }
    },
    configureServer(server) {
      server.middlewares.use('/fur', (req, res, next) => {
        const rel = decodeURIComponent((req.url ?? '/').split('?')[0]);
        const abs = path.resolve(FUR_DIR, '.' + rel);
        if (!abs.startsWith(FUR_DIR) || !fs.existsSync(abs) || fs.statSync(abs).isDirectory()) return next();
        res.setHeader('Content-Type', MIME[path.extname(abs)] ?? 'application/octet-stream');
        fs.createReadStream(abs).pipe(res);
      });
    },
    closeBundle() {
      if (!building) return;
      fs.cpSync(FUR_DIR, path.join(outDir, 'fur'), { recursive: true });
    },
  };
}

// Standard configuration for Mnemosyne OS Cartridges
export default defineConfig({
  plugins: [react(), furStage()],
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
