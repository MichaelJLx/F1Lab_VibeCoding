import { readFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { packModel } from './vehicles/pack-model.mjs';

// The page, simulation worker and nested planner are separate Rollup graphs.
// Vite hashes ?url by file content so all three fetch the identical asset URL.
export function circuitAssets(){
  return {
    name:'circuit-assets', enforce:'pre', apply:'build',
    async load(id) {
      if(!id.endsWith('/src/tracks/CircuitLoader.ts')) return;
      const catalog=JSON.parse(await readFile('circuits/catalog.json','utf8'));
      const imports=catalog.map(({directory},i)=>{
        if(!/^[-a-z0-9]+$/.test(directory)) throw Error('Invalid circuit name');
        return `import href${i} from '../../circuits/${directory}/circuit.json?url';`;
      });
      return imports.join('\n')+`
        const urls=new Map([${catalog.map(({id},i)=>`[${JSON.stringify(id)},href${i}]`).join(',')}]);
        export async function loadCircuit(id){
          const url=urls.get(id);
          if(!url)throw Error('Unknown circuit: '+id);
          const res=await fetch(url);
          if(!res.ok)throw Error('Circuit request failed: '+res.status);
          const data=await res.json();
          if(data.id!==id)throw Error('Circuit ID mismatch');
          return data;
        }`;
    }
  };
}

export function productionAssets(){
  return {
    name:'production-assets', apply:'build',
    async buildStart(){
      const model='vehicles/rb22/model.glb',manifest='vehicles/rb22/manifest.json';
      const packed=await packModel(await readFile('public/'+model));
      const info=JSON.parse(await readFile('public/'+manifest));
      info.outputSHA256=createHash('sha256').update(packed).digest('hex');
      for(const entry of await readdir('public',{recursive:true,withFileTypes:true})){
        if(!entry.isFile()||entry.name.startsWith('.'))continue;
        const file=path.join(entry.parentPath,entry.name);
        const fileName=path.relative('public',file).split(path.sep).join('/');
        const source=fileName===model?packed:fileName===manifest?JSON.stringify(info,null,2):await readFile(file);
        this.emitFile({type:'asset',fileName,source});
      }
    }
  };
}

// The compat package bundles the exact same .wasm twice, including a base64
// copy in its JS loader. Feed the original binary URL to wasm-bindgen so it
// can use instantiateStreaming and cache the binary separately from JS.
export function rapierAsset() {
  return {
    name:'rapier-wasm', enforce:'pre', apply:'build',
    async transform(code,id) {
      if(!id.endsWith('/@dimforge/rapier3d-compat/rapier.es.js'))return;
      const binary=await readFile(path.join(path.dirname(id),'rapier_wasm3d_bg.wasm'));
      const embedded=/[\w$]+\.toByteArray\("([A-Za-z0-9+/=]{100000,})"\)\.buffer/.exec(code);
      if(!embedded || !binary.equals(Buffer.from(embedded[1],'base64')))
        this.error('Rapier loader changed. Check its bundled wasm before publishing.');
      return {
        code:"import wasmUrl from './rapier_wasm3d_bg.wasm?url';\n"+code.replace(embedded[0],'wasmUrl'),
        map:null
      };
    }
  };
}
