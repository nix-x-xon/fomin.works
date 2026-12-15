// World XZ, in city.js units. The grid pitch is 18 and each paved plot is 14.6 wide.
// Highlights follow street centres. Only the landing guides constrain direction.
export function createWalkMap({ plots, trees = [], lampList = [], benches = [], parked = [], stops = [], signalHeads = [] }) {
  const lines = [];
  for (const x of [-54, -36, -18, 0, 18, 36, 54]) lines.push([[x, x === -54 ? 9 : -45], [x, 45]]);
  for (const z of [-45, -27, -9, 9, 27, 45]) lines.push([[z < 9 ? -36 : -54, z], [54, z]]);

  // Open rectangles expanded for camera clearance. Leave the low platform lip
  // walkable, but keep the shelter roof, bench and name pole out of reach.
  const boxes = [];
  function block(x, z, w, d = w, angle = 0) {
    const c = Math.abs(Math.cos(angle)), s = Math.abs(Math.sin(angle));
    const a = w * c + d * s, b = w * s + d * c;
    boxes.push({ left: x - a, right: x + a, top: z - b, bottom: z + b });
  }
  const quay = -36.2, shore = 8.98;
  block(-46.2, -20, 10, 28.98); // quay wall ends just short of the z=9 return
  for (const [x, z] of plots) block(x, z, 7.32);
  for (const [x, z, scale = 1] of trees) block(x, z, 0.26 + 0.22 * scale);
  for (const [x, z] of lampList) block(x, z, 0.33);
  for (const { px, pz } of signalHeads) block(px, pz, 0.33);
  for (const [x, z, angle] of benches) block(x, z, 0.8, 0.42, angle);
  for (const [x, z, angle] of parked) block(x, z, 0.74, 1.4, angle);
  for (const { x, z, hx, hz, nx = -hz, nz = hx } of stops) {
    block(x - 0.4 * hx + 1.17 * nx, z - 0.4 * hz + 1.17 * nz, 0.59, 1.73, Math.atan2(hx, hz));
    block(x + 2.6 * hx + 1.17 * nx, z + 2.6 * hz + 1.17 * nz, 0.33);
  }

  const X = 55.68, Z = 46.68;
  // A pointer aimed at the lake or outside the board must not snap across
  // the shoreline. The keyboard's search from the centre is independent.
  const onLand = (x, z) => Math.abs(x) <= X && Math.abs(z) <= Z && (x >= quay || z >= shore);
  function contains(x, z) {
    return Math.abs(x) <= X && Math.abs(z) <= Z &&
      !boxes.some(b => x > b.left && x < b.right && z > b.top && z < b.bottom);
  }

  // Sweep one axis at a time for sliding. Short diagonal steps keep corner
  // handling consistent across frame rates. A straight sweep needs only one pass.
  function move(x, z, dx, dz) {
    if (!contains(x, z) || !Number.isFinite(dx + dz)) return { x, z };
    const steps = dx && dz ? Math.ceil(Math.min(160, Math.max(Math.abs(dx), Math.abs(dz))) / 0.1) : 1;
    for (let i = 0; i < steps; i++) {
      let u = Math.max(-X, Math.min(X, x + dx / steps));
      let v = Math.max(-Z, Math.min(Z, z + dz / steps));
      for (const b of boxes) {
        if (z <= b.top || z >= b.bottom) continue;
        if (x <= b.left && u > b.left) u = b.left;
        if (x >= b.right && u < b.right) u = b.right;
      }
      for (const b of boxes) {
        if (u <= b.left || u >= b.right) continue;
        if (z <= b.top && v > b.top) v = b.top;
        if (z >= b.bottom && v < b.bottom) v = b.bottom;
      }
      if (x === u && z === v) break;
      x = u; z = v;
    }
    return { x, z };
  }

  // Cut each margin into unobstructed runs once, so dragging only projects
  // onto segments. The centre is a fallback for narrow gaps and small radii.
  const runs = [];
  for (const [[x, z], [endX, endZ]] of lines) {
    const horizontal = z === endZ;
    // Continue slightly past the highlighted endpoints onto the outer roads.
    const end = (horizontal ? endX : endZ) + 0.2;
    // At 1.6 the camera is clear of the largest vehicles in the 0.85 lane.
    for (const offset of [-1.6, 1.6, 0]) {
      const fixed = (horizontal ? z : x) + offset;
      const cuts = [];
      for (const b of boxes) {
        if (horizontal && fixed > b.top && fixed < b.bottom) cuts.push([b.left, b.right]);
        if (!horizontal && fixed > b.left && fixed < b.right) cuts.push([b.top, b.bottom]);
      }
      let start = (horizontal ? x : z) - 0.2;
      const add = to => {
        if (to - start >= 2.4) runs.push({ horizontal, fixed, start, end: to, margin: offset !== 0 });
      };
      for (const [a, b] of cuts.sort((p, q) => p[0] - q[0])) {
        if (a >= end) break;
        add(a);
        start = Math.max(start, b);
      }
      add(end);
    }
  }

  function snap(x, z, maxDistance = 3, yawHint = 0, available = null) {
    let best = null, score = Infinity;
    for (const { horizontal, fixed, start, end, margin } of runs) {
      const along = horizontal ? x : z;
      const hint = horizontal ? Math.sin(yawHint) : Math.cos(yawHint);
      for (const sign of [-1, 1]) {
        // Reserve two units ahead and a little space behind the camera.
        const t = Math.max(start + (sign < 0 ? 2 : 0.15), Math.min(end - (sign > 0 ? 2 : 0.15), along));
        const u = horizontal ? t : fixed, v = horizontal ? fixed : t;
        const distance = Math.hypot(u - x, v - z);
        let cost = distance + (margin ? 0 : 1.8) + sign * hint * 0.1;
        if (distance > maxDistance || cost >= score) continue;
        if (available) {
          if (!available(u, v)) continue;
          // Prefer to look along the street, not into a bus or tram door.
          if (!available(u + (horizontal ? sign : 0), v + (horizontal ? 0 : sign))) cost += 3;
        }
        if (cost < score) {
          score = cost;
          best = { x: u, z: v, yaw: horizontal ? -sign * Math.PI / 2 : sign < 0 ? 0 : Math.PI };
        }
      }
    }
    return best;
  }
  return { lines, snap, move, contains, onLand };
}
