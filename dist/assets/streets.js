// Distances on the street plan. Rails, traffic, walkers and the illuminated line all use the same bends.
export const mkPath = (pts, closed) => {
  const segs = []; let L = 0;
  for (let i = 0; i < pts.length - (closed ? 0 : 1); i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    segs.push({ a, b, len, s: L, dx: (b[0] - a[0]) / len, dz: (b[1] - a[1]) / len }); L += len;
  }
  return { segs, L, closed };
};
// a point on a path; with `round` the corners are driven as curves. P.ahead is the distance to the next corner.
// Shared scratch result for the simulation. Copy any values needed across calls.
const P = { x: 0, z: 0, ry: 0, ahead: 99, turn: false };
export const sample = (path, s, lane = 0, round = 0) => {
  s = path.closed ? ((s % path.L) + path.L) % path.L : Math.max(0, Math.min(s, path.L));
  const segs = path.segs, n = segs.length; let i = segs.findIndex(q => s <= q.s + q.len); if (i < 0) i = n - 1;
  const g = segs[i], f = s - g.s, nx = path.closed || i < n - 1 ? segs[(i + 1) % n] : null, pv = path.closed || i > 0 ? segs[(i + n - 1) % n] : null;
  let x = g.a[0] + g.dx * f, z = g.a[1] + g.dz * f, dx = g.dx, dz = g.dz; P.turn = false; P.ahead = nx ? g.len - f : 99;
  const bend = (a, b, u, r) => {
    const w = 1 - u; x = a.b[0] - a.dx * r * w * w + b.dx * r * u * u; z = a.b[1] - a.dz * r * w * w + b.dz * r * u * u;
    dx = a.dx * w + b.dx * u; dz = a.dz * w + b.dz * u; const m = Math.hypot(dx, dz) || 1; dx /= m; dz /= m; P.turn = true;
  };
  if (round) {
    const r1 = nx ? Math.min(round, g.len / 2, nx.len / 2) : 0, r0 = pv ? Math.min(round, g.len / 2, pv.len / 2) : 0;
    if (nx && g.len - f < r1) bend(g, nx, 0.5 - (g.len - f) / (2 * r1), r1); else if (pv && f < r0) bend(pv, g, 0.5 + f / (2 * r0), r0);
  }
  P.x = x - dz * lane; P.z = z + dx * lane; P.ry = Math.atan2(dx, dz);
  return P;
};
// the point on a path that lies a straight-line distance d from (x, z), searching from s in direction dir
export const reach = (path, s, x, z, d, dir, round) => {
  // On a right-angle bend the distance parameter can be sqrt(2) times the chord.
  let lo = s + dir * d, hi = s + dir * d * Math.SQRT2;
  for (let i = 0; i < 10; i++) { const m = (lo + hi) / 2, p = sample(path, m, 0, round); if (Math.hypot(p.x - x, p.z - z) < d) lo = m; else hi = m; }
  return (lo + hi) / 2;
};
// a polyline moved sideways by `lane` (the same side `sample` uses), keeping right-angle corners mitred
const shift = (pts, lane, closed) => pts.map((p, i) => {
  const n = pts.length, a = closed || i > 0 ? pts[(i + n - 1) % n] : null, b = closed || i < n - 1 ? pts[(i + 1) % n] : null;
  const nrm = (u, v) => { const dx = v[0] - u[0], dz = v[1] - u[1], l = Math.hypot(dx, dz); return [-dz / l, dx / l]; };
  const n0 = a && nrm(a, p), n1 = b && nrm(p, b), m = !n0 ? n1 : !n1 || n0[0] * n1[0] + n0[1] * n1[1] > 0.99 ? n0 : [n0[0] + n1[0], n0[1] + n1[1]];
  return [p[0] + m[0] * lane, p[1] + m[1] * lane];
});
// the distance along a path of its point nearest to (x, z)
const along = (path, x, z) => {
  let best = 1e9, at = 0;
  for (const g of path.segs) {
    const f = Math.max(0, Math.min(g.len, (x - g.a[0]) * g.dx + (z - g.a[1]) * g.dz)), d = Math.hypot(g.a[0] + g.dx * f - x, g.a[1] + g.dz * f - z);
    if (d < best) { best = d; at = g.s + f; }
  }
  return at;
};
// the stretch of a path between two distances, as corner points
export const stretch = (path, s0, s1) => {
  const at = s => { const g = path.segs.find(q => s <= q.s + q.len) || path.segs.at(-1), f = s - g.s; return [g.a[0] + g.dx * f, g.a[1] + g.dz * f]; };
  return [at(s0), ...path.segs.filter(g => g.s > s0 && g.s < s1).map(g => g.a), at(s1)];
};

