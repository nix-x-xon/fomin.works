// The close view of a landmark: its authored framing, the orbit the visitor may make around it, and how the camera
// settles there. Plain numbers in and out (no three.js), so a pose and its limits are pure functions of the authored
// view, the viewport and the orbit, never of a previous draw.

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const mix = (start, end, amount) => start + (end - start) * amount;
const TAN25 = Math.tan(25 * Math.PI / 180), TAN20 = Math.tan(20 * Math.PI / 180);

const PHONE_WIDTH = 640;
const ZOOM = { min: 0.45, max: 2.2 }; // the orbit's distance, as a multiple of the authored distance
const ELEVATION_MAX = 1.4; // radians above the horizon: never straight down
const FLOOR_Y = 0.8; // the eye stays above the printed ground
const SETTLED = 0.00001;

// Each focus is [x, height, z] relative to the centre of its lot. Keep the shot, lens and focus together.
export const CLOSE_VIEWS = {
  about: { focus: [0, 4.82, -0.4], az: -0.23, height: 15.6, rise: 0.55, sheetRise: 1.18, sheetAz: -0.46, min: 19.1, minEl: 0.62, dof: 0.88 },
  ai: { focus: [0, 27.55, 0], eye: [24.5, 58.5, 32] },
  prediction: { focus: [-1.4, 4.1, 0], az: -2.1, height: 13, rise: 0.79, min: 18.5, dof: 1.25 },
  images: { focus: [-0.15, 4.9, 0.65], vignette: 0.08, minEl: 0.57 },
  data: { focus: [-1.6, 5.85, 0.3], az: 0.63, rise: 0.97, min: 19.25, width: 20.25, sheetHeight: 18.5 },
  tidk: { focus: [0, 12.35, 0.25], height: 26.3, az: 0.27, dof: 2, minEl: 0.61, nightVignette: 0.08, approach: [0.55, 1.6] },
  logistics: { focus: [-0.8, 2.05, 1.4], rise: 0.59, az: 0.26, min: 15.7, minEl: 0.52, nightDof: 0.8 },
  content: { focus: [-0.5, 3.8, 0.5], rise: 0.63, minEl: 0.56, az: -0.29, width: 14, min: 15.5, dof: 0.6, nightDof: 2.3, nightExposure: 1.25 },
  approach: { focus: [0, 5, 0], height: 16, sheetHeight: 17.5, rise: 0.79, minEl: 0.64, dof: 1.05, nightDof: 1.4 },
  tooling: { focus: [0, 2.9, 0.6], az: 0.76, width: 15, sheetHeight: 14.5, rise: 0.79, min: 15.5, nightDof: 2.5 },
  tools: { focus: [0, 3.1, 0.55], az: 0.35, sheetHeight: 16.5, rise: 0.76, min: 16.8 },
  contact: { focus: [-0.6, 6.05, 2.4] }
};

// The minimum elevation increases only where the sightline to a landmark
// crosses a neighbouring building. Values are degrees around the look point:
// [centre yaw, half-width of the obstruction, elevation needed to clear it].
const CLEARANCE = {
  about:      [[3, 11, 33], [95, 21, 61], [135, 13, 63]],
  prediction: [[5, 17, 73], [102, 16, 43]],
  images:     [[-172, 12, 34], [-92, 21, 72], [-48, 8, 34], [103, 17, 39], [135, 10, 47]],
  data:       [[90, 10, 50]],
  tidk:       [[180, 14, 68]],
  logistics:  [[145, 9, 38]],
  content:    [[125, 9, 38]],
  approach:   [[145, 16, 48]],
  tooling:    [[-159, 33, 53], [168, 16, 36], [0, 10, 40], [-37, 9, 33]],
  tools:      [[-178, 22, 36], [-116, 8, 53], [-87, 23, 37], [-8, 16, 35]],
  contact:    [[180, 12, 38]]
};
const RAD = Math.PI / 180;
const RAMP = 26; // degrees of smooth approach on either side of an obstruction
function minimumElevation(id, yaw, phone) {
  const base = phone ? 30 : 28;
  let lower = base;
  const sectors = CLEARANCE[id];
  if (!sectors) return base * RAD;
  for (const [centre, halfWidth, height] of sectors) {
    // Shortest angular distance, including when a sector straddles ±180°.
    const delta = Math.acos(clamp(Math.cos(yaw - centre * RAD), -1, 1)) / RAD;
    const k = clamp(1 - (delta - halfWidth) / RAMP, 0, 1);
    lower = Math.max(lower, mix(base, height, k * k * (3 - 2 * k)));
  }
  return lower * RAD;
}

function closeFocus(sites, id) {
  const [dx, y, dz] = CLOSE_VIEWS[id]?.focus ?? [0, 4.5, 2];
  return { x: sites[id].x + dx, y, z: sites[id].z + dz };
}

