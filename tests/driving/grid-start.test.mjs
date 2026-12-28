import {build} from 'esbuild';
const result=await build({entryPoints:['tests/driving/grid-start.ts'],bundle:true,platform:'node',format:'esm',write:false});
await import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].text+'\n//# sourceURL=grid-start-tests.mjs').toString('base64'));
