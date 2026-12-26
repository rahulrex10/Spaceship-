// Recast-style navigation over a coarse grid: per-cell clearance distance
// to the nearest obstacle (circles/boxes from the world, live references so
// destroyed crates free their cells instantly), A* with corner-cut
// prevention, then line-of-sight path smoothing ("string pulling").
// Ground enemies (walkers, brutes, boss) steer along these paths instead of
// beelining into cover blocks. Pure JS — unit-testable in Node.

const SQRT2 = Math.SQRT2;

export class GridNav {
  constructor({ circles = [], boxes = [], bounds = 64, cell = 2 } = {}) {
    this.circles = Array.isArray(circles) ? circles : []; // live refs: {x,z,r,breakRef?}
    this.boxes = Array.isArray(boxes) ? boxes : [];       // live refs: {minX,maxX,minZ,maxZ}
    this.bounds = Number.isFinite(bounds) && bounds > 4 ? bounds : 64;
    this.cell = Number.isFinite(cell) && cell > 0.25 ? cell : 2;
    this.nx = Math.floor((bounds * 2) / cell) + 1;
    this.nz = this.nx;
    this._clearCache = null; // lazily built per-cell clearance (see walkable)
  }

  // Drop the clearance cache (call when obstacles change, e.g. a crate dies).
  invalidate() { this._clearCache = null; }

  _buildCache() {
    const arr = new Float32Array(this.nx * this.nz);
    for (let j = 0; j < this.nz; j++) for (let i = 0; i < this.nx; i++) {
      const x = -this.bounds + i * this.cell, z = -this.bounds + j * this.cell;
      arr[j * this.nx + i] = this.clearance(x, z);
    }
    this._clearCache = arr;
  }

