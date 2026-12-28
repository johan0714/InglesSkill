import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(__dirname, 'dist');
const outFile = path.join(outDir, 'index.mjs');

fs.mkdirSync(outDir, { recursive: true });

await esbuild.build({
  entryPoints: [path.join(__dirname, 'src', 'index.ts')],
  outfile: outFile,
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'esm',
  packages: 'external',
  banner: {
    js: '#!/usr/bin/env node',
  },
  sourcemap: false,
});

console.log(`Built MCP server -> ${path.relative(process.cwd(), outFile)}`);
