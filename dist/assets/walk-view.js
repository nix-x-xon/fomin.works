import * as THREE from './vendor/three.module.min.js';
import { createWalkSky } from './walk-sky.js';

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const eyeHeight = 1.15;

// A single batch of strips laid on the street plan. Depth testing keeps the
// lines behind roofs. Unlike WebGL lines these have width even on phones.
export function markStreets(scene, lines) {
  const vertices = [];
  for (const [[x, z], [u, v]] of lines) {
    const w = z === v ? 0 : 0.49, d = x === u ? 0 : 0.49;
    const a = [x - w, 0.2, z - d], b = [x + w, 0.2, z + d];
    const c = [u - w, 0.2, v - d], e = [u + w, 0.2, v + d];
    vertices.push(...a, ...b, ...c, ...c, ...b, ...e);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  const ink = new THREE.MeshBasicMaterial({ color: '#44cdf7', side: THREE.DoubleSide, toneMapped: false, fog: false });
  const mesh = new THREE.Mesh(geo, ink);
  mesh.raycast = () => {};
  scene.add(mesh);
  return () => { mesh.removeFromParent(); geo.dispose(); ink.dispose(); };
}

export function streetView({ scene, camera, map, clear, landing }) {
  const sky = createWalkSky(scene);
  const position = { x: landing.x, z: landing.z };
  let yaw = landing.yaw, pitch = 0.13;
  const look = (dx, dy) => {
    yaw += dx;
    pitch = clamp(pitch + dy, -1.12, 1.35);
  };
  function move({ forward, right, turn, pitch }, dt) {
    look(turn * dt * 1.9, pitch * dt * 1.4);
    if (!forward && !right) return;
    const c = Math.cos(yaw), s = Math.sin(yaw), speed = dt * 3.2;
    const dx = (right * c - forward * s) * speed;
    const dz = (-right * s - forward * c) * speed;
    const { x, z } = position;
    const next = map.move(x, z, dx, dz);
    // A vehicle can swing into the clearance strip as it rounds a corner.
    // Never lock the person inside a moving footprint.
    if (clear(next.x, next.z) || !clear(x, z)) Object.assign(position, next);
    else if (map.contains(next.x, z) && clear(next.x, z)) position.x = next.x;
    else if (map.contains(x, next.z) && clear(x, next.z)) position.z = next.z;
  }

  const angles = new THREE.Euler(0, 0, 0, 'YXZ');
  function draw(progress, night, weather) {
    // Travel over the rooftops before descending into the narrow street.
    // The underlying orbit recomputes its correct pose on resize, even mid-flight.
    const { x, z } = position;
    // Agent Tower reaches 49 units. Keep the whole lateral segment above it
    // in both directions, including returns after walking to another block.
    const roof = 55, startY = camera.position.y;
    const rise = startY < roof ? 0.15 : 0;
    const over = smoothstep(progress, rise, 0.46);
    const down = smoothstep(progress, 0.46, 1);
    const tilt = smoothstep(progress, 0.41, 0.98);
    angles.setFromQuaternion(camera.quaternion, 'YXZ');
    const delta = Math.atan2(Math.sin(yaw - angles.y), Math.cos(yaw - angles.y));
    camera.position.x = lerp(camera.position.x, x, over);
    camera.position.z = lerp(camera.position.z, z, over);
    const high = lerp(startY, roof, smoothstep(progress, 0, rise || 0.46));
    camera.position.y = eyeHeight * Math.pow(high / eyeHeight, 1 - down);
    const overhead = lerp(angles.x, -1.23, smoothstep(progress, 0, 0.42));
    camera.rotation.set(lerp(overhead, pitch, tilt), angles.y + delta * smoothstep(progress, 0.2, 0.93), 0, 'YXZ');
    camera.near = Math.min(camera.near, camera.position.y * 0.05);
    camera.fov = lerp(camera.fov, clamp(76 - 13 * (camera.aspect - 1), 56, 83), smoothstep(progress, 0, 0.9));
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    sky.update(camera, night, weather, smoothstep(progress, 0.3, 0.75));
  }
  return { position, get yaw() { return yaw; }, get pitch() { return pitch; }, draw, move, look, dispose: sky.dispose };
}
