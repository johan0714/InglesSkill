import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

function collectFilesRecursive(dir: string, baseDir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFilesRecursive(fullPath, baseDir));
    } else {
      const rel = '/' + path.relative(baseDir, fullPath).split(path.sep).join('/');
      if (rel !== '/sw.js') {
        results.push(rel);
      }
    }
  }
  return results;
}

function pwaPrecacheManifestPlugin(): Plugin {
  let outDir = 'dist';
  return {
    name: 'pwa-precache-manifest',
    apply: 'build',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const swPath = path.join(outDir, 'sw.js');
      if (!fs.existsSync(swPath)) return;

      const files = collectFilesRecursive(outDir, outDir)
        .filter((rel) => {
          // Precache modern latin/latin-ext woff2 fonts + all app bundles, CSS, HTML and PWA icons;
          // skip legacy .woff and non-Latin font subsets to keep first-load SW precache fast.
          if (rel.endsWith('.woff')) return false;
          if (rel.endsWith('.woff2') && /(cyrillic|greek|vietnamese)/i.test(rel)) return false;
          return true;
        })
        .sort();
      const precacheAssets = Array.from(new Set(['/', '/index.html', ...files]));

      const hash = crypto
        .createHash('sha256')
        .update(precacheAssets.join('|'))
        .digest('hex')
        .slice(0, 10);

      const cacheName = `ingles-estudio-v-${hash}`;
      const rawSw = fs.readFileSync(swPath, 'utf8');
      const finalSw = rawSw
        .replace('__CACHE_NAME__', cacheName)
        .replace('__PRECACHE_ASSETS__', JSON.stringify(precacheAssets));

      fs.writeFileSync(swPath, finalSw, 'utf8');
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), pwaPrecacheManifestPlugin()],
});
