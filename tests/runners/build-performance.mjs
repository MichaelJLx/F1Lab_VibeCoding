// Separate HTML entry for profiling. Never ship diagnostic hooks on the public page.
import { build } from 'vite';
const outDir = process.argv[2];
if (!outDir) throw Error('Specify an empty output directory for the benchmark');
await build({
  build: {
    target: 'esnext',
    outDir,
    emptyOutDir: false,
    rollupOptions: { input: 'tests/manual/performance.html' },
  },
});
