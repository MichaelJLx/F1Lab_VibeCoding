// The same map-space cells address road faces, shoulders and wall panels.
// Numeric keys keep axle and plank queries free of per-query allocations.
export const cellSize = 8;
export const cellKey = (x: number, z: number) => x * 65536 + z;
export const pointKey = (p: { x: number; z: number }) =>
  cellKey(Math.floor(p.x / cellSize), Math.floor(p.z / cellSize));
export function indexBounds<T>(bins: Map<number, T[]>, value: T, x0: number, x1: number, z0: number, z1: number) {
  for (let x = Math.floor(x0 / cellSize); x <= Math.floor(x1 / cellSize); x++) {
    for (let z = Math.floor(z0 / cellSize); z <= Math.floor(z1 / cellSize); z++) {
      const key = cellKey(x, z),
        list = bins.get(key);
      if (list) list.push(value);
      else bins.set(key, [value]);
    }
  }
}
