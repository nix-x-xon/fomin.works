// Paper look for the whole town: every lit surface becomes dead-matte card. Ported from the papercraft skill's kit
// (paperMaterial: wrap light, shadows that leak the world's colour instead of going black, no specular, no
// reflections), but applied by patching three's shader chunks once, so every MeshStandardMaterial in the city, the
// GLB landmarks included, renders as paper without being rebuilt or losing its identity (the city mutates them).
import * as THREE from './vendor/three.module.min.js';

// One shared vec4 for every program: rgb = what a shadow lets through (the world's shadow colour), a = wrap.
// A Float32Array survives UniformsUtils.cloneUniforms by reference, so writing it reaches every material at once.
export const PAPER = new Float32Array([0.63, 0.38, 0.2, 0.3]);
const LEAK_DAY = new THREE.Color('#b8957a'), LEAK_NIGHT = new THREE.Color('#2c3a6e'), LEAK_GREY = new THREE.Color('#8a7f86'), C = new THREE.Color();

/** n: night 0..1, overcast 0..1 — the shadow colour and terminator follow the light, never a filter over the frame. */
export function setPaperLight(n, overcast = 0) {
  C.copy(LEAK_DAY).lerp(LEAK_GREY, overcast * 0.6 * (1 - n)).lerp(LEAK_NIGHT, n);
  PAPER[0] = C.r; PAPER[1] = C.g; PAPER[2] = C.b; PAPER[3] = 0.3 + n * 0.12;
}

let installed = false;
export function installPaper() {
  if (installed) return; installed = true;
  const chunk = THREE.ShaderChunk;
  const key = 'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ]';
  const begin = chunk.lights_fragment_begin, at = begin.indexOf(key);
  if (at < 0) { console.warn('paper: lights chunk changed; shadows stay plain'); return; }
  const end = begin.indexOf(';', at) + 1;
  const call = begin.slice(at + 'directLight.color *= '.length, end);
  chunk.lights_fragment_begin = begin.slice(0, at) + '\n#ifdef PAPER_BRDF\ngPaperShadow = ' + call + '\n#else\n' + begin.slice(at, end) + '\n#endif\n' + begin.slice(end);
  // the physical model keeps its struct (other chunks read it); only the light response is replaced
  chunk.lights_physical_pars_fragment += /* glsl */`
#define PAPER_BRDF
uniform vec4 uPaper;
float gPaperShadow = 1.0;
void RE_Direct_Paper( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
  float nl = dot( geometryNormal, directLight.direction );
  float front = saturate( ( nl + uPaper.a ) / ( 1.0 + uPaper.a ) );
  vec3 irradiance = front * directLight.color * mix( uPaper.rgb, vec3( 1.0 ), gPaperShadow );
  // thin card glows a little when lit from behind
  irradiance += saturate( - nl ) * 0.18 * directLight.color * gPaperShadow * vec3( 1.0, 0.82, 0.62 );
  reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
  gPaperShadow = 1.0;
}
void RE_IndirectSpecular_Paper( const in vec3 radiance, const in vec3 irradiance, const in vec3 clearcoatRadiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {}
#undef RE_Direct
#define RE_Direct RE_Direct_Paper
#undef RE_IndirectSpecular
#define RE_IndirectSpecular RE_IndirectSpecular_Paper
`;
  THREE.ShaderLib.physical.uniforms.uPaper = { value: PAPER };
}

/** Low flower beds retain the printed petals on two intersecting paper cards. */
export function flowerTexture(variant) {
  const seed = 52 + variant * 131;
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  let s = seed * 9301 + 49297; const r = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  const blob = (x, y, rad, fill, shadow = true) => {
    if (shadow) { g.fillStyle = 'rgba(70,40,20,0.28)'; g.beginPath(); g.arc(x + rad * 0.12, y + rad * 0.14, rad, 0, 7); g.fill(); }
    g.fillStyle = fill; g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill();
    // pale lip on the lit (upper-left) edge
    g.strokeStyle = 'rgba(255,250,235,0.55)'; g.lineWidth = Math.max(2, rad * 0.1); g.beginPath(); g.arc(x, y, rad - g.lineWidth / 2, Math.PI * 0.95, Math.PI * 1.6); g.stroke();
  };
  const leaf = (x, y, len, ang, fill) => {
    g.save(); g.translate(x, y); g.rotate(ang);
    g.fillStyle = 'rgba(70,40,20,0.25)'; g.beginPath(); g.ellipse(2, 3, len, len * 0.5, 0, 0, 7); g.fill();
    g.fillStyle = fill; g.beginPath(); g.ellipse(0, 0, len, len * 0.5, 0, 0, 7); g.fill();
    g.restore();
  };
  // a low clump of leaves with big, countable petals in two contrasting accents (printed in colour; instances stay white)
  const o7 = r() * 0.9; for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2 + o7, j = 0.85 + r() * 0.3; blob(S / 2 + Math.cos(a) * S * 0.26 * j, S * 0.66 + Math.sin(a) * S * 0.16 * j, S * 0.17 * (0.88 + r() * 0.24), ['#6e8a55', '#7f9a5e', '#5f7b4e'][i % 3]); }
  blob(S / 2, S * 0.62, S * 0.2, '#8aa466');
  const petals = ['#d9826e', '#e9c46a', '#d9826e', '#f2ead8', '#b86f8e'];
  for (let i = 0; i < 9; i++) {
    const x = S * (0.24 + r() * 0.52), y = S * (0.42 + r() * 0.3), c = petals[i % petals.length];
    for (let k = 0; k < 5; k++) { const a = k * 1.2566; leaf(x + Math.cos(a) * 9, y + Math.sin(a) * 9, 9, a, c); }
    g.fillStyle = '#7a4a2a'; g.beginPath(); g.arc(x, y, 4.5, 0, 7); g.fill();
  }
  // the cut edge: a thin dark line at the silhouette
  const img = g.getImageData(0, 0, S, S), d = img.data, a = new Uint8Array(S * S);
  for (let i = 0; i < S * S; i++) a[i] = d[i * 4 + 3] > 128 ? 1 : 0;
  for (let y = 1; y < S - 1; y++) for (let x = 1; x < S - 1; x++) {
    const i = y * S + x; if (!a[i]) continue;
    if (!a[i - 1] || !a[i + 1] || !a[i - S] || !a[i + S] || !a[i - S - 1] || !a[i + S + 1]) { d[i * 4] = 0x2a; d[i * 4 + 1] = 0x20; d[i * 4 + 2] = 0x16; d[i * 4 + 3] = 255; }
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.generateMipmaps = true;
  return t;
}

/** Two printed planes slotted at 90 degrees, base on y = 0, 1 unit wide and `h` tall. */
export function crossGeometry(h = 1) {
  const a = new THREE.PlaneGeometry(1, h); a.translate(0, h / 2, 0);
  const b = a.clone(); b.rotateY(Math.PI / 2);
  const out = new THREE.BufferGeometry();
  const merge = (k, gs) => { const arr = []; for (const g of gs) arr.push(...g.attributes[k].array); return new Float32Array(arr); };
  const gs = [a, b], idx = [];
  let o = 0; for (const g of gs) { for (const i of g.index.array) idx.push(i + o); o += g.attributes.position.count; }
  out.setAttribute('position', new THREE.BufferAttribute(merge('position', gs), 3));
  out.setAttribute('normal', new THREE.BufferAttribute(merge('normal', gs), 3));
  out.setAttribute('uv', new THREE.BufferAttribute(merge('uv', gs), 2));
  out.setIndex(idx);
  return out;
}