const set = (p, x, y, z) => { p.x = x; p.y = y; p.z = z; return p; };

// The authored shot for a viewport { width, height, insetRight, insetBottom }, written into `out`: lens, look point and
// eye before any orbit. The subject fits the part of the canvas that panels leave free. `focus` is the view's closeFocus.
function closeShot(out, sites, id, focus, { width, height, insetRight, insetBottom }) {
  // The lens is centred above the text sheet. Reserve room for the toolbar
  // and the strip of destinations as the sheet opens, even on short phones.
  const bars = Math.min(96, 0.6 * insetBottom);
  const availableH = Math.max(160, height - insetBottom - bars), availableW = Math.max(240, width - insetRight);
  const phone = width < PHONE_WIDTH, { look, eye } = out;
  if (id === 'contact') {
    const distance = Math.max(31.3, 18 / (2 * TAN20) * height / availableH, 22 / (2 * TAN20) * height / availableW);
    out.fov = 40; set(look, focus.x, focus.y, focus.z);
    set(eye, look.x - distance * 0.48, look.y + 0.5 + distance * 0.44, look.z + distance * 0.88);
    return out;
  }
  if (id === 'images') {
    // See both easels over the opposite block, with the dormers and roof light in frame.
    const { x, z } = sites.images;
    const k = Math.max(1, (phone ? 0.51 : 0.83) * height / availableW, (phone ? 0.62 : 0.81) * height / availableH);
    out.fov = phone ? 70 : 47; set(look, focus.x, focus.y, focus.z);
    const lift = Math.max(0, k - 1.25) * 3.25;
    set(eye, look.x + (x - (phone ? 5 : 7.5) - look.x) * k, look.y + (17.4 - look.y) * k + lift, look.z + (z + 15.7 - look.z) * k);
    return out;
  }
  const site = sites[id], view = CLOSE_VIEWS[id] || {};
  out.fov = 50; set(look, focus.x, focus.y, focus.z);
  if (view.eye) {
    // a fixed street-corner eye where the neighbours leave only one clear sightline; it backs off for small screens
    const k = clamp(Math.max(height / availableH, 0.8 * height / availableW), 1, phone ? 2.36 : 1.8);
    set(eye, look.x + (site.x + view.eye[0] - look.x) * k, look.y + (view.eye[1] - look.y) * k, look.z + (site.z + view.eye[2] - look.z) * k);
    return out;
  }
  // Back off as the sheet opens to leave the boards near the pavement within reach.
  const extent = view.height ?? 11;
  const sheet = clamp(3 * insetBottom / height, 0, 1);
  const fit = mix(extent, view.sheetHeight ?? extent, sheet);
  const baseRise = view.rise ?? 0.42, baseAz = view.az ?? site.az;
  const rise = mix(baseRise, view.sheetRise ?? baseRise, sheet);
  const az = mix(baseAz, view.sheetAz ?? baseAz, sheet);
  const distance = Math.max(view.min ?? 18, fit / (2 * TAN25) * height / availableH, (view.width ?? 16) / (2 * TAN25) * height / availableW);
  set(eye, look.x + Math.sin(az) * distance, look.y + distance * rise, look.z + Math.cos(az) * distance);
  return out;
}

// Keep the initial framing for each view. The visitor's pitch is an offset
// from that framing. Only the displayed pose needs the extra height to clear
// a roof, so circling back restores the visitor's preferred pitch.
function orbitShot(out, shot, { az, pol, zoom }, phone, id) {
  const { look, eye } = shot;
  const ox = eye.x - look.x, oy = eye.y - look.y, oz = eye.z - look.z, r0 = Math.hypot(ox, oy, oz);
  const r = r0 * zoom, yaw = Math.atan2(ox, oz) + az;
  const floor = Math.asin(clamp((FLOOR_Y - look.y) / r, -0.9, 0.9));
  const start = CLOSE_VIEWS[id]?.minEl ?? (phone ? 0.95 : 0.7);
  const authored = clamp(Math.asin(oy / r0), Math.max(start, floor), ELEVATION_MAX);
  const lowest = Math.max(floor, minimumElevation(id, yaw, phone));
  const el = clamp(authored + pol, lowest, ELEVATION_MAX);
  out.fov = shot.fov; out.look = look;
  out.eye.x = look.x + r * Math.cos(el) * Math.sin(yaw); out.eye.y = look.y + r * Math.sin(el); out.eye.z = look.z + r * Math.cos(el) * Math.cos(yaw);
  out.pol.lo = lowest - authored; out.pol.hi = ELEVATION_MAX - authored;
  return out;
}

