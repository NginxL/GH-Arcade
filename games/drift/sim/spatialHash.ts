/**
 * Uniform grid broadphase. Rebuilt every simulation step, which is cheaper than
 * maintaining incremental buckets at these entity counts and has no stale-state
 * failure mode.
 */
export class SpatialHash {
  private readonly cell: number;
  private readonly buckets = new Map<number, number[]>();

  constructor(cellSize: number) {
    this.cell = cellSize;
  }

  clear(): void {
    this.buckets.clear();
  }

  private key(cx: number, cz: number): number {
    return ((cx + 4096) << 13) | (cz + 4096);
  }

  insert(eid: number, x: number, z: number): void {
    const k = this.key(Math.floor(x / this.cell), Math.floor(z / this.cell));
    const bucket = this.buckets.get(k);
    if (bucket) bucket.push(eid);
    else this.buckets.set(k, [eid]);
  }

  /** Calls `fn` for every candidate within the 3x3 cell neighbourhood. */
  query(x: number, z: number, fn: (eid: number) => void): void {
    const cx = Math.floor(x / this.cell);
    const cz = Math.floor(z / this.cell);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const bucket = this.buckets.get(this.key(cx + dx, cz + dz));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) fn(bucket[i]);
      }
    }
  }
}
