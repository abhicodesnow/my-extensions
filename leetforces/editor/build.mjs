// Packs the editor into ../extension/editor. Only needed after changing editor.js: npm i && npm run build
import { build } from 'esbuild';
import { copyFileSync } from 'node:fs';
const out = `${import.meta.dirname}/../extension/editor`, all = { bundle: true, minify: true, legalComments: 'none', loader: { '.ttf': 'file' }, assetNames: '[name]' };
await build({ ...all, entryPoints: [`${import.meta.dirname}/editor.js`], outfile: `${out}/editor.js`, format: 'iife', globalName: 'monaco' });
await build({ ...all, entryPoints: { worker: 'monaco-editor/editor/editor.worker' }, outdir: out, format: 'iife' });
copyFileSync(`${import.meta.dirname}/node_modules/monaco-editor/LICENSE`, `${out}/LICENSE`);
