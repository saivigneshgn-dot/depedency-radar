import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const dist = resolve('dist');
await mkdir(resolve(dist, 'assets'), { recursive: true });
await build({
  entryPoints: [resolve('src/main.jsx')],
  bundle: true,
  format: 'esm',
  jsx: 'automatic',
  minify: true,
  outfile: resolve(dist, 'assets/main.js'),
});
const html = (await readFile('index.html', 'utf8')).replace(
  '<script type="module" src="/src/main.jsx"></script>',
  '<link rel="stylesheet" href="/assets/main.css" /><script type="module" src="/assets/main.js"></script>',
);
await writeFile(resolve(dist, 'index.html'), html);
console.log('Built DependencyRadar in dist/');