// The authored shot of the selected view in one record, refilled only when the view or the viewport changes (a panel
// sliding in): no frame allocates.
function shotCache(sites) {
  const shot = { fov: 50, look: { x: 0, y: 0, z: 0 }, eye: { x: 0, y: 0, z: 0 } };
  let id = null, width = 0, height = 0, insetRight = 0, insetBottom = 0;
  return (viewId, focus, viewport) => {
    if (viewId !== id || viewport.width !== width || viewport.height !== height || viewport.insetRight !== insetRight || viewport.insetBottom !== insetBottom) {
      ({ width, height, insetRight, insetBottom } = viewport); id = viewId;
      closeShot(shot, sites, id, focus, viewport);
    }
    return shot;
  };
}
const emptyPose = () => ({ fov: 50, look: null, eye: { x: 0, y: 0, z: 0 }, pol: { lo: 0, hi: 0 } });

// One close view at a time: the orbit the visitor is heading for (goal) and where the camera is now (current).
// Viewports are { width, height, insetRight, insetBottom }: the current one for a frame, the settled one for input.
export function createCloseCamera(sites) {
  let id = null, focus = null; // the selected view and its lens focus, fixed per selection
  const current = { az: 0, pol: 0, zoom: 1 }, goal = { az: 0, pol: 0, zoom: 1 };
  const frameShot = shotCache(sites), inputShot = shotCache(sites), frame = emptyPose(), probe = emptyPose();
  // Start over the section of track being drawn. Both orbit input and rendering use this same shot,
  // including when the visitor takes control partway through the move to the landmark.
  let route = null, progress = 1, automatic = false;
  const routeShot = { look: {}, eye: {}, fov: 50 };
  function shotAt(out, cache, viewport, orbit) {
    let shot = cache(id, focus, viewport);
    if (route) {
      const { width, height, insetRight, insetBottom } = viewport;
      const focal = height / (2 * TAN25);
      const clearWidth = Math.max(120, width - insetRight - 48);
      const clearHeight = Math.max(100, height - insetBottom - 144);
      const distance = Math.max(24, focal * Math.max(route.width / clearWidth, route.depth / clearHeight) + 5);
      // The phone sheet sits above a 60px bottom toolbar. Keep the lower bend above that sheet.
      const screenOffset = insetBottom > 0 ? -26 : 32;
      const lookZ = route.z - screenOffset * distance / focal;
      const u = progress * progress * (3 - 2 * progress);
      set(routeShot.look, mix(route.x, shot.look.x, u), mix(0, shot.look.y, u), mix(lookZ, shot.look.z, u));
      set(routeShot.eye, mix(route.x, shot.eye.x, u), mix(distance * 0.97, shot.eye.y, u), mix(lookZ + distance * 0.24, shot.eye.z, u));
      shot = routeShot;
    }
    return orbitShot(out, shot, orbit, viewport.width < PHONE_WIDTH, id);
  }
  return {
    select(next, approach = null) {
      if (next === id && automatic) return;
      id = next;
      focus = next ? closeFocus(sites, next) : null;
      route = approach;
      automatic = !!route;
      progress = route ? 0 : 1;
      Object.assign(current, { az: 0, pol: 0, zoom: 1 });
      Object.assign(goal, current);
    },
    advanceApproach(dt, arrived, reduced) {
      if (!automatic) return;
      if (reduced) progress = 1;
      else if (arrived) progress = Math.min(1, progress + dt / 1.4);
      if (progress === 1) { route = null; automatic = false; }
    },
    approachProgress: () => automatic ? progress : 1,
    // A drag or a turn button: yaw is free; elevation stops at the limits of the view the orbit settles on (the settled
    // viewport and zoom), so overshooting never winds up. A goal or a camera left outside the range (by a resize, say)
    // is brought to its edge first, so the first small move back answers at once.
    turn(dAz, dPol, settledViewport) {
      if (dAz || dPol) automatic = false;
      goal.az += dAz;
      if (!dPol) return; // A horizontal turn must not bake a temporary lift into the orbit.
      const range = shotAt(probe, inputShot, settledViewport, current).pol;
      current.pol = clamp(current.pol, range.lo, range.hi);
      const { lo, hi } = shotAt(probe, inputShot, settledViewport, goal).pol;
      goal.pol = clamp(clamp(goal.pol, lo, hi) + dPol, lo, hi);
    },
    zoomBy(factor) { if (factor !== 1) automatic = false; goal.zoom = clamp(goal.zoom * factor, ZOOM.min, ZOOM.max); },
    // ease the current orbit toward the goal by k (0..1), arriving exactly once within a hair of it
    settle(k) {
      for (const key in current) {
        current[key] += (goal[key] - current[key]) * k;
        if (Math.abs(goal[key] - current[key]) < SETTLED) current[key] = goal[key];
      }
    },
    // the camera for this frame, the current orbit in the current viewport: { fov, look, eye }, refilled by the next call
    pose: viewport => shotAt(frame, frameShot, viewport, current),
    focus: () => focus, // the lens stays on the landmark throughout the approach
    orbit: () => ({ ...current }),
  };
}