  // Signed distance (meters) from point to nearest obstacle surface:
  // positive = clear space, negative = inside an obstacle.
  clearance(x, z) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return -Infinity; // poisoned point: treat as blocked
    let m = Infinity;
    for (const c of this.circles) {
      if (!c || !Number.isFinite(c.x) || !Number.isFinite(c.z) || !Number.isFinite(c.r)) continue;
      if (c.breakRef && !c.breakRef.alive) continue; // smashed props free the cell
      const d = Math.hypot(x - c.x, z - c.z) - c.r;
      if (d < m) m = d;
    }
    for (const b of this.boxes) {
      let d;
      if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ) {
        d = -Math.min(x - b.minX, b.maxX - x, z - b.minZ, b.maxZ - z);
      } else {
        const dx = Math.max(b.minX - x, 0, x - b.maxX);
        const dz = Math.max(b.minZ - z, 0, z - b.maxZ);
        d = Math.hypot(dx, dz);
      }
      if (d < m) m = d;
    }
    return m;
  }

  cellCenter(i, j) { return [-this.bounds + i * this.cell, -this.bounds + j * this.cell]; }

  worldToCell(x, z) {
    const i = Math.round((x + this.bounds) / this.cell);
    const j = Math.round((z + this.bounds) / this.cell);
    return [Math.max(0, Math.min(this.nx - 1, i)), Math.max(0, Math.min(this.nz - 1, j))];
  }

  walkable(i, j, agentR) {
    if (i < 0 || j < 0 || i >= this.nx || j >= this.nz) return false;
    if (!this._clearCache) this._buildCache();
    return this._clearCache[j * this.nx + i] >= agentR;
  }

  // Nearest walkable cell to (i,j) within `ring` cells (for spawn/target
  // points that land inside an obstacle's clearance radius).
  nearestWalkable(i, j, agentR, ring = 4) {
    if (this.walkable(i, j, agentR)) return [i, j];
    let best = null, bd = Infinity;
    for (let dj = -ring; dj <= ring; dj++) for (let di = -ring; di <= ring; di++) {
      const d = di * di + dj * dj;
      if (d < bd && this.walkable(i + di, j + dj, agentR)) { bd = d; best = [i + di, j + dj]; }
    }
    return best;
  }

  hasLineOfSight(ax, az, bx, bz, agentR) {
    if (![ax, az, bx, bz].every(Number.isFinite)) return false;
    const dist = Math.hypot(bx - ax, bz - az);
    const steps = Math.max(1, Math.ceil(dist / 0.8));
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      if (this.clearance(ax + (bx - ax) * t, az + (bz - az) * t) < agentR - 0.05) return false;
    }
    return true;
  }

  findPath(sx, sz, tx, tz, agentR = 0.6, maxExpand = 2600) {
    if (![sx, sz, tx, tz].every(Number.isFinite)) return null; // caller falls back to direct steering
    if (!Number.isFinite(agentR) || agentR < 0) agentR = 0.6;
    const { nx, nz } = this;
    let [si, sj] = this.worldToCell(sx, sz);
    let [ti, tj] = this.worldToCell(tx, tz);
    const sCell = this.nearestWalkable(si, sj, agentR);
    const tCell = this.nearestWalkable(ti, tj, agentR);
    if (!sCell || !tCell) return null;
    [si, sj] = sCell; [ti, tj] = tCell;
    const start = sj * nx + si, goal = tj * nx + ti;
    if (start === goal) return [{ x: sx, z: sz }, { x: tx, z: tz }];

    const gScore = new Float32Array(nx * nz).fill(Infinity);
    const came = new Int32Array(nx * nz).fill(-1);
    const closed = new Uint8Array(nx * nz);
    const fScore = new Float32Array(nx * nz).fill(Infinity);
    const heap = [start];
    gScore[start] = 0;
    fScore[start] = this._h(si, sj, ti, tj);
    let expanded = 0;

    const push = (idx) => {
      heap.push(idx);
      let c = heap.length - 1;
      while (c > 0) {
        const p = (c - 1) >> 1;
        if (fScore[heap[p]] <= fScore[heap[c]]) break;
        const t = heap[c]; heap[c] = heap[p]; heap[p] = t; c = p;
      }
    };
    const pop = () => {
      const top = heap[0], last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        let c = 0;
        for (;;) {
          let l = c * 2 + 1, r = l + 1, m = c;
          if (l < heap.length && fScore[heap[l]] < fScore[heap[m]]) m = l;
          if (r < heap.length && fScore[heap[r]] < fScore[heap[m]]) m = r;
          if (m === c) break;
          const t = heap[c]; heap[c] = heap[m]; heap[m] = t; c = m;
        }
      }
      return top;
    };

    const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, SQRT2], [1, -1, SQRT2], [-1, 1, SQRT2], [-1, -1, SQRT2]];
    while (heap.length) {
      const cur = pop();
      if (closed[cur]) continue;
      closed[cur] = 1;
      if (cur === goal) break;
      if (++expanded > maxExpand) return null;
      const ci = cur % nx, cj = (cur / nx) | 0;
      for (const [di, dj, costMul] of DIRS) {
        const ni = ci + di, nj = cj + dj;
        if (ni < 0 || nj < 0 || ni >= nx || nj >= nz) continue;
        const nIdx = nj * nx + ni;
        if (closed[nIdx]) continue;
        if (!this.walkable(ni, nj, agentR)) continue;
        if (di && dj && (!this.walkable(ci + di, cj, agentR) || !this.walkable(ci, cj + dj, agentR))) continue; // no corner cutting
        const ng = gScore[cur] + costMul * this.cell;
        if (ng < gScore[nIdx]) {
          gScore[nIdx] = ng;
          came[nIdx] = cur;
          fScore[nIdx] = ng + this._h(ni, nj, ti, tj);
          push(nIdx);
        }
      }
    }
    if (came[goal] < 0 && goal !== start) return null;

    const cells = [];
    let cur = goal;
    while (cur >= 0) {
      const [x, z] = this.cellCenter(cur % nx, (cur / nx) | 0);
      cells.push({ x, z });
      if (cur === start) break;
      cur = came[cur];
    }
    cells.reverse();
    const pts = [{ x: sx, z: sz }, ...cells, { x: tx, z: tz }];
    // String pulling: keep only waypoints visible from the last kept point.
    const smooth = [pts[0]];
    let i = 0;
    while (i < pts.length - 1) {
      let j = pts.length - 1;
      while (j > i + 1 && !this.hasLineOfSight(pts[i].x, pts[i].z, pts[j].x, pts[j].z, agentR)) j--;
      smooth.push(pts[j]);
      i = j;
    }
    return smooth;
  }

  _h(i, j, ti, tj) {
    const dx = Math.abs(i - ti), dy = Math.abs(j - tj);
    return (Math.max(dx, dy) + (SQRT2 - 1) * Math.min(dx, dy)) * this.cell;
  }
}
