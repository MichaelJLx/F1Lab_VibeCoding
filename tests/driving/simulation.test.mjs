import { build } from 'esbuild';
const result = await build({
  entryPoints: ['tests/driving/simulation.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  define: { 'import.meta.url': JSON.stringify(import.meta.url) },
  write: false,
});
await import(
  'data:text/javascript;base64,' +
    Buffer.from(result.outputFiles[0].text + '\n//# sourceURL=simulation-tests.mjs').toString('base64')
);
