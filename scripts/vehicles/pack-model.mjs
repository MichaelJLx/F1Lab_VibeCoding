import {MeshoptEncoder, MeshoptDecoder} from 'meshoptimizer';

// Keep all indices (including their order), interleaved floats and all image bytes.
// Only the production payload changes. Tooling continues to use the source GLB.
export async function packModel(input) {
  await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
  const end = 20 + input.readUInt32LE(12);
  const json = JSON.parse(input.subarray(20,end));
  const binary = input.subarray(end + 8);
  const ext = 'EXT_meshopt_compression';
  if (json.buffers.length !== 1 || json.extensionsUsed.includes(ext)) throw Error('Expected uncompressed single-buffer RB22');
  const blocks = [];
  let size = 0;
  const append = bytes => {
    const offset = size, pad = (4 - bytes.length % 4) % 4;
    blocks.push(bytes, Buffer.alloc(pad));
    size += bytes.length + pad;
    return offset;
  };
  for (const [index,v] of json.bufferViews.entries()) {
    const offset = v.byteOffset ?? 0;
    const raw = binary.subarray(offset,offset+v.byteLength);
    const attr = json.accessors.find(a=>a.bufferView===index);
    if (!attr) {
      v.byteOffset=append(raw);
      continue;
    }
    const mode = attr.type==='SCALAR' ? 'INDICES' : 'ATTRIBUTES';
    const byteStride = v.byteStride ?? (mode==='INDICES' ? 4 : 4*Number(attr.type.at(-1)));
    const count=raw.length/byteStride;
    if(!Number.isInteger(count)) throw Error('Invalid vertex stride');
    const packed=MeshoptEncoder.encodeGltfBuffer(raw,count,byteStride,mode);
    const decoded=Buffer.alloc(raw.length);
    MeshoptDecoder.decodeGltfBuffer(decoded,count,byteStride,packed,mode);
    if(!decoded.equals(raw)) throw Error('Geometry mismatch in buffer view '+index);
    v.buffer=1;
    v.extensions={...v.extensions,[ext]:{buffer:0,byteOffset:append(packed),byteLength:packed.length,byteStride,count,mode}};
  }
  json.buffers=[{byteLength:size},{...json.buffers[0],extensions:{[ext]:{fallback:true}}}];
  json.extensionsUsed.push(ext);
  json.extensionsRequired=[...(json.extensionsRequired??[]),ext];
  const data=Buffer.from(JSON.stringify(json));
  const meta=Buffer.alloc(Math.ceil(data.length/4)*4,32);
  data.copy(meta);
  const header=Buffer.from(input.subarray(0,20));
  header.writeUInt32LE(28+meta.length+size,8);
  header.writeUInt32LE(meta.length,12);
  const chunk=Buffer.from(input.subarray(end,end+8));
  chunk.writeUInt32LE(size);
  return Buffer.concat([header,meta,chunk,...blocks]);
}
