import * as THREE from './vendor/three.module.min.js';

// A paper panorama. Angles in degrees, with zero looking down -Z. Print the
// layers back to front in one buffer, leaving the depth of the street intact.
export function createWalkSky(scene) {
  const positions = [], indices = [], inks = [];
  const point = (bearing, elevation, ink) => {
    const a = bearing * Math.PI / 180, b = elevation * Math.PI / 180;
    positions.push(Math.sin(a) * Math.cos(b), Math.sin(b), -Math.cos(a) * Math.cos(b));
    return inks.push(ink) - 1;
  };
  const strip = (left, right, steps, base, top, ink, foot = ink) => {
    for (let i = 0; i <= steps; i++) {
      const x = left + (right - left) * i / steps;
      const j = point(x, base, foot);
      point(x, top(x), ink);
      if (i) indices.push(j - 2, j, j + 1, j - 2, j + 1, j - 1);
    }
  };
  // Clear, sunset, overcast, night. THREE.Color converts the inks to linear.
  const palette = [];
  const ink = (...colors) => {
    const slot = { colors: colors.map(c => new THREE.Color(c)), value: new THREE.Color() };
    palette.push(slot);
    return slot.value;
  };
  const horizon = ink(0xffe7be, 0xffb578, 0xdcd9cf, 0x455475);
  const low = ink(0xd2e1df, 0xcf9187, 0xb9c6cc, 0x283860);
  const high = ink(0x86b9d1, 0x766f91, 0x8195aa, 0x142149);
  const zenith = ink(0x5482ad, 0x464568, 0x65768d, 0x0b1230);
  const cloud = ink(0xfff6e2, 0xffcea2, 0xd1d7d9, 0x2a395c);
  const shade = ink(0xc0ced1, 0xda9987, 0xaebbc7, 0x202c50);
  const far = ink(0xc5c6b6, 0xb67e77, 0xaab5b9, 0x303d5c);
  const near = ink(0x94aaa2, 0x825c63, 0x889da4, 0x1e2a48);
  const grove = ink(0x788c7e, 0x644d55, 0x73828b, 0x121e36);
  const wall = ink(0xb6ac93, 0x945f51, 0x929597, 0x19233b);
  const roof = ink(0x928477, 0x714950, 0x747f8a, 0x121b31);
  const windowLight = ink(0xcfc1a6, 0xffbe71, 0xb5b7ad, 0xd79655);

  strip(0, 360, 72, -90, () => 4, horizon);
  strip(0, 360, 72, 4, () => 14, low, horizon);
  strip(0, 360, 72, 14, () => 38, high, low);
  strip(0, 360, 72, 38, () => 90, zenith, high);

  // Offset a second cut slightly below the scalloped upper edge.
  for (const [x, y, w] of [[-9, 19, 17], [29, 27, 11], [65, 16, 23], [104, 22, 14],
    [151, 28, 21], [180, 17, 15], [224, 23, 24], [262, 15, 13], [302, 26, 19]]) {
    const profile = t => {
      const u = (t - x) / w;
      return w * Math.max(0, 0.1 - 2 * (u - 0.22) ** 2, 0.23 - 3 * (u - 0.54) ** 2, 0.08 - 2 * (u - 0.8) ** 2);
    };
    strip(x, x + w, 20, y, t => y + profile(t), shade);
    strip(x + 0.03*w, x + 0.97*w, 20, y + 0.45, t => y + 0.45 + profile(t) * 0.9, cloud);
  }

  const wave = degrees => Math.sin(degrees * Math.PI / 180);
  strip(0, 360, 144, -3, x => 7 + 2.2 * wave(5*x) + 1.4 * wave(12*x + 20) + 0.7 * wave(23*x), far, horizon);
  strip(0, 360, 180, -3, x => 4 + 1.6 * wave(7*x + 90) + wave(16*x) + 0.35 * wave(39*x), near, far);

  // Small groups with gaps across the valleys. A few chimney stacks and
  // lit upstairs windows give the last row of roofs a human scale.
  for (const [start, count, tower] of [[-5, 6, 3], [23, 3], [52, 8], [86, 5, 1], [108, 4],
    [139, 9], [172, 10, 6], [207, 3], [239, 7], [265, 4], [290, 8, 2], [324, 5]]) {
    let x = start;
    for (let i = 0; i < count; i++) {
      const spire = i === tower;
      const w = spire ? 1 : 1.8 + 0.8 * wave(53 * x);
      const h = spire ? 3.8 : 2.2 + wave(71 * x);
      strip(x, x + w, 1, -3, () => h, wall);
      strip(x, x + w * 0.27, 1, -3, () => h, roof);
      if (spire || wave(87 * x) > -0.5) {
        const pitch = spire ? 3.5 : 0.75;
        strip(x, x + w, 2, h, t => h + pitch * (w / 2 - Math.abs(t - x - w / 2)), roof);
      } else {
        strip(x, x + w, 1, h - 0.25, () => h, roof);
        strip(x + 0.2, x + 0.48, 1, h, () => h + 0.6, roof);
      }
      if (spire || i % 2) strip(x + 0.45*w, x + 0.45*w + 0.21, 1, h - 0.65, () => h - 0.35, windowLight);
      x += w;
    }
  }
  strip(0, 360, 360, -3, x => 0.85 + 0.45 * wave(11*x) + 0.27 * wave(37*x) + 0.16 * wave(91*x), grove);

  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const colors = new THREE.BufferAttribute(new Float32Array(positions.length), 3);
  geometry.setAttribute('color', colors);
  const material = new THREE.MeshBasicMaterial({
    vertexColors: true, fog: false, transparent: true, depthWrite: false,
  });
  const sky = new THREE.Mesh(geometry, material);
  sky.renderOrder = -1000;
  sky.visible = false;
  sky.raycast = () => {};
  scene.add(sky);

  let lastNight, lastWeather;
  function update(camera, night, weather, amount) {
    sky.visible = amount > 0;
    if (!sky.visible) return;
    sky.position.copy(camera.position);
    sky.scale.setScalar(camera.far * 0.9);
    material.opacity = amount;
    if (night === lastNight && weather === lastWeather) return;
    lastNight = night;
    lastWeather = weather;
    const cover = weather === 'clear' ? 0 : weather === 'cloudy' ? 0.65 : 1;
    const mist = weather === 'fog' ? 0.87 : weather === 'snow' ? 0.48 : weather === 'rain' ? 0.24 : 0;
    for (const { colors: [day, dusk, grey, dark], value } of palette) {
      value.copy(day).lerp(dusk, 4 * night * (1 - night)).lerp(grey, cover).lerp(dark, night);
      value.lerp(horizon, mist);
    }
    for (let i = 0; i < inks.length; i++) inks[i].toArray(colors.array, i * 3);
    colors.needsUpdate = true;
  }
  function dispose() {
    sky.removeFromParent();
    geometry.dispose();
    material.dispose();
  }
  return { update, dispose };
}
