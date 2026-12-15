import { LANE, TRAM_RADIUS, reach, sample } from './streets.js';

// Both the walker and approaching traffic use the same oriented footprints.
// The first pose is on screen, the next is already scheduled for the next tick.
export function createWalkTraffic({ vehicles, tram, tramLine, tramState, section, turn }) {
  const overlap = (dx, dz, hx, hz, half, width) =>
    Math.abs(dx * hz - dz * hx) < width + 0.1 && Math.abs(dx * hx + dz * hz) < half + 0.1;
  const roadOverlap = (car, dx, dz, hx, hz) =>
    overlap(dx, dz, hx, hz, car.len / 2 + 0.03, car.kind === 'car' ? 0.48 : 0.64);
  const cabHalf = section / 2 + 0.6;

  function blocksAt(car, s, x, z) {
    if (!car.tram) {
      const p = sample(car.r.path, s, LANE, turn);
      return roadOverlap(car, x - p.x, z - p.z, Math.sin(p.ry), Math.cos(p.ry));
    }
    // Both cabs turn independently around the gangway. Use the same chords
    // as the meshes, including the overhang beyond the bogies.
    const path = tramLine.path, { x: jx, z: jz } = sample(path, s, 0, TRAM_RADIUS);
    for (const dir of [1, -1]) {
      const p = sample(path, reach(path, s, jx, jz, section, dir, TRAM_RADIUS), 0, TRAM_RADIUS);
      if (overlap(x - (jx + p.x) / 2, z - (jz + p.z) / 2, (p.x - jx) / section, (p.z - jz) / section, cabHalf, 0.64)) return true;
    }
    return false;
  }

  function clear(x, z) {
    for (const c of vehicles) {
      const dx = x - c.x, dz = z - c.z;
      if (c.off || c.e < 0.3 || Math.abs(dx) > 5 || Math.abs(dz) > 5) continue;
      if (roadOverlap(c, dx, dz, c.hx, c.hz) || blocksAt(c, c.s, x, z)) return false;
    }
    if (tram[0].e < 0.3 || Math.abs(x - tramState.x) > 5 || Math.abs(z - tramState.z) > 5) return true;
    for (const c of tram) if (overlap(x - c.x, z - c.z, c.hx, c.hz, cabHalf, 0.64)) return false;
    return !blocksAt(tramState, tramState.s, x, z);
  }

  function limit(car, { x, z }) {
    if (Math.abs(x - car.x) > 9 || Math.abs(z - car.z) > 9) return Infinity;
    // At most 3.2 * 0.05 per tick. Resolve even a bus tail sweeping across
    // the visitor within that tick, then sample more coarsely for braking.
    const horizon = 0.8 + car.v * car.v / 3.2;
    for (let d = 0.04; d <= horizon; d += d < 0.2 ? 0.04 : 0.2) {
      if (blocksAt(car, car.s + d, x, z)) return d <= 0.35 ? 0 : Math.sqrt(3.2 * (d - 0.35));
    }
    return Infinity;
  }

  return { clear, blocksAt, limit };
}
