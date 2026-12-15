import * as THREE from './vendor/three.module.min.js';

// A unit crown is shared by all instances of a species and variant. Each fold
// gets its own normal and shade. The instance supplies the final leaf colour.
export function foldedCrown(kind, variant) {
  const positions = [], colours = [];
  const tau = 2 * Math.PI, phase = variant * 1.83;
  let seed = 41 + variant * 407;
  function noise() {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  function triangle(a, b, c, value) {
    positions.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) colours.push(value * 1.03, value, value * 0.94);
  }

  // Each ring gives the height, radius and angular offset of a pleat.
  // Build its vertices once so the adjoining faces meet exactly at the seam.
  function shell(x, y, z, rx, ry, rz, rings, sides, rotation, tint, ridge = 0.1) {
    const rows = rings.map(([height, radius, offset]) => Array.from({ length: sides }, (_, i) => {
      const angle = i * tau / sides + rotation + offset;
      const r = (1 - ridge * (i % 2)) * radius * (0.945 + 0.11 * noise());
      return [
        x + Math.cos(angle) * rx * r,
        y + ry * (height + 0.12 * (noise() - 0.5)),
        z + Math.sin(angle) * rz * r,
      ];
    }));
    const first = rows[0], last = rows.at(-1);
    const bottom = [x, y - ry, z], top = [x, y + ry, z];
    for (let i = 0; i < sides; i++) {
      const k = (i + 1) % sides;
      const tone = tint * (0.94 + 0.12 * noise());
      triangle(bottom, first[i], first[k], tone * 0.56);
      for (let j = 1; j < rows.length; j++) {
        const a = rows[j - 1], b = rows[j];
        const value = tone * (0.71 + 0.28 * j / (rows.length - 1));
        triangle(a[i], b[i], a[k], value * 0.92);
        triangle(a[k], b[i], b[k], value);
      }
      triangle(top, last[k], last[i], tone * 1.08);
    }
  }

  if (kind === 'pine') {
    for (let i = 0; i < 4; i++) {
      const width = (0.45 - 0.085 * i) * (0.94 + 0.10 * noise());
      shell(0, 0.312 + i * 0.166, 0, width, 0.195, width,
        [[-0.73, 1, 0]], 12, phase + i * 0.39, 0.72 + 0.094 * i, 0.24);
    }
  } else if (kind === 'poplar') {
    shell(0, 0.575, 0, 0.288, 0.413, 0.29,
      [[-0.74, 0.73, 0], [-0.26, 1, 0.15], [0.32, 0.92, 0.21], [0.76, 0.61, 0.28]], 10, phase, 0.91, 0.23);
  } else if (kind === 'bush') {
    shell(0, 0.38, 0, 0.435, 0.364, 0.4,
      [[-0.65, 0.94, 0], [0.26, 1, 0.36]], 6, phase, 0.77);
  } else {
    shell(0, 0.605, 0, 0.355, 0.357, 0.354,
      [[-0.55, 0.88, 0], [0.18, 1, 0.16], [0.74, 0.63, 0.35]], 8, phase, 0.91, 0.14);
    for (let i = 0; i < 3; i++) {
      const a = phase + tau * i / 3 + 0.27 * noise();
      const r = 0.21 + 0.036 * noise(), y = 0.48 + 0.16 * noise();
      shell(r * Math.cos(a), y, r * Math.sin(a), 0.211, 0.22, 0.211,
        [[-0.36, 1, 0], [0.47, 0.92, 0.45]], 5, a, 0.67 + 0.17 * noise());
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  geometry.computeVertexNormals();
  return geometry;
}
