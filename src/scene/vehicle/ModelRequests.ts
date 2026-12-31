// Start the two self-contained GLBs alongside the selected circuit. Hand off
// the bytes once, without pulling Three.js into the track picker bundle.
const models = { car: '/vehicles/rb22/model.glb', driver: '/drivers/white-suit.glb' };
type Model = keyof typeof models;
const pending = new Map<Model, Promise<ArrayBuffer>>();

export function startModelRequests() {
  for (const id of ['car', 'driver'] as const) {
    if (pending.has(id)) continue;
    const request = fetch(models[id]).then(response => {
      if (!response.ok) throw Error('Model request failed ' + response.status);
      return response.arrayBuffer();
    });
    pending.set(id, request);
    // A failed speculative fetch can be retried by the actual loader.
    request.catch(() => { if (pending.get(id) === request) pending.delete(id); });
  }
}

export function takeModel(loader: import('three/addons/loaders/GLTFLoader.js').GLTFLoader, id: Model) {
  const bytes = pending.get(id);
  const url = models[id];
  if (!bytes) return loader.loadAsync(url);
  pending.delete(id);
  return bytes.then(data => loader.parseAsync(data, url.slice(0, url.lastIndexOf('/') + 1)),
    () => loader.loadAsync(url));
}