export const TRAM_RADIUS = 3.6;
export const GAUGE = 0.72;
export const LANE = 0.85;

// For each tight right turn, mark the corner one unit inside the junction. The
// two articulated bodies cut further inside the bend than the wheels do.
function kerbs(points) {
  const { segs } = mkPath(points, true);
  const inside = new Set();
  for (const [i, a] of segs.entries()) {
    const b = segs[(i + 1) % segs.length];
    if (a.dx * b.dz - a.dz * b.dx > 0) inside.add(`${a.b[0] + b.dx - a.dx},${a.b[1] + b.dz - a.dz}`);
  }
  const tightTurn = (x, z, dx, dz) => inside.has(`${x + dx},${z + dz}`);
  const bendsAt = (x, z, sx, sz) => tightTurn(x + 9 * sx, z + 9 * sz, -sx, -sz);
  // Follow the same rounded edge for the paving and the walkers just inside it.
  function outline(x, z, inset = 0, extra = 0) {
    const pts = [], radius = 3.2;
    for (const [i, [sx, sz]] of [[1,1], [-1,1], [-1,-1], [1,-1]].entries()) {
      const row = sz > 0 ? z + extra : z;
      if (!bendsAt(x, row, sx, sz)) {
        pts.push([x + sx * (7.3 - inset), row + sz * (7.3 - inset)]);
        continue;
      }
      const cx = x + sx * (7.3 - radius), cz = row + sz * (7.3 - radius);
      for (let k = 0; k <= 8; k++) {
        const a = (i + k / 8) * Math.PI / 2;
        pts.push([cx + Math.cos(a) * (radius - inset), cz + Math.sin(a) * (radius - inset)]);
      }
    }
    return pts;
  }
  return { tightTurn, bendsAt, outline };
}

// The first three stops and the career trace are common to both circuits. A pair of
// points takes the tram through the signal box, rejoining the top street eastbound.
export function createTramLine(site) {
  const stops = [
    { at: [-36, 18], id: 'content', label: '2015' },
    { at: [-24.4, 27], id: 'logistics', label: '2020' },
    { at: [6, 9], id: 'tidk', label: '2022' },
    { at: [9, 45], id: 'contact', label: 'Central' },
    { at: [-9, 45], id: 'contact', label: 'Next' }
  ];
  const south = site.z + 9, north = site.z - 9;
  const sharedX = site.x - 3.15 + TRAM_RADIUS;
  const points = x => [
    [-36, 9], [-36, 27], [-18, 27], [-18, 9], [18, 9], [18, south],
    [x - LANE, south], [x - LANE, north], [54, north], [54, 45], [-54, 45], [-54, 9]
  ];
  const tracks = [site.x - 3.15, site.x - 5.25].map(x => {
    const streets = points(x);
    const path = mkPath(shift(streets, LANE, true), true);
    const start = along(path, sharedX, south - LANE), end = along(path, sharedX, north + LANE);
    // Test the axis-aligned street centre lines, before the lane offset and
    // corner rounding. The points turn off short of the next junction west.
    const crosses = (cx, cz) => streets.some(([ax, az], i) => {
      const [bx, bz] = streets[(i + 1) % streets.length];
      return (cx - ax) * (cx - bx) <= 0 && (cz - az) * (cz - bz) <= 0;
    });
    return { path, x, start, end, crosses, stopDistances: stops.map(s => Math.round(along(path, ...s.at) * 100) / 100) };
  });
  let current = 0, requested = 0;
  const setTrack = i => {
    current = i;
    stops.forEach((s, j) => { s.s = tracks[i].stopDistances[j]; });
  };
  setTrack(0);

  // The change of route stays queued until the *last* bogie is clear. The passing
  // track is longer, so past the exit count back from the end of the circuit.
  const occupied = car => car.s >= tracks[current].start - car.len / 2 && car.s <= tracks[current].end + car.len / 2;
  return {
    tracks, stops, occupied, ...kerbs(points(tracks[0].x)),
    get current() { return current; },
    get requested() { return requested; },
    get path() { return tracks[current].path; },
    request(index) { requested = index; },
    update(car) {
      if (current === requested || occupied(car)) return;
      if (car.s > tracks[current].end) car.s += tracks[requested].path.L - tracks[current].path.L;
      setTrack(requested);
    }
  };
}
