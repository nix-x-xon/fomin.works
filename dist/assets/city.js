// The city model: a small architectural maquette where every landmark is a part of the résumé.
// Blue traffic is data heading for the lakehouse, gold traffic is served answers, amber is people.
import * as THREE from './vendor/three.module.min.js';
import { mergeGeometries } from './vendor/BufferGeometryUtils.js';
import { GLTFLoader } from './vendor/GLTFLoader.js';
import { RGBELoader } from './vendor/RGBELoader.js';
import { installPaper, setPaperLight, flowerTexture, crossGeometry } from './paper.js';
import { foldedCrown } from './folded-crowns.js';
import { PaperSound } from './paper-sound.js';
import { createCloseCamera, CLOSE_VIEWS } from './close-camera.js';
import { SHOPS, paintFascia } from './shopfronts.js';
import { mkPath, sample, stretch, reach, createTramLine, TRAM_RADIUS, GAUGE, LANE } from './streets.js';
import { SITES, modelFile, MATERIAL_ROLES } from './sites.js';
export { SITES }; // the landmarks live in sites.js, so the page can name them without loading the model
installPaper();

// The year each landmark joins the model in the years view. Jobs carry their own dates and the three AI projects follow
// "AI apps since 2025". Data platforms has no date in the résumé and stands with the 2022 job; the present-tense pieces
// (how I work, the tools, the personal tool) arrive last. The last two are the model's placement, not résumé facts.
export const YEARS = [2015, 2026];
export const BORN = { about: 2015, contact: 2015, content: 2015, logistics: 2020, tidk: 2022, data: 2022, ai: 2025, prediction: 2025, images: 2025, approach: 2026, tooling: 2026, tools: 2026 };
const [Y0, YN] = YEARS;
const OVERVIEW = { tx: -12, ty: 2, tz: 6, d: 150, az: -0.62, pol: 0.85 };
// The overview measures polar angle from overhead, the close camera measures elevation above the horizon.
const OVERHEAD = THREE.MathUtils.degToRad(90 - 75);
const LOW_ANGLE = THREE.MathUtils.degToRad(90 - 24);

const CLAY = '#f7f3ea', CLAY2 = '#e6dfd2', CLAY3 = '#eee8dc', PAVE = '#c2bdb2', ROAD = '#868a90', PARK = '#94a86e', PLINTH = '#9a7650';
const FILL = ['#d1c3ac', '#b7a18d', '#c69b82', '#a8a4a0', '#d8cbb6', '#c1b8a9', '#ae7663', '#aca6a1'];
const AMBER = '#e3a233', BLUE = '#3f7fe0', SAGE = '#6f9f58', DARK = '#4b4e56', STEEL = '#9aa0a8';
// mechanism accents: what landmarks use wherever a colour carries no meaning (docs/city-design-standards.md)
const PLUM = '#80677c', ROSE = '#ad7975', OLIVE = '#747b60';
const GOLD = '#e6b53a', WATER = '#5f98a8', GREEN = '#58b877';
const LEAVES = ['#7a9a5a', '#8aa864', '#6b8c55', '#a3b26a', '#5d8059', '#c08a4e'], PINE = ['#4f7458', '#5b7c5e', '#466b55'];
// adaptive quality: pixel ratio cap, shadow map size, tilt-shift blur, shadow refresh interval
const QUALITY = [
  { pr: 2, sh: 2048, blur: true, every: 1 },
  { pr: 1.5, sh: 2048, blur: true, every: 1 },
  { pr: 1.25, sh: 1024, blur: false, every: 1 },
  { pr: 1, sh: 1024, blur: false, every: 2 }
];
const LOW_RESOLUTION = { pr: 0.72, sh: 512, blur: false, every: 4 };

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const mix = (a, b, t) => a + (b - a) * t;
const flap = u => { const c = 1.25; return u <= 0 ? 0 : u >= 1 ? 1 : 1 + (c + 1) * Math.pow(u - 1, 3) + c * Math.pow(u - 1, 2); };

export function createCity(canvas, { reduced = false, night = false, quality = null, debug = false } = {}) {
  const buildStart = performance.now();
  let journey = null, mapHeld = false;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.setClearColor(0x000000, 0);
  renderer.info.autoReset = false; // counted per frame, across the shadow, scene and finishing passes
  const compile = renderer.extensions.has('KHR_parallel_shader_compile')
    ? renderer.compileAsync.bind(renderer) : renderer.compile.bind(renderer);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(26, 1, 8, 1500);
  let weather = 'rain';
  const U = { cloud: {value:1}, wet: {value:1}, snow: {value:0}, district: {value:100}, night: { value: night ? 1 : 0 }, detail: { value: 1 }, time: { value: 0 } };
  let seed = 20261112;
  const rng = () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const pick = arr => arr[Math.floor(rng() * arr.length)];
  const hash = (x, z) => { const v = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return v - Math.floor(v); };
  // everything built while `era` is set is stamped with that year (0 = 2015, always standing)
  let era = 0;
  const gw = new Float32Array(YN - Y0 + 1).fill(1), moved = new Uint8Array(gw.length); // how far each year's buildings have risen
  const since = id => { era = BORN[id] - Y0; };
  const sceneAdd = scene.add.bind(scene);
  scene.add = (...os) => { for (const o of os) { if (o.userData.born === undefined) o.userData.born = era; sceneAdd(o); } return scene; };

  /* ---------- light ---------- */
  const hemi = new THREE.HemisphereLight(0xffffff, 0xc9bfae, 1);
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.9);
  sun.position.set(70, 120, 85);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -85, right: 85, top: 85, bottom: -85, near: 20, far: 340 });
  sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.35; sun.shadow.radius = 5;
  // a frontal fill from the camera side (~1/4 of the key, no shadow): camera-facing cards never go grey or muddy
  const fillLight = new THREE.DirectionalLight(0xf7dfc0, 0.8);
  scene.add(hemi, sun, sun.target, fillLight);
  // a small procedural sky, prefiltered once: glass, water and metal reflect it, and it fills the shadows
  {
    const sky = new THREE.Scene();
    sky.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide,
      vertexShader: 'varying vec3 p; void main() { p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec3 p; void main() { vec3 d = normalize(p);
        vec3 c = mix(vec3(0.9, 0.9, 0.86), vec3(0.34, 0.56, 0.95), smoothstep(-0.05, 0.75, d.y));
        c = mix(vec3(0.36, 0.38, 0.33), c, smoothstep(-0.3, 0.02, d.y));
        float s = max(dot(d, normalize(vec3(70.0, 120.0, 85.0))), 0.0); c += vec3(1.0, 0.9, 0.7) * (pow(s, 60.0) * 5.0 + pow(s, 6.0) * 0.25);
        gl_FragColor = vec4(c, 1.0); }` })));
    const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(sky, 0.02).texture; pm.dispose();
  }
  const originalEnvironment=scene.environment;
  let studioEnvironment=null, studioAsked=false;
  // The studio light (1.6 MB) is used only by close views at quality 0-2, so it is fetched, once, when the first such view
  // is drawn: a visit that stays on the overview or the page never downloads it, and the first load keeps its bandwidth.
  const loadStudio=()=>{
    if(studioAsked) return; studioAsked=true;
    new RGBELoader().load(new URL('./textures/studio_small_09_1k.hdr', import.meta.url).href, texture=>{
      // RGBELoader supplies typed pixels. Orient them once, without the
      // deprecated WebGL unpack flip for non-DOM sources.
      if (texture.flipY) {
        const { data, height } = texture.image;
        const stride = data.length / height, row = new data.constructor(stride);
        for (let a = 0, b = data.length - stride; a < b; a += stride, b -= stride) {
          row.set(data.subarray(a, a + stride));
          data.copyWithin(a, b, b + stride);
          data.set(row, b);
        }
        texture.flipY = false;
      }
      texture.mapping=THREE.EquirectangularReflectionMapping;
      const pm=new THREE.PMREMGenerator(renderer);studioEnvironment=pm.fromEquirectangular(texture).texture;texture.dispose();pm.dispose();
    },undefined,()=>{}); // The procedural environment remains a complete offline fallback.
  };
  const V_UP30 = new THREE.Vector3(0, 30, 0);
  const DAY = { sky: new THREE.Color('#e9f0ff'), ground: new THREE.Color('#cdbfa9'), sun: new THREE.Color('#fff2df') };
  const NIGHT = { sky: new THREE.Color('#455d89'), ground: new THREE.Color('#0d0e12'), sun: new THREE.Color('#a9b9dc') };

  /* ---------- materials ---------- */
  // printed on card: inks sit a step lighter and a touch less saturated than paint, so the frame stays airy by day
  const HSL = { h: 0, s: 0, l: 0 };
  const paperTone = c => { c.getHSL(HSL); return c.setHSL(HSL.h, HSL.s * 0.9, HSL.l < 0.84 ? HSL.l + (0.84 - HSL.l) * 0.2 : HSL.l); };
  const glows = [];
  const mats = new Map();
  const mat = (color, o = {}) => {
    const key = color + JSON.stringify(o);
    if (!mats.has(key)) { const { kind, ...rest } = o; mats.set(key, dress(new THREE.MeshStandardMaterial({ color: paperTone(new THREE.Color(color)), roughness: 0.86, ...rest }), kind)); }
    return mats.get(key);
  };
  // emissive only after dark; `day` keeps a little of it in daylight
  const glow = (color, k = 1.6, day = 0, o = {}) => {
    const { tint, ...rest } = o;
    const m = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0, roughness: 0.6, flatShading: true, ...rest });
    // instanced meshes: glow in each instance's own colour
    if (tint) m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n#ifdef USE_COLOR\ntotalEmissiveRadiance *= vColor.rgb;\n#endif'); };
    glows.push({ m, k, day });
    return m;
  };

  // One surface shader for the whole town. It adds grain, darker wall bases, paving joints and mown grass to every
  // material, and by `kind`: WINDOWS (framed, reflecting glass, lit at night), TILES, LEAF (crowns that sway), WATER.
  // how a figure moves: aPart names the limb, aFig = (gait phase, gait strength, pose: 0 on foot · 1 seated · 2 riding, seed)
  const FIG_DECL = `
    attribute float aPart; attribute float aTint; attribute vec4 aFig;
    vec3 figTurn(vec3 p, float py, float a) { p.y -= py; float c = cos(a); float s = sin(a); return vec3(p.x, p.y * c - p.z * s + py, p.y * s + p.z * c); }`;
  const FIG_MOVE = `
    {
      float ph = aFig.x; float amp = aFig.y; float pose = aFig.z;
      bool legA = aPart == 1.0 || aPart == 5.0; bool leg = legA || aPart == 2.0 || aPart == 6.0; bool shin = aPart > 4.5; bool arm = aPart == 3.0 || aPart == 4.0;
      float sd = legA || aPart == 3.0 ? 1.0 : -1.0; float sw = sin(ph) * amp * 0.55;
      float thigh = sd * sw; float knee = amp * 0.95 * max(0.0, -sd * cos(ph)); float armA = -sd * sw * 0.8; float lean = 0.0; float lift = abs(cos(ph)) * 0.025 * amp;
      if (pose > 1.5) {
        // Equal thigh and shin lengths. Solve the knee angle against opposite
        // points on the crank circle instead of swinging the feet independently.
        vec2 pedal = vec2(0.17, 0.06) + sd * 0.06 * vec2(sin(ph), cos(ph));
        vec2 ankle = (pedal + vec2(0.025, -0.025)) / 0.78 - vec2(0.62, 0.0);
        float halfBend = acos(clamp(length(ankle) / 0.44, 0.0, 1.0));
        thigh = atan(-ankle.y, -ankle.x) - halfBend;
        knee = 2.0 * halfBend;
        armA = -0.985; lean = 0.42; lift = 0.14;
        if (arm) transformed.y = 0.8 + (transformed.y - 0.8) * 0.85;
      }
      else if (pose > 0.5) { thigh = -1.5; knee = 1.5; armA = -0.35; lift = -0.21; }
      else { lean = sin(uTime * 0.6 + aFig.w * 40.0) * 0.035 * (1.0 - amp); armA += sin(uTime * 0.45 + aFig.w * 71.0) * 0.06 * (1.0 - amp); }
      if (shin) transformed = figTurn(transformed, 0.26, knee);
      if (leg) transformed = figTurn(transformed, 0.48, thigh);
      if (arm) transformed = figTurn(transformed, 0.8, armA);
      if (!leg) transformed = figTurn(transformed, pose > 1.5 ? 0.48 : 0.0, lean);
      transformed.y += lift;
    }`;
  // Only interpolate attributes read by this particular paper finish.
  const surfaceVaryings = `
    varying vec3 vBn;
    varying vec3 vWp;
    #if defined(CUT) || defined(WINDOWS)
      varying vec3 vBs;
    #endif
    #if defined(CUT) || defined(WINDOWS) || defined(TILES) || defined(FOLDED_CROWN)
      varying vec3 vBp;
    #endif
    #if defined(WINDOWS) || defined(FOLDED_CROWN)
      varying vec2 vSeed;
    #endif
  `;
  const surface = s => {
    s.uniforms.uCloud=U.cloud; s.uniforms.uWet=U.wet; s.uniforms.uSnow=U.snow; s.uniforms.uDetail = U.detail; s.uniforms.uDistrict = U.district; s.uniforms.uNight = U.night; s.uniforms.uTime = U.time;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\n' + surfaceVaryings + '\n#ifdef FIGURE\n' + FIG_DECL + '\n#endif')
      .replace('#include <color_vertex>', `#include <color_vertex>
        #ifdef FIGURE
          vec3 fc = color;
          if (aTint > 4.5) fc = vec3(0.06, 0.055, 0.05);
          else if (aTint > 3.5) fc = mix(vec3(0.03, 0.04, 0.07), vec3(0.32, 0.27, 0.2), fract(aFig.w * 3.7));
          else if (aTint > 2.5) fc *= mix(0.45, 1.0, aFig.w);
          else if (aTint > 1.5) fc = mix(vec3(0.03, 0.02, 0.015), vec3(0.62, 0.44, 0.2), pow(fract(aFig.w * 7.3), 2.0));
          else if (aTint > 0.5) fc = instanceColor;
          vColor.rgb = fc;
        #endif`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 cardSize = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
          vec2 cardSeed = instanceMatrix[3].xz;
        #else
          vec3 cardSize = vec3(1.0);
          vec2 cardSeed = vec2(0.0);
        #endif
        #if defined(CUT) || defined(WINDOWS)
          vBs = cardSize;
        #endif
        #if defined(CUT) || defined(WINDOWS) || defined(TILES) || defined(FOLDED_CROWN)
          vBp = (position + 0.5) * cardSize;
        #endif
        #if defined(WINDOWS) || defined(FOLDED_CROWN)
          vSeed = cardSeed;
        #endif
        vBn = normal;
        #ifdef FIGURE
        ${FIG_MOVE}
        #endif
        #ifdef LEAF
          transformed.xz += sin(uTime * 1.4 + cardSeed.x * 0.9 + cardSeed.y * 1.3 + position.y * 1.7) * 0.03 * (position.y + 1.0);
        #endif
        vec4 wp4 = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wp4 = instanceMatrix * wp4;
        #endif
        vWp = (modelMatrix * wp4).xyz;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uCloud; uniform float uWet; uniform float uSnow; uniform float uDetail; uniform float uDistrict; uniform float uNight; uniform float uTime;
        ${surfaceVaryings}
        float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + 1.0), f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float localDetail = uDetail;
        #ifdef CUT
        {
          // the card's cut edge: a thin dark line round each lid and along the top of each wall, a pale lip just inside
          // the lit lid. Wall corners are folds, so they get none.
          vec3 an = abs(vBn); vec2 fp; vec2 fs;
          if (an.y > 0.5) { fp = vBp.xz; fs = vBs.xz; } else if (an.x > 0.5) { fp = vBp.zy; fs = vBs.zy; } else { fp = vBp.xy; fs = vBs.xy; }
          vec2 dd = min(fp, fs - fp); float px = max(max(fwidth(fp.x), fwidth(fp.y)), 0.004);
          float e = an.y > 0.5 ? min(dd.x, dd.y) : fs.y - fp.y;
          // ground regions (lawns, pavements, plates) are torn from paper, not ruled: the edge wanders and leaves a pale
          // fibrous fringe; roofs and walls keep their crisp cut card edge
          float groundLid = an.y > 0.5 && vBn.y > 0.0 && vWp.y < 0.7 ? 1.0 : 0.0;
          float alongE = dd.x < dd.y ? fp.y : fp.x;
          float tearE = groundLid * (vn(vec2(alongE * 2.6, fs.x + fs.y)) * 0.11 + vn(vec2(alongE * 9.0, 3.3)) * 0.05);
          e -= tearE * 0.6;
          float fringeT = groundLid * step(e, tearE + 0.05) * (1.0 - smoothstep(px * 0.7, px * 1.7, e)) ;
          float cutLine = (1.0 - smoothstep(px * 0.7, px * 1.7, e)) * step(-0.5, vBn.y);
          float lip = an.y > 0.5 && vBn.y > 0.0 ? smoothstep(px * 1.5, px * 2.1, e) * (1.0 - smoothstep(px * 2.8, px * 3.8, e)) * (1.0 - uNight * 0.7) : 0.0;
          float paleTear = groundLid * (1.0 - smoothstep(tearE, tearE + px * 1.2, e)) * step(px * 1.7, e + tearE);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.9, 0.84) * (0.95 + 0.1 * vn(fp * 31.0)), paleTear * 0.75 * (1.0 - uNight * 0.5));
          diffuseColor.rgb = mix(diffuseColor.rgb, min(diffuseColor.rgb * 1.1 + 0.07, vec3(1.0)), lip * 0.85);
          if (an.y > 0.5 && vBn.y > 0.0 && fs.x * fs.y > 6.0 && vWp.y > 1.0) {
            // roofing printed as overlapping felt strips: a pale lap edge with a thin shadow under it
            float m = mod(fp.y, 0.45);
            diffuseColor.rgb *= 1.0 - (1.0 - smoothstep(0.03, 0.03 + px, m)) * 0.42 * (1.0 + 0.5 * uNight);
            diffuseColor.rgb = mix(diffuseColor.rgb, min(diffuseColor.rgb * 1.08 + 0.03, vec3(1.0)), smoothstep(0.035, 0.035 + px, m) * (1.0 - smoothstep(0.1, 0.1 + px, m)) * 0.6);
          }
          #ifndef WINDOWS
          if (an.y < 0.5 && fs.y > 2.4) {
            // a plain wall prints its storeys: a pale cut strip at each floor line with a short shadow under the next one
            float m = mod(fp.y, 1.75);
            float strip = (1.0 - smoothstep(0.11, 0.11 + px, m)) * step(0.6, fp.y) * step(fp.y, fs.y - 0.3);
            float shade = smoothstep(1.67, 1.67 + px, m) * step(fp.y, fs.y - 0.3);
            diffuseColor.rgb = mix(diffuseColor.rgb, min(diffuseColor.rgb * 1.12 + 0.05, vec3(1.0)), strip * 0.75);
            diffuseColor.rgb *= 1.0 - shade * 0.22;
          }
          #endif
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.17, 0.125, 0.09), cutLine * (an.y > 0.5 ? 0.85 : 0.6));
        }
        #endif
        float wet = localDetail * uWet * (1.0-step(0.5,abs(vBn.y-1.0))) * (1.0-step(0.36,vWp.y));
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(0.88,0.92,0.96),uSnow*step(0.7,vBn.y)*0.85);
        diffuseColor.rgb *= 1.0 - uCloud*(1.0-uNight)*0.12*smoothstep(0.35,0.7,vn(vWp.xz*0.025+uTime*0.003));
        float ivory = step(0.72,min(diffuseColor.r,min(diffuseColor.g,diffuseColor.b)));
        float wM = 0.0; float wH = 0.0; float wB = 0.0;
        bool wall = abs(vBn.y) < 0.5;
        vec2 sq = wall ? vec2(vWp.x + vWp.z, vWp.y) : vWp.xz;
        float sfw = fwidth(sq.x) + fwidth(sq.y);
        float sn = vn(sq * 0.7) * 0.6 + vn(sq * 3.7) * 0.4 * clamp(1.0 - sfw * 3.0, 0.0, 1.0);
        // one quiet fibre fixed to the sheet: long soft streaks and a fine tooth, fading out before it can shimmer
        float fibre = vn(sq * vec2(2.2, 11.0)) * 0.55 + vn(sq * 17.0) * 0.45;
        float fibreW = sfw * 0.9; float coarse = vn(sq * vec2(0.9, 4.5)) * 0.5 + vn(sq * 6.0) * 0.5;
        #ifdef BEYOND
        fibre = (vn(sq * 4.0) * 0.5 + vn(sq * 11.0) * 0.5) * 2.0 - 0.5; coarse = fibre; // a fine, even tooth: never blotchy felt // the sheet beyond: an even, undirected tooth
        {
          // the city goes on, printed flat on the page around the pop-up model: streets on the model's 18-unit rhythm,
          // kerbs, blocks with the footprints of the houses that would fold up there, and a park now and then
          vec2 w = vWp.xz + vec2(9.0, 9.0) + vec2(vn(vWp.zx * 0.045) - 0.5, vn(vWp.xz * 0.045 + 7.0) - 0.5) * 6.0, blk = floor(w / 18.0), f = fract(w / 18.0) * 18.0; // the printed streets wander, hand-drawn
          float aaB = fwidth(w.x) * 1.2, roadB = max(1.0 - smoothstep(3.6, 3.6 + aaB, f.x), 1.0 - smoothstep(3.6, 3.6 + aaB, f.y));
          float kerb = max(1.0 - smoothstep(0.0, aaB * 1.5, abs(f.x - 3.6)), 1.0 - smoothstep(0.0, aaB * 1.5, abs(f.y - 3.6)));
          float hb = h21(blk + 0.37), park = step(0.82, hb) * (1.0 - roadB);
          // two to four footprints per block, inked outline with a short shadow on the far side
          float fp = 0.0, ink = 0.0, shd = 0.0;
          for (int k = 0; k < 4; k++) {
            vec2 c = vec2(5.0 + 7.0 * h21(blk + float(k) * 3.1), 5.0 + 7.0 * h21(blk + float(k) * 5.7 + 1.0));
            vec2 hs = vec2(1.6 + 1.8 * h21(blk + float(k) * 7.3), 1.6 + 1.8 * h21(blk + float(k) * 9.1));
            vec2 dq = abs(f - c) - hs, ds = abs(f - c - vec2(0.35, 0.45)) - hs;
            float inside = step(max(dq.x, dq.y), 0.0), edge = 1.0 - smoothstep(0.0, aaB * 1.6, abs(max(dq.x, dq.y)));
            float on = step(float(k), 1.0 + 2.0 * h21(blk + 11.0));
            fp = max(fp, inside * on); ink = max(ink, edge * on); shd = max(shd, step(max(ds.x, ds.y), 0.0) * (1.0 - inside) * on);
          }
          fp *= (1.0 - roadB) * (1.0 - park); ink *= (1.0 - roadB) * (1.0 - park); shd *= (1.0 - roadB) * (1.0 - park);
          float mk = clamp(1.4 - sfw * 2.0, 0.0, 1.0);
          // where the pop-up meets the page, the page is torn: a pale fibrous fringe with an inked outer lip, never a ruled line
          vec2 ed = abs(vWp.xz) - vec2(59.0, 50.0); float out_ = max(ed.x, ed.y);
          float along = ed.x > ed.y ? vWp.z : vWp.x;
          float tear = 0.55 + 0.45 * vn(vec2(along * 1.7, 3.1)) + 0.25 * vn(vec2(along * 6.0, 9.7));
          float fringe = step(0.0, out_) * (1.0 - smoothstep(tear - aaB, tear, out_));
          float lipT = step(0.0, out_) * (1.0 - smoothstep(0.0, aaB * 2.0, abs(out_ - tear)));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.89, 0.82) * (0.96 + 0.08 * vn(vWp.xz * 23.0)), fringe * 0.9);
          diffuseColor.rgb *= 1.0 - lipT * 0.35;
          diffuseColor.rgb *= 1.0 - roadB * 0.16;
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.86, 0.95, 0.8), park * 0.8);
          diffuseColor.rgb *= 1.0 - shd * 0.12 * mk;
          diffuseColor.rgb = mix(diffuseColor.rgb, min(diffuseColor.rgb * 1.07 + 0.02, vec3(1.0)), fp * mk);
          diffuseColor.rgb *= 1.0 - (ink * 0.42 + kerb * 0.3) * mk;
        }
        #endif
        diffuseColor.rgb *= 0.935 - uNight * 0.06 + 0.13 * (1.0 + uNight * 1.7) * mix(fibre, coarse, clamp(fibreW * 2.0, 0.0, 1.0)) * clamp(1.4 - fibreW, 0.0, 1.0);
        #ifdef LEAF
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb,vec3(0.2126,0.7152,0.0722))),uNight*0.55);
          diffuseColor.rgb *= mix(1.0,0.32,uNight);
          #ifdef FOLDED_CROWN
          {
            // Print small leaves on the dominant plane of each fold. Fade the
            // pattern when a cell is too small to resolve in the overview.
            vec3 af = abs(vBn);
            vec2 uv = (af.y > max(af.x, af.z) ? vBp.xz : af.x > af.z ? vBp.zy : vBp.xy) * 3.9;
            float seed = h21(floor(uv) + vSeed);
            vec2 p = fract(uv) - vec2(0.5) + 0.17 * (vec2(seed, fract(63.0 * seed)) - 0.5);
            p.y += p.x * (seed > 0.5 ? 0.68 : -0.68);
            float leaf = 1.0 - smoothstep(0.19, 0.31, length(p * vec2(1.0, 2.1)));
            float visible = 1.0 - smoothstep(0.1, 0.46, max(fwidth(uv.x), fwidth(uv.y)));
            diffuseColor.rgb *= 1.0 + leaf * visible * (seed - 0.3) * 0.66;
          }
          #endif
        #else
          float sg = smoothstep(0.03, 0.12, diffuseColor.g - max(diffuseColor.r, diffuseColor.b));
          diffuseColor.rgb *= mix(0.93 + sn * 0.14, 0.74 + sn * 0.5, sg);
          if (sg > 0.5 && !wall) {
            // lawns print tufts: small dark V cuts with a pale lit blade beside each
            vec2 cell = floor(vWp.xz / 0.3), fc = fract(vWp.xz / 0.3) - 0.5 + (vec2(h21(cell), h21(cell + 4.7)) - 0.5) * 0.4;
            float tuft = (1.0 - smoothstep(0.035, 0.06, abs(fc.x + abs(fc.y) * 0.6))) * step(abs(fc.y), 0.12) * step(0.45, h21(cell + 9.1));
            diffuseColor.rgb *= 1.0 - tuft * 0.5 * clamp(1.2 - sfw * 3.0, 0.0, 1.0);
          }
          #ifdef ASPHALT
          if (!wall) {
            // the depot yard prints the same aggregate as the streets
            vec2 cell = floor(vWp.xz / 0.27), fc = fract(vWp.xz / 0.27) - 0.5;
            float hh = h21(cell + 7.1), rr = length(fc + (vec2(h21(cell + 1.3), h21(cell + 2.9)) - 0.5) * 0.5);
            float fleck = (1.0 - smoothstep(0.13, 0.17, rr)) * step(0.5, hh) * clamp(1.2 - sfw * 3.0, 0.0, 1.0);
            diffuseColor.rgb = mix(diffuseColor.rgb, hh > 0.85 ? diffuseColor.rgb * 2.2 + 0.08 : diffuseColor.rgb * 0.45, fleck);
          }
          #endif
          #if defined(PLAIN) && !defined(USE_MAP)
          {
            // landmark models print like the town: brick courses on masonry walls, shingle rows on pitched roofs.
            // Glass, signs and dark trim (low luminance) stay plain.
            float lumP = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)), chroma = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)) - min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b));
            float masonry = step(0.18, lumP) * step(lumP, 0.8) * step(0.06, chroma) * localDetail * clamp(1.0 - sfw * 6.0, 0.0, 1.0);
            float glazed = step(chroma, 0.06) * step(0.03, lumP) * step(lumP, 0.75) * localDetail * clamp(1.2 - sfw * 5.0, 0.0, 1.0);
            if (wall && glazed > 0.0) {
              // curtain walls print their frame: mullions and transoms as dark cuts with a pale lip on the lit side
              vec2 gp = vec2(sq.x / 0.6, sq.y / 0.875), gf = fract(gp);
              float frame = max(1.0 - smoothstep(0.05, 0.08, min(gf.x, 1.0 - gf.x)), 1.0 - smoothstep(0.04, 0.065, min(gf.y, 1.0 - gf.y)));
              float lipG = (1.0 - smoothstep(0.06, 0.1, gf.x)) * (1.0 - frame);
              diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.35, frame * glazed);
              diffuseColor.rgb = mix(diffuseColor.rgb, min(diffuseColor.rgb * 1.25 + 0.05, vec3(1.0)), lipG * glazed * 0.6);
            }
            if (wall) {
              vec2 brick = vec2(sq.x * 3.0 + mod(floor(sq.y * 5.0), 2.0) * 0.5, sq.y * 5.0);
              vec2 edge = min(fract(brick), 1.0 - fract(brick));
              diffuseColor.rgb *= 1.0 - masonry * ((1.0 - smoothstep(0.03, 0.07, min(edge.x, edge.y))) * 0.32 + (h21(floor(brick)) - 0.5) * 0.14);
            }
          }
          #endif
          #if !defined(USE_MAP) && !defined(CUT) && !defined(WATER)
          if (vBn.y > 0.95 && vWp.y > 1.0 && localDetail > 0.0) {
            // flat roofs of the models print felt laps like the town's lids
            float m = mod(vWp.x + vWp.z * 0.02, 0.45);
            diffuseColor.rgb *= 1.0 - (1.0 - smoothstep(0.03, 0.03 + fwidth(vWp.x) * 1.5, m)) * 0.42 * (1.0 + 0.5 * uNight) * clamp(1.2 - sfw * 4.0, 0.0, 1.0);
          }
          #endif
          #if !defined(USE_MAP) && !defined(TILES)
          if (vBn.y > 0.2 && vBn.y < 0.95 && vWp.y > 1.0 && localDetail > 0.0) {
            // pitched roofs print shingle rows: a shadow line under each row, staggered tab cuts
            float r = vWp.y * 3.2, row = fract(r), tab = fract((vWp.x + vWp.z) * 1.6 + mod(floor(r), 2.0) * 0.5);
            diffuseColor.rgb *= 1.0 - clamp(1.2 - sfw * 5.0, 0.0, 1.0) * ((1.0 - smoothstep(0.1, 0.16, row)) * 0.5 + (1.0 - smoothstep(0.03, 0.06, min(tab, 1.0 - tab))) * 0.3) * (1.0 + 0.4 * uNight);
          }
          #endif
          #ifndef PLAIN
          if (wall && localDetail > 0.0) {
            vec2 brick = vec2(sq.x * 3.0 + mod(floor(sq.y * 5.0),2.0)*0.5, sq.y*5.0);
            vec2 edge = min(fract(brick),1.0-fract(brick));
            float mortar = 1.0-smoothstep(0.025,0.065,min(edge.x,edge.y));
            diffuseColor.rgb *= 1.0-localDetail*(mortar*0.3 + (h21(floor(brick)) - 0.5)*0.12 + vn(vec2(sq.x*7.0,sq.y*0.4))*0.05)*clamp(1.0-sfw*8.0,0.0,1.0);
          }
          diffuseColor.rgb = mix(diffuseColor.rgb,vec3(dot(diffuseColor.rgb,vec3(0.2126,0.7152,0.0722))),localDetail*0.18);
          diffuseColor.rgb *= 1.0-wet*0.3;
          if (wall) diffuseColor.rgb *= mix(0.86, 1.0, smoothstep(0.25, 1.1, vWp.y)); // contact darkening where the card meets the ground
          else if (vWp.y > 0.27 && vWp.y < 0.33 && sg < 0.5) {
            vec2 pf = abs(fract(vWp.xz / 0.62) - 0.5);
            float tile = h21(floor(vWp.xz / 0.62)); diffuseColor.rgb *= 0.92 + step(0.6, tile) * 0.14 - step(tile, 0.18) * 0.14;
            diffuseColor.rgb *= 1.0 - smoothstep(0.425, 0.455, max(pf.x, pf.y)) * clamp(1.2 - sfw * 3.0, 0.0, 1.0) * 0.55; // printed paving joints, a dark third value
          }
          if (!wall && vWp.y > -0.03 && vWp.y < 0.06 && sg < 0.5) {
            // asphalt printed as a sheet of aggregate: big, countable dark and pale flecks
            vec2 cell = floor(vWp.xz / 0.27), fc = fract(vWp.xz / 0.27) - 0.5;
            float hh = h21(cell + 7.1), rr = length(fc + (vec2(h21(cell + 1.3), h21(cell + 2.9)) - 0.5) * 0.5);
            float fleck = (1.0 - smoothstep(0.13, 0.17, rr)) * step(0.55, hh) * clamp(1.2 - sfw * 3.0, 0.0, 1.0);
            diffuseColor.rgb *= 1.0 - fleck * (hh > 0.9 ? -0.35 : 0.42) * (hh > 0.9 ? 0.7 : 1.0);
          }
          #endif
        #endif
        #ifdef TILES
          if (vBn.y > 0.05) { float tr = fract(vBp.y * 2.8);
            diffuseColor.rgb *= 1.0 - (1.0 - smoothstep(0.12, 0.12 + fwidth(vBp.y * 2.8) * 1.5, tr)) * 0.5 * (1.0 + 0.5 * uNight) * clamp(1.2 - fwidth(vBp.y * 2.8) * 1.6, 0.0, 1.0); } // printed tile rows: a crisp shadow line under each
        #endif
        #ifdef WATER
          if (!wall) {
            vec2 w = vWp.xz;
            diffuseColor.rgb *= 0.9 + vn(w * vec2(0.35, 0.07)) * 0.2; // watercolour wash bands
            // ripples printed as short pale strips laid along the current, each with a darker shadow line under it
            vec2 rp = vec2(w.x * 1.4 + vn(w * 0.25) * 2.5, w.y * 0.22 + uTime * 0.02);
            float lane = fract(rp.x), seg = step(0.58, vn(vec2(floor(rp.x) * 3.7, rp.y * 3.0)));
            float strip = (1.0 - smoothstep(0.07, 0.11, abs(lane - 0.5))) * seg, under = (1.0 - smoothstep(0.05, 0.09, abs(lane - 0.62))) * seg * (1.0 - strip);
            float k = clamp(1.0 - sfw * 3.0, 0.0, 1.0);
            diffuseColor.rgb *= 1.0 - under * 0.3 * k;
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.95, 0.93) * mix(1.0, 0.7, uNight), strip * 0.9 * k);
          }
        #endif
        #ifdef WINDOWS
        if (wall) {
          bool xf = abs(vBn.x) > 0.5;
          vec2 sz = vec2(xf ? vBs.z : vBs.x, vBs.y);
          vec2 p = vec2(xf ? vBp.z : vBp.x, vBp.y);
          vec2 n = max(vec2(1.0), floor(sz / vec2(1.3, 1.75) + 0.5));
          vec2 g = p / sz * n; vec2 c = floor(g); vec2 f = fract(g);
          vec2 aa = clamp(fwidth(g) * 1.3, 0.0, 0.3);
          float shop = step(7.0, sz.y) * step(c.y, 0.5);
          vec2 a0 = mix(vec2(0.24, 0.28), vec2(0.07, 0.12), shop); vec2 a1 = mix(vec2(0.76, 0.78), vec2(0.93, 0.8), shop);
          float vis = step(2.4, sz.y) * (1.0 - smoothstep(0.25, 0.5, max(aa.x, aa.y)));
          float near = clamp(1.0 - max(aa.x, aa.y) * 5.0, 0.0, 1.0);
          vec2 lo = smoothstep(a0, a0 + aa, f); vec2 hi = 1.0 - smoothstep(a1 - aa, a1, f);
          wM = lo.x * lo.y * hi.x * hi.y * vis;
          vec2 b0 = a0 - vec2(0.055, 0.05); vec2 b1 = a1 + vec2(0.055, 0.045);
          vec2 lo2 = smoothstep(b0, b0 + aa, f); vec2 hi2 = 1.0 - smoothstep(b1 - aa, b1, f);
          float wFr = lo2.x * lo2.y * hi2.x * hi2.y * vis;
          float wF = max(wFr - wM, 0.0) * near;
          vec2 fo = f - vec2(0.03, -0.035); // the frame's shadow, offset away from the key
          vec2 lo3 = smoothstep(b0, b0 + aa, fo); vec2 hi3 = 1.0 - smoothstep(b1 - aa, b1, fo);
          float wSh = lo3.x * lo3.y * hi3.x * hi3.y * vis * (1.0 - wFr) * near;
          float wLip = wF * max(1.0 - smoothstep(0.0, 0.03, b1.y - f.y), 1.0 - smoothstep(0.0, 0.025, f.x - b0.x));
          float sill = lo2.x * hi2.x * step(b0.y - 0.08, f.y) * step(f.y, b0.y) * vis * near;
          float band = (1.0 - smoothstep(0.0, 0.045, f.y)) * step(4.0, sz.y) * near;
          wH = fract(sin(dot(c + vSeed * 0.37 + (xf ? 17.0 : 0.0), vec2(12.9898, 78.233))) * 43758.5453);
          float up = (f.y - a0.y) / (a1.y - a0.y);
          wB = step(fract(wH * 5.3), 0.34) * step(mix(0.45, 0.8, fract(wH * 7.3)), up) * (1.0 - shop);
          vec3 glass = mix(vec3(0.16, 0.22, 0.3), vec3(0.28, 0.36, 0.45), step(0.55, up) * 0.6 + step(0.5, wH) * 0.4);
          float room = step(0.45,fract(wH*19.0))*step(0.34,f.x)*step(f.x,0.42)*step(f.y,0.51);
          glass *= 1.0-room*localDetail*0.65;
          wB = max(wB, localDetail * step(0.68,wH)*step(0.57,up));
          glass = mix(glass, vec3(0.8, 0.77, 0.7), wB * 0.9);
          glass *= mix(0.62, 1.0, smoothstep(0.08, 0.11, a1.y - f.y)) * mix(1.0, 0.5, uNight); // the frame's short drop shadow on the pane
          diffuseColor.rgb *= 1.0 - band * 0.1 - sill * 0.16 - wSh * 0.2 * (1.0 - uNight * 0.6);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.9, 0.84), wF * 0.85);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.98, 0.93), wLip * 0.8 * (1.0 - uNight));
          diffuseColor.rgb = mix(diffuseColor.rgb, glass, wM);
        }
        #endif`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.045 + sn*0.07, wet); roughnessFactor = mix(roughnessFactor, 0.07, wM * (1.0 - wB));')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 0.35, wet); metalnessFactor = mix(metalnessFactor, 0.6, wM * (1.0 - wB));')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        // Warm grazing light belongs to the ivory résumé facades, fading up the wall.
        totalEmissiveRadiance += ivory * (1.0-step(0.5,abs(vBn.y))) * exp(-max(0.0,vWp.y-1.0)*0.075) * uNight * vec3(0.22,0.13,0.055);
        #ifdef WATER
          float ripple = pow(0.5+0.5*sin(vWp.z*9.0+vn(vWp.xz*1.7)*6.0+uTime*0.4),10.0);
          float moonPath = exp(-pow((vWp.x+46.0)*0.55,2.0));
          float shore = exp(-abs(vWp.x+38.0)*0.55) * pow(0.5+0.5*cos(vWp.z*1.1),12.0);
          totalEmissiveRadiance += ripple * uNight * (moonPath*vec3(0.12,0.18,0.28)+shore*vec3(0.7,0.36,0.12));
        #endif
        #if defined(PLAIN) && !defined(USE_MAP)
        {
          // curtain walls light some of their printed panes after dark, like the town's windows
          float lumE = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)), chromaE = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)) - min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b));
          bool wallE = abs(vBn.y) < 0.15; // upright walls only: a vault or a pitched roof never lights up
          vec2 sqE = vec2(vWp.x + vWp.z, vWp.y) / vec2(0.6, 0.875), gE = fract(sqE);
          float paneE = step(0.09, min(gE.x, 1.0 - gE.x)) * step(0.08, min(gE.y, 1.0 - gE.y));
          float litE = step(h21(floor(sqE) + 3.7), 0.32) * paneE * step(chromaE, 0.08) * step(0.22, lumE) * step(lumE, 0.75) * step(vWp.y, 60.0) * (wallE ? 1.0 : 0.0); // light grey glazing only, never the dark steel frames
          totalEmissiveRadiance += litE * uNight * vec3(1.0, 0.62, 0.3) * (0.16 + 0.16 * h21(floor(sqE) + 9.1)); // lit, not glaring: the bloom must not melt the pane grid
        }
        #endif
        // Approximate stretched practical-light reflections on wet paving; no mirror render.
        float streak=exp(-pow((vWp.x-8.0)*0.65,2.0))*exp(-abs(vWp.z-44.0)*0.2);
        streak += exp(-pow((vWp.x-45.0)*0.18,2.0))*exp(-abs(mod(vWp.z+47.0,18.0)-18.0)*0.7)*0.4;
        totalEmissiveRadiance += wet * streak * vec3(0.42,0.28,0.12) * (0.35+sn*0.65);
        #ifdef WINDOWS
          float wLit = step(fract(wH + floor(uTime * 0.008 + wH * 7.0) * 0.618), 0.66);
          float tv = step(0.94,wH) * wM * (1.0-wB) * uNight * localDetail;
          totalEmissiveRadiance += tv * vec3(0.22,0.42,0.8) * (0.7+0.3*sin(floor(uTime*4.0+wH*20.0)*1.7));
          totalEmissiveRadiance += wM * wLit * (1.0-wB*0.65) * (0.24 + fract(wH * 3.1) * 0.62) * (0.45 + 0.55*fract(vBp.y*0.57)) * mix(vec3(1.0, 0.58, 0.25), vec3(0.45, 0.66, 1.0), step(0.86, fract(wH * 13.7))) * uNight * smoothstep(length(vSeed-vec2(9.0,-36.0))/16.0, length(vSeed-vec2(9.0,-36.0))/16.0+0.6,uDistrict);
        #endif`);
  };
  function dress(m, kind) { m.flatShading = true; if (kind) for (const k of kind.split(' ')) m.defines = { ...m.defines, [k]: 1 }; m.onBeforeCompile = surface; return m; }
  const windowMat = dress(new THREE.MeshStandardMaterial({ roughness: 0.9 }), 'WINDOWS');

  /* ---------- instanced boxes: most of the town ---------- */
  const unit = new THREE.BoxGeometry(1, 1, 1);
  const M4 = new THREE.Matrix4(), COL = new THREE.Color();
  const inst = (material, max) => {
    const m = new THREE.InstancedMesh(unit, material, max);
    m.count = 0; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.userData.stops = []; m.userData.born = [];
    scene.add(m); return m;
  };
  const WIN = inst(dress(new THREE.MeshStandardMaterial({ roughness: 0.9 }), 'WINDOWS CUT'), 700), BOX = inst(mat('#ffffff', { kind: 'CUT' }), 4800);
  const WARM = inst(glow('#ffd49a',2.4,0.15),600); WARM.castShadow=false;
  const put = (mesh, x, y, z, w, h, d, color, stop) => {
    const i = mesh.count++;
    M4.makeScale(w, h, d).setPosition(x, y + h / 2, z);
    mesh.setMatrixAt(i, M4); mesh.setColorAt(i, paperTone(COL.set(color))); mesh.userData.stops[i] = stop; mesh.userData.born[i] = era;
  };
  const wb = (x, y, z, w, h, d, color = CLAY, stop) => put(WIN, x, y, z, w, h, d, color, stop);   // windowed volume, y = base
  const pb = (x, y, z, w, h, d, color = CLAY2, stop) => put(BOX, x, y, z, w, h, d, color, stop);   // plain volume
  // a windowed volume with a parapet
  const tower = (x, y, z, w, h, d, color, stop) => { wb(x, y, z, w, h, d, color, stop); pb(x, y + h, z, w + 0.35, 0.28, d + 0.35, CLAY2, stop); };

  const add = (geo, material, x, y, z, stop, parent = scene) => {
    const m = new THREE.Mesh(geo, material);
    m.position.set(x, y, z); m.castShadow = m.receiveShadow = true;
    if (stop) m.userData.stop = stop;
    parent.add(m); return m;
  };
  const noPick = o => { o.raycast = () => {}; return o; };
  const live = o => { o.userData.live = true; return o; }; // moves or changes on its own, so it is kept out of the merged static geometry
  // a main entrance on a wall facing +z: doors, frame, canopy and a step
  const entrance = (x, z, w, stop, y = 0.3) => {
    pb(x, y, z + 0.03, w + 0.3, 1.32, 0.1, CLAY2, stop); pb(x, y, z + 0.06, w, 1.15, 0.1, '#2e3138', stop); pb(x, y, z + 0.09, 0.05, 1.15, 0.08, CLAY2, stop);
    put(WARM,x,y+1.24,z+0.16,w*0.8,0.09,0.08,'#ffffff',stop);
    pb(x, y + 1.38, z + 0.4, w + 0.9, 0.09, 0.8, CLAY2, stop); pb(x, y, z + 0.35, w + 0.7, 0.06, 0.6, '#cfc9bd', stop);
  };
  // triangular prism (gable / sawtooth roof): ridge runs along z
  const gable = (w, h, d, skew = 0) => {
    const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(skew * w / 2, h); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }); g.translate(0, 0, -d / 2); return g;
  };
  // round things are folded prisms: at most 12 scored panels, shaded flat
  const cyl = (r, h, seg = 12, r2 = r) => { const g = new THREE.CylinderGeometry(r2, r, h, Math.min(seg, 12)); g.translate(0, h / 2, 0); return g; };

  const canvasTex = (w, h, draw) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'); draw(g, w, h);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
  };
  const FONT = '"Host Grotesk", system-ui, sans-serif';
  // a canvas texture a mechanism redraws; draw(g, w, h, state)
  const slate = (w, h, draw) => {
    const tex = canvasTex(w, h, () => {});
    const show = state => { const g = tex.image.getContext('2d'); g.clearRect(0, 0, w, h); draw(g, w, h, state); tex.needsUpdate = true; };
    return { tex, show };
  };
  const hitMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  // an invisible pick volume for a mechanism whose visible parts are merged into the static model
  const hitBox = (w, h, d, x, y, z, id) => { const m = add(new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), hitMat, x, y, z, id); m.castShadow = m.receiveShadow = false; return m; };
  const textTex = (text, { w = 256, h = 96, bg = '#1d2026', fg = '#f6f1e6', size = 54 } = {}) => canvasTex(w, h, (g) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.fillStyle = fg; g.font = `600 ${size}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2 + size * 0.04);
  });
  // a lit sign: readable by day, glowing at night
  const plate = (tex, w, h, x, y, z, ry, stop, k = 0.9) => {
    const m = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.7, side: THREE.DoubleSide });
    glows.push({ m, k, day: 0.08 });
    const p = add(new THREE.PlaneGeometry(w, h), m, x, y, z, stop); p.rotation.y = ry; p.castShadow = false; return p;
  };

  /* ---------- trees, lamps ---------- */
  const trees = [], lamps = [], bushes = [];
  const tree = (x, z, s = 1, y = 0.3, lift = 0) => trees.push([x, z, s * (0.8 + rng() * 0.5), era, y, lift]);
  const bush = (x, z, s = 0.6, y = 0.3) => bushes.push([x, z, s, era, y]);
  // several geometries as one, each part in its own vertex colour
  const merge = (parts, extra = []) => {
    const gs = parts.map(([g, c, ...v]) => [g.index ? g.toNonIndexed() : g, new THREE.Color(c || '#ffffff'), v]);
    const n = gs.reduce((a, [g]) => a + g.attributes.position.count, 0), pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
    const ex = extra.map(() => new Float32Array(n)); let o = 0;
    for (const [g, c, v] of gs) {
      pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3);
      for (let i = 0; i < g.attributes.position.count; i++) { col.set([c.r, c.g, c.b], (o + i) * 3); ex.forEach((a, k) => { a[o + i] = v[k] || 0; }); }
      o += g.attributes.position.count;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); out.setAttribute('color', new THREE.BufferAttribute(col, 3));
    extra.forEach((name, k) => out.setAttribute(name, new THREE.BufferAttribute(ex[k], 1)));
    return out;
  };
  // a lumpy ball with round normals: soft foliage without leaves
  const TV = new THREE.Vector3();
  const lump = (detail, amp, flat = -0.55) => {
    const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, nr = g.attributes.normal;
    for (let i = 0; i < p.count; i++) {
      TV.fromBufferAttribute(p, i);
      TV.multiplyScalar(1 + amp * (Math.sin(TV.x * 3.1 + TV.y * 2.3) * Math.cos(TV.z * 3.7 - TV.y * 1.9) + 0.5 * Math.sin(TV.x * 7.3 + TV.z * 6.1 + TV.y * 5.3)));
      if (TV.y < flat) TV.y = flat + (TV.y - flat) * 0.3;
      p.setXYZ(i, TV.x, TV.y, TV.z); TV.normalize(); nr.setXYZ(i, TV.x, TV.y * 0.8 + 0.2, TV.z);
    }
    return g;
  };
  // side silhouette pushed across the width, with rounded edges; the length runs along z
  const profile = (pts, w, bev = 0) => {
    const sh = new THREE.Shape(); sh.moveTo(...pts[0]); for (const q of pts.slice(1)) sh.lineTo(...q); sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth: w - bev * 2, bevelEnabled: bev > 0, bevelSize: bev, bevelThickness: bev, bevelOffset: -bev, bevelSegments: 2, curveSegments: 1 });
    g.translate(0, 0, -(w - bev * 2) / 2); g.rotateY(-Math.PI / 2); return g;
  };
  const wheelGeo = (r, w, x, y, z) => { const g = new THREE.CylinderGeometry(r, r, w, 8); g.rotateZ(Math.PI / 2); g.translate(x, y, z); return g; };
  const boxGeo = (w, h, d, x, y, z) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return g; };
  // a bar between two points in the y-z plane (frames, struts, arms)
  const strut = (t, y0, z0, y1, z1, x = 0) => { const len = Math.hypot(y1 - y0, z1 - z0), g = new THREE.BoxGeometry(t, t, len); g.rotateX(-Math.atan2(y1 - y0, z1 - z0)); g.translate(x, (y0 + y1) / 2, (z0 + z1) / 2); return g; };

  /* ---------- the vehicle kit: every vehicle is built the same way (docs/city-design-standards.md) ----------
     1 unit = 2 m. Nose towards +z, the kerb side is -x. aRole says what a vertex is made of:
     0 paint (takes the instance colour) · 1 head lamp · 2 tail lamp · 3 trim, rubber and fixed-colour panels · 4 glass ·
     5 cabin glass, lit from inside after dark · 6 roof marker, present only on traffic that carries a meaning */
  const TYRE = '#1f2126', TRIM = '#2e3138', GLAZE = '#2a3642', HEAD = '#fff3cf', TAIL = '#b3261e', HUB = '#9aa0a8', CREAM = '#f1ece0', ROOFKIT = '#c5c8cd';
  // The hub face sits just outside the tyre. Its buried cylinder adds no visible detail.
  const hubFace = (r, w, sx, z) => {
    const face = new THREE.CircleGeometry(r * 0.52, 8);
    face.rotateY(Math.sign(sx) * Math.PI / 2);
    return face.translate(sx + Math.sign(sx) * (w + 0.03) / 2, r, z);
  };
  const wheels = (x, r, zs, w = 0.14) => zs.flatMap(z => [-x, x].flatMap(sx => [[wheelGeo(r, w, sx, r, z), TYRE, 3], [hubFace(r, w, sx, z), HUB, 3]]));
  const lampsAt = (x, y, zf, zr, w = 0.22, h = 0.08) => [[boxGeo(w, h, 0.04, -x, y, zf), HEAD, 1], [boxGeo(w, h, 0.04, x, y, zf), HEAD, 1], [boxGeo(w * 0.8, h, 0.04, -x - 0.02, y + 0.05, zr), TAIL, 2], [boxGeo(w * 0.8, h, 0.04, x + 0.02, y + 0.05, zr), TAIL, 2]];
  // side windows as panes between pillars: zs are [from, to] pairs, on one side or both
  const panes = (zs, y0, y1, half, role = 4, sides = [-1, 1]) => zs.flatMap(([a, b]) => sides.map(sd => [boxGeo(0.03, y1 - y0, b - a, sd * half, (y0 + y1) / 2, (a + b) / 2), GLAZE, role]));
  const kit = parts => merge(parts, ['aRole']);
  const carGeo = kit([
    [profile([[-1.12, 0.15], [1.12, 0.15], [1.12, 0.4], [1.04, 0.46], [0.5, 0.5], [0.2, 0.74], [-0.62, 0.74], [-0.92, 0.52], [-1.12, 0.5]], 0.92)],
    [profile([[0.44, 0.525], [0.2, 0.705], [-0.14, 0.705], [-0.14, 0.525]], 0.935), GLAZE, 4], [profile([[-0.23, 0.525], [-0.23, 0.705], [-0.6, 0.705], [-0.84, 0.525]], 0.935), GLAZE, 4],
    [profile([[0.5, 0.515], [0.215, 0.745], [0.19, 0.725], [0.46, 0.505]], 0.72), GLAZE, 4], [profile([[-0.63, 0.745], [-0.925, 0.53], [-0.9, 0.51], [-0.61, 0.725]], 0.72), GLAZE, 4],
    ...wheels(0.39, 0.17, [0.7, -0.68]), ...lampsAt(0.29, 0.37, 1.115, -1.115),
    [boxGeo(0.44, 0.07, 0.14, 0, 0.775, -0.12), '#ffffff', 6]
  ]);
  const vanGeo = kit([
    [profile([[-1.2, 0.15], [1.2, 0.15], [1.2, 0.5], [1.06, 0.6], [0.78, 1.02], [-1.14, 1.02], [-1.2, 0.92]], 0.98)],
    [profile([[0.98, 0.63], [0.76, 0.96], [0.3, 0.96], [0.3, 0.63]], 0.995), GLAZE, 4], [profile([[1.07, 0.615], [0.795, 1.025], [0.77, 1.005], [1.03, 0.605]], 0.78), GLAZE, 4],
    ...wheels(0.42, 0.18, [0.74, -0.74]), ...lampsAt(0.31, 0.4, 1.195, -1.195),
    [boxGeo(0.5, 0.08, 0.16, 0, 1.06, 0.2), '#ffffff', 6]
  ]);
  const truckGeo = kit([
    [profile([[0.8, 0.24], [1.75, 0.24], [1.75, 0.72], [1.63, 1.2], [1.5, 1.27], [0.8, 1.27]], 1.06)],
    [profile([[1.6, 0.78], [1.5, 1.14], [1.0, 1.14], [1.0, 0.78]], 1.075), GLAZE, 4], [profile([[1.775, 0.76], [1.655, 1.2], [1.625, 1.19], [1.74, 0.75]], 0.88), GLAZE, 4],
    [boxGeo(1.12, 1.1, 2.45, 0, 0.97, -0.5)], [boxGeo(1.14, 0.06, 2.47, 0, 0.45, -0.5), TRIM, 3], [boxGeo(0.98, 0.94, 0.03, 0, 0.99, -1.735), '#d9d6cf', 3],
    [boxGeo(0.86, 0.16, 3.3, 0, 0.32, 0), TRIM, 3],
    ...wheels(0.46, 0.21, [1.25, -1.0], 0.17), ...lampsAt(0.36, 0.42, 1.745, -1.75),
    [boxGeo(0.5, 0.08, 0.16, 0, 1.31, 1.15), '#ffffff', 6]
  ]);
  const busGeo = kit([
    [profile([[-2.75, 0.2], [2.75, 0.2], [2.75, 1.0], [2.62, 1.5], [2.5, 1.55], [-2.7, 1.55], [-2.75, 1.4]], 1.25)],
    ...panes([[-2.45, -1.85], [-1.75, -1.15], [-1.05, -0.45], [-0.35, 0.25], [0.35, 0.95], [1.05, 1.65], [1.75, 2.35]], 0.82, 1.32, 0.615, 5, [1]),
    ...panes([[-2.45, -1.85], [-1.75, -1.15], [-0.35, 0.25], [0.35, 0.95], [1.05, 1.65]], 0.82, 1.32, 0.615, 5, [-1]),
    ...panes([[-1.04, -0.77], [-0.73, -0.46], [1.76, 2.03], [2.07, 2.34]], 0.32, 1.32, 0.615, 4, [-1]), // two double doors on the kerb side
    [profile([[2.775, 0.84], [2.645, 1.44], [2.615, 1.43], [2.74, 0.83]], 1.05), GLAZE, 4], [boxGeo(0.95, 0.4, 0.03, 0, 1.12, -2.745), GLAZE, 4],
    [boxGeo(1.262, 0.07, 5.2, 0, 0.68, 0), CREAM, 3], [boxGeo(0.8, 0.1, 1.5, 0, 1.6, -0.8), ROOFKIT, 3],
    ...wheels(0.5, 0.22, [1.7, -1.55], 0.18), ...lampsAt(0.4, 0.44, 2.745, -2.745, 0.24, 0.1)
  ]);
  // one tram section: the joint is at the origin and the cab at +z, so two of them back to back make the tram
  const TRAMC = '#e3a233';
  const tramGeo = lead => kit([
    [profile([[0.13, 0.16], [3.3, 0.16], [3.55, 0.4], [3.55, 0.95], [3.32, 1.56], [3.12, 1.62], [0.13, 1.62]], 1.2), TRAMC],
    // doors face the kerb: -x on the leading section, +x on the trailing one, which runs turned round
    ...panes([[0.3, 0.86], [0.96, 1.52], [1.62, 2.18], [2.28, 2.84]], 0.84, 1.36, 0.59, 5, [lead ? 1 : -1]), ...panes([[0.3, 0.86], [1.62, 2.18], [2.28, 2.84]], 0.84, 1.36, 0.59, 5, [lead ? -1 : 1]),
    ...panes([[0.96, 1.22], [1.26, 1.52]], 0.3, 1.36, 0.59, 4, [lead ? -1 : 1]),
    [profile([[3.575, 0.98], [3.345, 1.54], [3.315, 1.52], [3.54, 0.97]], 1.0), GLAZE, 4],
    [boxGeo(1.212, 0.07, 3.1, 0, 0.7, 1.75), CREAM, 3], [boxGeo(1.212, 0.14, 3.0, 0, 0.25, 1.7), TRIM, 3], [boxGeo(1.0, 0.07, 2.9, 0, 1.65, 1.6), CREAM, 3], [boxGeo(0.78, 0.12, 1.1, 0, 1.72, 1.2), ROOFKIT, 3],
    [boxGeo(0.84, 0.16, 1.0, 0, 0.2, 2.4), TRIM, 3], ...wheels(0.42, 0.16, [2.08, 2.72], 0.1),
    [boxGeo(0.22, 0.09, 0.04, -0.36, 0.52, 3.555), lead ? HEAD : TAIL, lead ? 1 : 2], [boxGeo(0.22, 0.09, 0.04, 0.36, 0.52, 3.555), lead ? HEAD : TAIL, lead ? 1 : 2],
    ...(lead ? [ // the leading section also carries the gangway, the shared bogie and the pantograph
      [cyl(0.5, 1.34, 14), '#3a3d44', 3], [boxGeo(0.84, 0.16, 0.9, 0, 0.2, 0), TRIM, 3], ...wheels(0.42, 0.16, [-0.3, 0.3], 0.1),
      [boxGeo(0.5, 0.06, 0.5, 0, 1.71, 2.3), TRIM, 3], [strut(0.07, 1.72, 2.1, 2.06, 2.7), TRIM, 3], [strut(0.07, 2.06, 2.7, 2.4, 2.25), TRIM, 3], [boxGeo(0.9, 0.05, 0.12, 0, 2.42, 2.25), TRIM, 3]
    ] : [])
  ]);
  // paint, glass, rubber and lamps in one material. Nothing but lamps and lit cabins glows: meaning traffic keeps a faint
  // self-lit floor so its colour survives the dark, and shows a roof marker; tail lamps flare when braking.
  const carMat = new THREE.MeshStandardMaterial({ roughness: 0.42, metalness: 0, vertexColors: true, flatShading: true });
  carMat.onBeforeCompile = s => {
    s.uniforms.uNight = U.night;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aRole; attribute vec2 aCar; varying float vRole; varying vec2 vCar;')
      .replace('#include <color_vertex>', '#include <color_vertex>\nvRole = aRole; vCar = aCar; if (aRole > 0.5 && aRole < 5.5) vColor.rgb = color;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nif (aRole > 5.5 && aCar.y < 0.5) transformed = vec3(0.0, 0.3, 0.0);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight; varying float vRole; varying vec2 vCar;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nbool glassy = vRole > 3.5 && vRole < 5.5; if (glassy) roughnessFactor = 0.1; else if (vRole > 2.5) roughnessFactor = 0.8;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nif (glassy) metalnessFactor = 0.6;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float head = step(0.5, vRole) * step(vRole, 1.5); float tail = step(1.5, vRole) * step(vRole, 2.5); float paint = step(vRole, 0.5); float mark = step(5.5, vRole);
        totalEmissiveRadiance += diffuseColor.rgb * (paint * vCar.y * 0.2 * uNight + mark * vCar.y * mix(0.5, 4.0, uNight) + head * mix(0.5, 5.0, uNight) + tail * (mix(0.15, 1.8, uNight) + vCar.x * 3.5));
        totalEmissiveRadiance += step(4.5, vRole) * step(vRole, 5.5) * vec3(1.0, 0.8, 0.52) * uNight * 1.5;`);
  };
  // a fleet: instances of one vehicle; aCar = (braking, meaning strength)
  const fleet = (geo, n) => {
    const g = geo.clone(), attr = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, n) * 2), 2); g.setAttribute('aCar', attr);
    const mesh = noPick(new THREE.InstancedMesh(g, carMat, Math.max(1, n))); mesh.castShadow = true; mesh.frustumCulled = false; scene.add(mesh);
    return { mesh, attr };
  };
  // A figure facing +z. See aPart for limb joints and aTint for material colors.
  const cap = (r, len, x, y, z = 0, sx = 1, sz = 1) => { const g = new THREE.CapsuleGeometry(r, len, r < 0.1 ? 1 : 2, 6); /* limbs keep one cap ring; only the torso needs two */ g.scale(sx, 1, sz); g.translate(x, y, z); return g; };
  const ball = (r, x, y, z, top = Math.PI) => { const g = new THREE.SphereGeometry(r, r < 0.06 ? 6 : 8, r < 0.06 ? 4 : 6, 0, Math.PI * 2, 0, top); g.translate(x, y, z); return g; };
  const shoe = x => { const g = new THREE.SphereGeometry(0.066, 6, 3); g.scale(1, 0.62, 1.7); g.translate(x, 0.04, 0.045); return g; };
  // A paper puppet: every part is a T of two cards, a frontal one and a profile one slotted into it, so the figure reads
  // from every side of the orbit; the parts hang on the same joints as before (aPart), so walking, sitting and riding still work.
  const T = (w, h, d, x, y, z = 0, t = 0.028) => [boxGeo(w, h, t, x, y, z), boxGeo(t, h * 0.96, d, x, y, z)];
  const disc = (r, x, y, z, t = 0.03, side = false) => { const g = new THREE.CylinderGeometry(r, r, t, 10); g.rotateX(Math.PI / 2); if (side) g.rotateY(Math.PI / 2); g.translate(x, y, z); return g; };
  const part = (gs, c, a, b) => gs.map(g => [g, c, a, b]);
  const figGeo = merge([
    // Lap the cards past the hip (.48) and knee (.26) pivots in FIG_MOVE.
    // The narrower shin tucks inside the thicker thigh without coplanar faces.
    [boxGeo(0.12, 0.24, 0.076, -0.09, 0.37, 0), '#ffffff', 1, 4], [boxGeo(0.12, 0.24, 0.076, 0.09, 0.37, 0), '#ffffff', 2, 4],
    [boxGeo(0.1, 0.24, 0.06, -0.09, 0.15, 0), '#ffffff', 5, 4], [boxGeo(0.1, 0.24, 0.06, 0.09, 0.15, 0), '#ffffff', 6, 4],
    [boxGeo(0.11, 0.06, 0.19, -0.09, 0.03, 0.05), '#ffffff', 5, 5], [boxGeo(0.11, 0.06, 0.19, 0.09, 0.03, 0.05), '#ffffff', 6, 5],
    [boxGeo(0.31, 0.46, 0.09, 0, 0.69, 0.03), '#ffffff', 0, 1], [boxGeo(0.05, 0.45, 0.17, 0, 0.695, 0.055), '#ffffff', 0, 1],
    [boxGeo(0.07, 0.34, 0.06, -0.188, 0.63, 0.02), '#ffffff', 3, 1], [boxGeo(0.07, 0.34, 0.06, 0.188, 0.63, 0.02), '#ffffff', 4, 1],
    [boxGeo(0.07, 0.07, 0.06, -0.188, 0.425, 0.02), '#e8bf9a', 3, 3], [boxGeo(0.07, 0.07, 0.06, 0.188, 0.425, 0.02), '#e8bf9a', 4, 3],
    [boxGeo(0.07, 0.08, 0.07, 0, 0.911, 0.04), '#e8bf9a', 0, 3],
    [disc(0.092, 0, 0.995, 0.06), '#e8bf9a', 0, 3], [disc(0.088, 0, 0.995, 0.04, 0.03, true), '#e8bf9a', 0, 3],
    [disc(0.1, 0, 1.012, 0.025, 0.03), '#ffffff', 0, 2], [disc(0.097, 0, 1.01, 0.034, 0.034, true), '#ffffff', 0, 2]
  ], ['aPart', 'aTint']);
  const FIG = 0.78; // model height to units
  // A bicycle with 0.34-unit wheels and the saddle above the rider origin.
  const GRAPH = '#50565b', WOOD = '#8a6a4c';
  const bikeGeo = box => {
    const wh = z => {
      const g = new THREE.TorusGeometry(0.148, 0.022, 5, 16);
      g.rotateY(Math.PI / 2); g.translate(0, 0.17, z); return g;
    }, T = 0.024;
    return merge([[wh(-0.2), TYRE], [wh(0.32), TYRE],
      [strut(T, 0.17, 0.06, 0.46, -0.02), GRAPH], [strut(T, 0.17, 0.06, 0.43, 0.24), GRAPH], [strut(T, 0.43, -0.01, 0.44, 0.24), GRAPH], [strut(T, 0.17, 0.06, 0.17, -0.2), GRAPH],
      [strut(T, 0.45, -0.02, 0.17, -0.2), GRAPH], [strut(T, 0.5, 0.23, 0.17, 0.32), GRAPH],
      [boxGeo(0.07, 0.03, 0.15, 0, 0.475, -0.03), TYRE], [boxGeo(0.34, 0.03, 0.03, 0, 0.51, 0.23), TYRE],
      ...(box ? [[boxGeo(0.26, 0.24, 0.22, 0, 0.5, -0.32), AMBER], [boxGeo(0.2, 0.02, 0.24, 0, 0.37, -0.3), TYRE]] : [])]);
  };
  // street furniture: one lamp, one bench
  const lampGeo3 = merge([[cyl(0.07, 0.24, 6), GRAPH], [cyl(0.038, 3, 6), GRAPH], [boxGeo(0.05, 0.05, 0.5, 0, 2.97, 0.22), GRAPH], [boxGeo(0.15, 0.06, 0.3, 0, 2.95, 0.45), GRAPH], [boxGeo(0.11, 0.02, 0.24, 0, 2.915, 0.45), '#fff1cf']]);
  const benchGeo = merge([[boxGeo(1.1, 0.04, 0.3, 0, 0.21, 0.02), WOOD], [boxGeo(1.1, 0.24, 0.04, 0, 0.4, -0.14), WOOD], [boxGeo(0.05, 0.2, 0.28, -0.45, 0.1, 0.02), GRAPH], [boxGeo(0.05, 0.2, 0.28, 0.45, 0.1, 0.02), GRAPH],
    [boxGeo(0.04, 0.3, 0.04, -0.45, 0.36, -0.14), GRAPH], [boxGeo(0.04, 0.3, 0.04, 0.45, 0.36, -0.14), GRAPH]]);
  const lampList = [], benches = [];
  const bench = (x, z, ry = 0, y = 0.3) => benches.push([x, z, ry, era, y]);
  const parked = [];
  const lamp = (x, z, ry, y = 0.3) => {
    lampList.push([x, z, ry, era, y]);
    lamps.push(x + Math.sin(ry) * 0.45, y + 2.9, z + Math.cos(ry) * 0.45);
  };

  /* ---------- ordinary blocks ---------- */
  const ROOF = ['#b4583c', '#9a4f3d', '#5f6872', '#7c6a5c', '#a9683f', '#6d747c'], GLASS = '#56687a', HEDGE = '#5c8f4a';
  const prism = gable(1, 1, 1);
  const GAB = new THREE.InstancedMesh(prism, mat('#ffffff', { kind: 'TILES' }), 260);
  GAB.count = 0; GAB.castShadow = GAB.receiveShadow = true; GAB.frustumCulled = false; GAB.userData.born = []; noPick(GAB); scene.add(GAB);
  const QY = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2), Q0 = new THREE.Quaternion(), PV = new THREE.Vector3(), SV = new THREE.Vector3();
  // pitched roof over a w x d footprint; the ridge runs along the longer side unless told otherwise
  const roof = (x, y, z, w, h, d, color, alongX = w > d) => {
    const i = GAB.count++;
    M4.compose(PV.set(x, y, z), alongX ? QY : Q0, alongX ? SV.set(d, h, w) : SV.set(w, h, d));
    GAB.setMatrixAt(i, M4); GAB.setColorAt(i, COL.set(color)); GAB.userData.born[i] = era;
  };
  const floors = n => Math.max(2, Math.round(n)) * 1.75;
  const car = (x, z, alongX, color) => parked.push([x, z, (alongX ? Math.PI / 2 : 0) + (hash(x, z) < 0.5 ? Math.PI : 0), color, era]);
  const CARS = ['#d9d6cf', '#8f98a3', '#b23b32', '#efeae0', '#3d4350', '#9c7a5c', '#5a6b62', '#6b8f71'];
  const roofKit = (x, top, z, w, d) => {
    const r = rng();
    if (r < 0.35) {
      const u = x + (rng() - 0.5) * (w - 2.2), v = z + (rng() - 0.5) * (d - 2.3);
      const width = 1.2 + rng(), h = 0.6 + rng() * 0.5, depth = 1.3 + rng();
      pb(u, top, v, width, h, depth, CLAY2);
      for (const dz of [-0.36, 0, 0.36]) pb(u, top + h, v + dz, width * 0.72, 0.05, 0.21, STEEL);
    } else if (r < 0.65 && w > 10) {
      // On the long north wing, a glazed monitor instead of a second water tank.
      pb(x, top, z, 7.6, 0.32, 1.65, STEEL);
      roof(x, top + 0.32, z, 7.65, 0.58, 1.72, '#709b9d');
      pb(x, top + 0.87, z, 7.73, 0.11, 0.13, GRAPH);
    } else if (r < 0.65) {
      const u = x + w / 4, v = z - d / 4;
      add(cyl(0.8, 1.7, 10), mat('#91644c'), u, top + 0.5, v);
      for (const dy of [0.55, 1.91]) add(cyl(0.82, 0.09, 10), mat(GRAPH), u, top + dy, v);
      add(cyl(0.89, 0.46, 10, 0.08), mat('#556168'), u, top + 2.2, v);
      for (const dx of [-0.4, 0.4]) for (const dz of [-0.4, 0.4]) pb(u + dx, top, v + dz, 0.08, 0.5, 0.08, DARK);
    } else if (r < 0.7) pb(x, top, z, w - 1.4, 0.14, d - 1.4, HEDGE);
    else if (r < 0.8) {
      pb(x - w / 4, top, z + d / 4, 0.07, 2.6, 0.07, DARK);
      for (let i = 0; i < 3; i++) pb(x - w / 4, top + 1.8 + i * 0.33, z + d / 4, 1.6 - i * 0.37, 0.06, 0.06, DARK);
    }
  };
  const flat = (x, z, w, h, d, color = pick(FILL)) => { tower(x, 0.3, z, w, h, d, color); roofKit(x, 0.58 + h, z, w, d); };

  // Three courtyard blocks. The street elevations share the window shader's
  // four bays and 1.75 unit storeys so doors and balconies align with windows.
  const perimeter = style => (cx, cz, tall) => {
    const base = 3 + tall * 2.2, hs = Array.from({length: 5}, () => floors(base + rng() * 1.6 - 0.6));
    const walls = pick(FILL);
    const masonry = { station: '#a46c53', garden: '#8fa299', riverside: '#c9baa5' }[style];
    const trim = { station: '#4d6864', garden: '#395f59', riverside: '#8a593d' }[style];

    // Step down towards the Atelier, keeping both easels visible on phones.
    if (style === 'garden') { hs[0] = floors(3); hs[1] = Math.min(hs[1], floors(4)); }
    flat(cx, cz - 5.1, 13.4, hs[0], 3.4, masonry);
    for (const [k, side] of [-1, 1].entries()) flat(cx + side * 5, cz, 3.4, hs[k + 1], 6.8, walls);
    const front = cz + 6.8;
    for (const [k, side] of [-1, 1].entries()) {
      const x = cx + side * 4.3, h = hs[k + 3], door = x - side * 1.8;
      flat(x, cz + 5.1, 4.8, h, 3.4, masonry);
      pb(x, h + 0.18, front, 4.92, 0.14, 0.27, trim);
      pb(door, 0.3, front, 1.12, 1.66, 0.13, trim);
      pb(door, 0.34, front + 0.065, 0.8, 1.26, 0.06, '#37393b');
      put(WARM, door, 1.64, front + 0.075, 0.8, 0.17, 0.05, '#ffdda4');
      pb(door, 1.90, front + 0.18, 1.36, 0.13, 0.51, CLAY2);
      if (style === 'garden') {
        // Stacked loggias. Plant just one end of each run of railings.
        for (let floor = 1; floor < h / 1.75; floor++) {
          const y = 0.30 + floor * 1.75, u = x + side * 0.6;
          pb(u, y, front + 0.23, 3.56, 0.13, 0.61, CLAY2);
          pb(u, y + 0.56, front + 0.49, 3.5, 0.06, 0.08, trim);
          for (let j = -2; j <= 2; j++) pb(u + j * 0.86, y + 0.13, front + 0.49, 0.06, 0.43, 0.06, trim);
          for (const dir of [-1, 1]) pb(u + dir * 1.72, y + 0.56, front + 0.24, 0.06, 0.06, 0.5, trim);
          const pot = u + (floor % 2 ? side : -side) * 1.15;
          pb(pot, y + 0.13, front + 0.36, 1, 0.22, 0.32, '#aa6550');
          pb(pot, y + 0.35, front + 0.36, 0.92, 0.25, 0.31, HEDGE);
        }
      } else if (style === 'station') {
        for (const dx of [-2.32, 2.32]) pb(x + dx, 0.3, front, 0.17, h - 0.12, 0.21, CLAY2);
        for (const y of [2.05, h - 1.45]) pb(x, y, front, 4.85, 0.12, 0.35, CLAY2);
        for (let j = -4; j <= 4; j++) pb(x + j * 0.54, h + 0.05, front, 0.18, 0.24, 0.32, CLAY2);
      } else {
        for (let j = -1; j <= 2; j++) pb(x + j * 1.2, 0.3, front, 0.13, h - 0.12, 0.32, trim);
        for (let j = 1; j < h / 1.75; j++) pb(x, 0.3 + j * 1.75, front + 0.14, 4.98, 0.14, 0.46, trim);
      }
    }
    if (style === 'station') {
      // A real opening through to the courtyard beside the station.
      const gate = new THREE.Shape();
      gate.moveTo(-1.9, 0); gate.lineTo(-1.44, 0); gate.absarc(0, 0, 1.44, Math.PI, 0, true);
      gate.lineTo(1.9, 0); gate.lineTo(1.9, 1.86); gate.lineTo(-1.9, 1.86); gate.closePath();
      add(new THREE.ExtrudeGeometry(gate, { depth: 0.76, bevelEnabled: false, curveSegments: 8 }), mat(CLAY2), cx, 1.95, front - 0.7);
      for (const dx of [-1.67, 1.67]) {
        pb(cx + dx, 0.3, front - 0.32, 0.46, 1.65, 0.76, CLAY2);
        pb(cx + dx, 1.84, front - 0.32, 0.63, 0.18, 0.91, trim);
      }
      pb(cx, 3.81, front - 0.32, 3.85, 0.15, 1, trim);
      pb(cx, 3.31, front + 0.07, 0.37, 0.49, 0.17, masonry);
    } else if (style === 'riverside') {
      // Photovoltaic panels on the long western roof.
      const top = 0.58 + hs[1];
      pb(cx - 5, top, cz, 2.7, 0.17, 5.54, STEEL);
      for (const dx of [-0.65, 0.65]) for (let i = -2; i <= 2; i++) {
        pb(cx - 5 + dx, top + 0.17, cz + i * 1.07, 1.24, 0.075, 1.01, '#384f64');
      }
    }
    pb(cx, 0.3, cz + 0.4, 6.2, 0.1, 6.4, PARK);
    tree(cx - 1.4, cz - 0.6, 1.1); tree(cx + 1.5, cz + 1.4, 0.9); tree(cx - 1.9, cz + 2.6, 0.8);
    pb(cx, 0.3, cz + 5.1, 2.6, 0.06, 3.4, '#d6cdbc');
    pb(cx, 0.4, cz + 0.4, 1.22, 0.035, 6.4, '#d6cdbc');
    for (let j = 0; j < 9; j++) {
      const xx = cx - 3 + j * 0.75, yy = 4 + Math.pow((j - 4) / 4, 2) * 0.5;
      put(WARM, xx, yy, cz + 0.4, 0.11, 0.13, 0.11, '#ffffff');
      pb(xx, yy + 0.13, cz + 0.4, 0.77, 0.025, 0.025, DARK);
    }
  };
  // Two rows of houses with gardens between them. The old town gets gables
  // and flower boxes, the waterfront brick stoops and the south row bay windows.
  const stoops = [];
  const terraces = (cx, cz) => {
    const gables = cz === 18, bays = cz === 36;
    const street = gables ? ['#cd9371','#e0ce9d','#b07552','#d7af97','#c2b9a2']
      : bays ? ['#bea18d','#ddd1be','#ada89e','#e7cdaa'] : ['#a3634b','#b07c63','#986552','#ac7059'];
    for (const side of [-1, 1]) {
      let x = cx - 6.6;
      while (x < cx + 6.2) {
        const w = 2.3 + rng() * 0.9, h = floors(2 + (rng() < 0.3 ? 1 : 0)) - rng() * 0.5, c = pick(street);
        if (x + w > cx + 6.7) break;
        const setback = x === cx - 6.6 && tramLine.bendsAt(cx, cz, -1, side) ? 0.68 : 0;
        wb(x + (w + setback) / 2, 0.3, cz + side * 4.6, w - 0.12 - setback, h, 4, c);
        const mx = x + w / 2, front = cz + side * 6.65, top = 0.3 + h;
        const roofFinish = pick(gables ? ROOF : ['#655f5c', '#786960', '#60646a', '#746e68']);
        pb(mx, top, cz + side * 4.6, w, 0.15, 4.19, CLAY2);
        if (gables || bays) {
          roof(mx, top + 0.15, cz + side * 4.6, w, gables ? 1.58 : 1.2, 4.25, roofFinish, bays);
          if (gables) {
            pb(mx, top + 0.18, front + side * 0.10, 0.55, 0.76, 0.08, GLASS);
            pb(mx, top + 0.16, front + side * 0.14, 0.78, 0.09, 0.17, CLAY);
          } else {
            pb(mx, top + 0.15, front - side * 0.51, 0.97, 0.81, 0.91, c);
            pb(mx, top + 0.28, front - side * 0.024, 0.68, 0.58, 0.10, GLASS);
            roof(mx, top + 0.96, front - side * 0.52, 1.1, 0.47, 1.12, roofFinish, false);
          }
        } else pb(mx, top + 0.15, cz + side * 4.6, w, 0.13, 4.2, roofFinish);
        if(side===1) stoops.push([x+w/2,front,era]);
        for(let step=0;step<3;step++) pb(x+w/2,0.3+step*0.14,front-side*step*0.18,0.85,0.14,0.6-step*0.12,'#8b6958');
        pb(x+w/2,0.7,front-side*0.08,0.65,1.1,0.1,DARK);
        if (gables || bays) {
          const color = pick([PLUM, '#3c7168', '#91523f']);
          pb(mx, 1.86, front, 1.27, 0.10, 0.58, color);
          if (gables) {
            for (const dir of [-1, 1]) {
              const fx = mx + dir * 0.62;
              pb(fx, 2.32, front, 0.78, 0.18, 0.30, color);
              for (let b = -1; b <= 1; b++) pb(fx + b * 0.23, 2.5, front, 0.18, 0.14, 0.15, b ? HEDGE : ROSE);
            }
          } else {
            pb(mx, 2.09, front, 1.64, 1.03, 0.34, CLAY2);
            for (const j of [-1, 0, 1]) pb(mx + j * 0.5, 2.24, front + side * 0.18, 0.43, 0.77, 0.04, GLASS);
            pb(mx, 3.11, front, 1.82, 0.10, 0.44, roofFinish);
          }
        } else {
          // Only fit landings where there is an actual storey to escape from.
          const levels = h > 4 ? [2.1, 3.85] : [2.1];
          for (const level of levels) {
            pb(mx,level,front,1.55,0.08,0.48,DARK);
            pb(mx,level+0.55,front+side*0.23,1.55,0.05,0.05,DARK);
            for(const dx of [-0.72,0,0.72]) pb(mx+dx,level,front+side*0.23,0.04,0.6,0.04,DARK);
          }
          const length = levels.at(-1) - 1.4;
          for(const dx of [-0.25,0.25]) pb(mx+dx,1.4,front+side*0.2,0.05,length,0.05,DARK);
          for(let j=0;j<length;j+=0.30) pb(mx,1.4+j,front+side*0.2,0.5,0.04,0.05,DARK);
        }
        if (rng() < 0.6) {
          const chimney = gables || bays ? 1.85 : 1.13;
          pb(mx + 0.6, top + 0.22, cz + side * 4.6 - 0.9, 0.42, chimney, 0.42, CLAY2);
          pb(mx + 0.6, top + 0.22 + chimney, cz + side * 4.6 - 0.9, 0.51, 0.11, 0.51, DARK);
        }
        pb(x + w / 2, 0.3, cz + side * (4.6 - 2.05), 0.6, 1.2, 0.08, pick([DARK, ROSE, '#8f98a3']));
        x += w;
      }
    }
    pb(cx, 0.3, cz, 13.4, 0.1, 4.6, PARK);
    for (let k = 0; k < 6; k++) { pb(cx - 5.6 + k * 2.25, 0.4, cz, 0.12, 0.55, 4.4, HEDGE); if (rng() < 0.6) tree(cx - 4.5 + k * 2.25, cz + (rng() - 0.5) * 2.6, 0.75); }
  };
  // Three shops along the north streets. The shop sign, display and flats above
  // are all fixed to the address. Keep the whole shop within the footway.
  const shop = (cx, cz, tenant) => {
    const { ink, cloth, masonry, door, wings, trade } = tenant;
    // Keep the rear wall back from the curved kerb beside the deli.
    wb(cx, 0.3, cz + 0.08, 13.2, 3.5, 11.84, masonry);
    pb(cx, 3.8, cz - 0.25, 13.55, 0.25, 13, CLAY2);
    pb(cx, 0.30, cz + 6.05, 11.6, 3.45, 0.16, ink);
    const stock = ['#e7af52', '#d66944', '#e3d1a2', '#659e85', '#734449'];
    for (let k = -2; k <= 2; k++) {
      const x = cx + k * 2.26;
      if (k === door) {
        pb(x, 0.3, cz + 6.16, 1.65, 2.1, 0.08, '#51362d');
        pb(x, 1.02, cz + 6.22, 1.28, 1.2, 0.07, GLASS);
        pb(x + 0.57, 0.93, cz + 6.29, 0.07, 0.54, 0.07, '#edb252');
        pb(x, 0.3, cz + 6.38, 1.87, 0.1, 0.47, CLAY2);
        continue;
      }
      put(WARM, x, 0.72, cz + 6.14, 2.03, 1.66, 0.04, '#ffdea3');
      pb(x, 0.63, cz + 6.21, 2.1, 0.11, 0.29, CLAY2);
      if (trade === 'books') {
        for (let row = 0; row < 2; row++) {
          const y = 0.8 + row * 0.57;
          pb(x, y, cz + 6.22, 2.03, 0.065, 0.11, ink);
          for (let n = 0; n < 8; n++) pb(x - 0.84 + n * 0.24, y + 0.06, cz + 6.23, 0.19, 0.23 + hash(n, k + row) * 0.24, 0.13, stock[(n + row + k + 5) % 5]);
        }
      } else {
        pb(x, 0.92, cz + 6.22, 1.96, 0.08, 0.18, '#7b5136');
        if (trade === 'deli') for (let n = -2; n <= 2; n++) {
          const height = 0.22 + hash(k,n) * 0.35;
          pb(x + n * 0.35, 1, cz + 6.23, 0.28, height, 0.19, stock[n + 2]);
          pb(x + n * 0.35, 1 + height, cz + 6.23, 0.3, 0.052, 0.2, CLAY2);
        } else for (const n of [-1, 1]) {
          const cx = x + n * 0.51;
          add(cyl(0.13, 0.28, 8, 0.19), mat(CLAY), cx, 1, cz + 6.29);
          pb(cx + 0.2, 1.07, cz + 6.29, 0.13, 0.14, 0.08, CLAY);
          put(WARM, cx, 1.84, cz + 6.25, 0.31, 0.24, 0.24, '#ffe1a3');
          pb(cx, 2.08, cz + 6.25, 0.05, 0.32, 0.05, ink);
        }
        pb(x, 0.7, cz + 6.32, 0.08, 1.68, 0.09, ink);
      }
    }
    const sign = canvasTex(768, 128, g => paintFascia(g, tenant));
    plate(sign, 6.6, 1.1, cx, 3.13, cz + 6.18, 0, null, 0.68);
    for (let k = -8; k <= 8; k++) {
      const color = k % 2 && trade !== 'books' ? '#fff1cd' : cloth;
      pb(cx + k * 0.68, 2.38, cz + 6.54, 0.68, 0.13, 0.92, color);
      pb(cx + k * 0.68, 2.20, cz + 6.98, 0.68, 0.22, 0.08, color);
    }
    for (const [k, [dx, dz, w, d, storeys]] of wings.entries()) {
      const x = cx + dx, z = cz + dz, h = floors(storeys), top = 4.33 + h;
      tower(x, 4.05, z, w, h, d, k === 1 ? '#c3ada0' : masonry);
      if (trade === 'books') {
        roof(x, top, z, w + 0.30, 2.04, d + 0.30, '#605d65', false);
        pb(x, top + 1.98, z, 0.17, 0.13, d + 0.3, '#4e4b54');
        pb(x + 1.2, top + 0.52, z - 1.4, 0.65, 1.92, 0.67, masonry);
      } else if (trade === 'deli' && k < 2) {
        tower(x, top, z, w - 1.7, floors(2), d - 1.7, masonry);
        pb(x, top + 3.78, z, w - 2.35, 0.21, d - 2.35, HEDGE);
        for (const side of [-1, 1]) pb(x + side * (w * 0.5 - 0.3), 4.05, z + d / 2, 0.25, h, 0.26, CLAY2);
      } else roofKit(x, top, z, w, d);
    }
    if (trade === 'cafe') {
      // Rooftop café with three canvas parasols facing the Atelier.
      pb(cx, 4.05, cz + 3.7, 11.9, 0.1, 4.7, '#ac7657');
      for (const dx of [-4, 0, 4]) {
        const x = cx + dx;
        pb(x, 4.15, cz + 3.5, 0.08, 2.0, 0.08, DARK);
        add(cyl(1.33, 0.53, 8, 0.08), mat(dx ? cloth : CLAY), x, 5.85, cz + 3.5);
        pb(x, 4.7, cz + 3.5, 1.12, 0.08, 1.12, CLAY);
        for (const side of [-1, 1]) pb(x + side * 0.97, 4.15, cz + 3.5, 0.44, 0.37, 0.64, ink);
      }
      pb(cx, 4.05, cz + 6.02, 12.3, 0.62, 0.34, HEDGE);
    } else {
      pb(cx + 3.4, 4.05, cz + 3.65, 4.9, 0.14, 4.35, HEDGE);
      for (const [dx, dz] of [[2.3, 2.4], [4.6, 4.6], [3.2, 4.9]]) bush(cx + dx, cz + dz, 0.8, 4.19);
      bench(cx + 4.9, cz + 3.0, -Math.PI/2, 4.19);
    }
  };
  // Allotments between the park and the signal box. Keep the low cold frames on
  // the tram side so the visitor can see the switch and both ends of the loop.
  const allotments = (cx, cz) => {
    const board = '#886445', frame = '#4d7464';
    pb(cx, 0.30, cz, 13.45, 0.06, 13.45, PARK);
    for (const x of [cx - 1.8, cx + 3.3]) pb(x, 0.36, cz, 1, 0.035, 13.4, '#cebca2');
    pb(cx, 0.36, cz, 13.4, 0.035, 1.15, '#cebca2');
    // Two glasshouses with crested ridges and an end door.
    for (const z of [cz - 3.52, cz + 3.52]) {
      const x = cx - 4.5;
      pb(x, 0.36, z, 3.44, 0.56, 5.25, board);
      pb(x, 0.92, z, 3.4, 1.35, 5.2, '#7baba8');
      roof(x, 2.27, z, 3.52, 1.28, 5.31, '#91c0bf');
      for (let k = -2; k <= 2; k++) for (const side of [-1, 1]) {
        pb(x + side * 1.72, 0.86, z + k * 1.26, 0.1, 1.52, 0.09, frame);
        add(new THREE.BoxGeometry(2.17, 0.09, 0.09).rotateZ(-side * 0.63), mat(frame), x + side * 0.88, 2.92, z + k * 1.26);
      }
      pb(x, 3.52, z, 0.13, 0.1, 5.43, frame);
      pb(x, 0.36, z + 2.64, 1.1, 1.85, 0.11, frame);
      put(WARM, x, 1.06, z + 2.71, 0.76, 0.92, 0.04, '#ffdc9b');
    }
    for (let k = 0; k < 6; k++) {
      const z = cz + (k < 3 ? -5.3 : 1.5) + (k % 3) * 1.91;
      pb(cx + 0.76, 0.36, z, 3.36, 0.24, 1.44, board);
      pb(cx + 0.76, 0.60, z, 3.18, 0.035, 1.27, '#553c2a');
      for (let b = 0; b < 5; b++) {
        const x = cx - 0.5 + b * 0.63;
        bush(x, z, 0.46, 0.62);
        pb(x, 0.80, z + 0.14, 0.19, 0.22, 0.26, ['#bd4937', '#ffbc45', '#d2b1d0'][k % 3]);
      }
    }
    for (let i = 0; i < 6; i++) tree(cx + 5.15, cz - 5.5 + i * 2.2, 0.70, 0.36);
    bench(cx + 4.4, cz + 1.65, -Math.PI / 2, 0.36);
    bench(cx + 4.4, cz - 1.65, -Math.PI / 2, 0.36);
  };
  // a green square with a sports court and a pavilion
  const court = (cx, cz) => {
    pb(cx, 0.3, cz, 14, 0.08, 14, PARK);
    pb(cx - 1.8, 0.38, cz + 1.6, 8.2, 0.05, 4.8, '#d6a585');
    for (const dz of [-2.25, 2.25]) pb(cx - 1.8, 0.43, cz + 1.6 + dz, 7.8, 0.02, 0.08, '#f7f3ea');
    for (const dx of [-3.9, 0, 3.9]) pb(cx - 1.8 + dx, 0.43, cz + 1.6, 0.08, 0.02, 4.5, '#f7f3ea');
    for (const side of [-1, 1]) {
      const x = cx - 1.8 + side * 4.1;
      pb(x, 0.38, cz + 1.6, 0.09, 1.88, 0.09, DARK);
      pb(x - side * 0.13, 2.14, cz + 1.6, 0.28, 0.09, 0.09, DARK);
      pb(x - side * 0.29, 1.83, cz + 1.6, 0.08, 0.66, 0.98, CLAY);
      const hoop = new THREE.TorusGeometry(0.17, 0.035, 5, 12).rotateX(Math.PI / 2);
      add(hoop, mat('#bf4333'), x - side * 0.51, 1.99, cz + 1.6);
      add(cyl(0.11, 0.24, 8, 0.16), mat('#e1d7bc'), x - side * 0.51, 1.74, cz + 1.6);
    }
    add(new THREE.TorusGeometry(0.74, 0.033, 5, 24).rotateX(Math.PI / 2), mat(CLAY), cx - 1.8, 0.445, cz + 1.6);
    wb(cx + 4.2, 0.3, cz - 4.2, 4.2, 2.8, 3.2, CLAY3); roof(cx + 4.2, 3.1, cz - 4.2, 4.6, 1.3, 3.6, ROOF[0]);
    pb(cx - 1.6, 0.38, cz - 3.4, 6.4, 0.04, 0.9, '#d6cdbc'); pb(cx + 4.2, 0.38, cz + 1.4, 0.9, 0.04, 8, '#d6cdbc');
    for (const [dx, dz, s] of [[-6, -6, 1.2], [-3.4, -5.6, 1], [-0.6, -6, 1.1], [-6, -2.6, 0.9], [6, 5.8, 1.1], [5.6, 2.2, 0.9], [-6.2, 6, 1], [1.6, 5.8, 0.8]]) tree(cx + dx, cz + dz, s);
    for (const dx of [-4, -1.2, 1.6]) bench(cx + dx, cz - 2.6, 0, 0.38);
  };
  // Street doors replace an entire ground floor window. The blocks on either
  // side of the lane face out towards their respective streets.
  const streetDoor = (x, z, w, side, color) => {
    const bays = Math.max(1, Math.round(w / 1.3)), bay = w / bays;
    const u = x + (bays % 2 ? 0 : -bay / 2);
    pb(u, 0.3, z, bay, 1.72, 0.11, color);
    pb(u, 0.33, z + side * 0.065, 0.86, 1.33, 0.065, '#3f4446');
    pb(u, 0.48, z + side * 0.11, 0.6, 0.43, 0.05, color);
    put(WARM, u, 1.03, z + side * 0.11, 0.58, 0.49, 0.04, '#ffecb7');
    pb(u, 1.89, z + side * 0.22, bay + 0.34, 0.14, 0.51, color);
    pb(u, 0.3, z + side * 0.18, bay + 0.12, 0.08, 0.44, CLAY2);
  };
  // loose lots: flat blocks, a pitched hall, a pocket park or a car park
  const mixed = (cx, cz, tall) => {
    const nx = rng() < 0.5 ? 2 : 3, nz = 2, sx = 13.6 / nx, sz = 13.6 / nz; let parked = false;
    for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) {
      const x = cx - 6.8 + sx * (a + 0.5), z = cz - 6.8 + sz * (b + 0.5), r = rng();
      if (r < 0.14) { pb(x, 0.3, z, sx - 0.8, 0.08, sz - 0.8, PARK); tree(x - 1, z - 0.6, 1.1); tree(x + 1.2, z + 0.8); tree(x + 0.2, z - 1.8, 0.8); continue; }
      if (!parked && r < 0.42 && b === 1) {
        parked = true;
        pb(x, 0.3, z, sx - 0.6, 0.04, sz - 0.6, '#aba79f');
        const spaces = Math.floor((sx - 1) / 1.15), left = x - spaces * 1.15 / 2;
        for (let k = 0; k <= spaces; k++) for (const row of [-1.83, 1.83]) {
          const u = left + k * 1.15;
          pb(u, 0.34, z + row, 0.048, 0.017, 2.21, CLAY);
          if (k < spaces && rng() < 0.7) car(u + 0.575, z + row, false, pick(CARS));
        }
        continue;
      }
      const w = sx - 0.9 - rng() * 1.1, d = sz - 0.9 - rng() * 1.1, h = floors((2.2 + rng() * rng() * 8) * tall);
      const side = b ? 1 : -1;
      if (h < 6.5 && rng() < 0.55) {
        wb(x, 0.3, z, w, h, d, pick(FILL));
        roof(x, 0.3 + h, z, w + 0.3, 1.6, d + 0.3, pick(ROOF));
        pb(x - w * 0.23, h + 0.3, z - side * d * 0.21, 0.42, 1.69, 0.48, CLAY2);
        pb(x - w * 0.23, h + 1.99, z - side * d * 0.21, 0.55, 0.12, 0.61, DARK);
      } else {
        flat(x, z, w, h, d);
        pb(x, 2.03, z, w + 0.17, 0.14, d + 0.17, CLAY2);
      }
      streetDoor(x, z + side * d / 2, w, side, [PLUM, '#38685b', '#a76240'][a]);
    }
  };
  const BLOCKS = {
    '-9,-36': allotments, '-9,-18': perimeter('riverside'),
    '-27,0': terraces, '27,0': perimeter('garden'),
    '-27,18': terraces, '9,18': court, '-45,36': terraces, '27,36': perimeter('station')
  };

  /* ---------- ground ---------- */
  const tramLine = createTramLine(SITES.prediction);
  pb(0, -5, 0, 118, 4.9, 100, PLINTH); pb(0, -0.1, 0, 118, 0.1, 100, ROAD);
  // brass plate on the front of the plinth
  plate(textTex('Mykyta Fomin', { w: 1024, h: 96, bg: '#b3924f', fg: '#33270f', size: 44 }), 24, 2.25, 0, -2.5, 50.06, 0, null, 0.5);
  // Incoming roads cross the outer footway before reaching the tram line.
  const border = (begin, end, fixed, roads, vertical = false) => {
    let from = begin;
    for (const to of [...roads.map(x => x - 1.7), end]) {
      const mid = (from + to) / 2, span = to - from;
      if (vertical) pb(fixed, 0, mid, 3.3, 0.3, span, PAVE);
      else pb(mid, 0, fixed, span, 0.3, 3.3, PAVE);
      from = to + 3.4;
    }
  };
  border(-36.5, 59, -48.35, [-18]);
  border(-59, 59, 48.35, [0, 36]);
  border(-46.7, 46.7, 57.35, [-27, -9], true);
  border(15.7, 46.7, -57.35, [], true);
  // ordinary blocks go up outwards from the old town, a few each year
  const blockYear = (cx, cz) => clamp(Math.round(Y0 + (Math.hypot(cx + 45, cz - 18) - 26) / 7.5), Y0, YN - 1);
  const BX = i => (i - 2.5) * 18, BZ = j => (j - 2) * 18;
  const siteAt = {};
  for (const [id, s] of Object.entries(SITES)) siteAt[`${s.x},${s.z}`] = id;
  const isLake = (i, j) => i === 0 && j <= 2;
  const plots = [];
  const water = add(new THREE.BoxGeometry(20.5, 0.12, 56.2), mat(WATER, { roughness: 0.12, metalness: 0.3, kind: 'WATER' }), -46.9, 0.02, -20.1); // south shore ends at z=8, clear of the returning track at z=9
  water.castShadow = false;
  pb(-36.75, 0, -19.7, 0.5, 0.42, 57, '#b9b3a6'); // quay wall
  pb(-35.35, 0, -19.7, 2.3, 0.1, 57, PARK);       // the embankment is a lawn
  // an island with a few trees, reeds along the quay
  add(cyl(2.9, 0.34, 20, 2.3), mat(PARK), -51, 0.06, 1.5); tree(-51.6, 1.1, 1.2, 0.36); tree(-50, 2.4, 0.9, 0.36); tree(-50.4, 0.2, 0.7, 0.36); bush(-52.4, 2.6, 0.7, 0.36); bush(-49.4, 0.9, 0.55, 0.36);
  for (let k = 0; k < 15; k++) if (hash(k, 3) > 0.3) bush(-37.4 - hash(k, 1) * 0.5, -46 + k * 3.7 + hash(k, 2), 0.4 + hash(k, 5) * 0.3, 0.02);
  for (let i = 0; i < 6; i++) for (let j = 0; j < 5; j++) {
    if (isLake(i, j)) continue;
    const cx = BX(i), cz = BZ(j), id = siteAt[`${cx},${cz}`];
    const park = i === 1 && j === 0;
    plots.push([cx, cz, id ? BORN[id] - Y0 : blockYear(cx, cz) - Y0]);
    if (id === 'prediction') {
      // The passing loop is flush with the road. Only the two platforms are raised.
      pb(cx - 6.78, 0, cz, 1.04, 0.30, 14.6, PAVE, id);
      pb(cx - 0.69, 0, cz, 2.08, 0.30, 12.44, PAVE, id);
      pb(cx + 3.82, 0, cz, 6.96, 0.30, 14.6, PAVE, id);
      pb(cx - 4.80, 0, cz, 2.90, 0.009, 9.0, '#82786b', id);
    } else {
      const kerb = tramLine.outline(cx, cz);
      if (kerb.length === 4) pb(cx, 0, cz, 14.6, 0.3, 14.6, PAVE, id);
      else {
        const shape = new THREE.Shape(kerb.map(([x, z]) => new THREE.Vector2(x - cx, cz - z)));
        const paving = new THREE.ExtrudeGeometry(shape, { depth: 0.30, bevelEnabled: false });
        add(paving.rotateX(-Math.PI / 2), mat(PAVE), cx, 0, cz, id);
      }
    }
    if (park) pb(cx, 0.3, cz, 13.4, 0.06, 13.4, PARK);
    for (const side of [-1, 1]) {
      const at = tramLine.bendsAt(cx, cz, side, -side) ? 4.2 : 6.9;
      lamp(cx + side * at, cz - side * 6.9, side < 0 ? -Math.PI / 4 : Math.PI * 0.75);
    }
    if (id) continue;
    era = blockYear(cx, cz) - Y0;
    if (park) {
      // Keep trunks and flowers out of the pond, the path and the subway stair.
      for (const [x,z] of [[-5,-5],[-3.4,-3.6],[-1,-5.7],[3.1,-5.7],[5,-4],[5.3,-1.7],[-5.3,-1.5],[-5.5,2.4],[-5.2,5.6],[-0.4,5.2],[3.6,4],[5.6,5.4]]) tree(cx+x,cz+z,1.05+0.22*hash(x,z),0.36);
      // a round pond, two paths and flower beds
      add(cyl(2.1, 0.1, 28), mat('#b9b3a6'), cx + 1, 0.34, cz + 0.5); add(cyl(1.8, 0.1, 28), mat(WATER, { roughness: 0.12, metalness: 0.3, kind: 'WATER' }), cx + 1, 0.37, cz + 0.5).castShadow = false;
      add(new THREE.RingGeometry(2.12,2.73,32).rotateX(-Math.PI/2), mat('#d8ccb4'), cx+1, 0.392, cz+0.5).castShadow = false;
      for (const dir of [-1, 1]) {
        const w = 6.7 - dir - 2.14, d = 6.7 - dir * 0.5 - 2.14;
        pb(cx + 1 + dir * (2.14 + w/2), 0.36, cz + 0.5, w, 0.03, 1, '#d8ccb4');
        pb(cx + 1, 0.36, cz + 0.5 + dir * (2.14 + d/2), 1, 0.03, d, '#d8ccb4');
      }
      for (let k = 0; k < 56; k++) {
        const x = -6.2 + hash(k, 7) * 12.4, z = -6.2 + hash(k, 9) * 12.4;
        if (Math.hypot(x - 1, z - 0.5) < 3 || Math.abs(x-1)<0.6 || Math.abs(z-0.5)<0.6 || (x<-1 && z>2.4)) continue;
        pb(cx + x, 0.36, cz + z, 0.16, 0.16, 0.16, ['#eadfae', '#e9819c', '#ffffff', '#d95f4a'][k % 4]);
      }
      for (const [dx, dz] of [[-2.6, 1.6], [4.4, 1.6], [2.1, -3.4]]) bench(cx + dx, cz + dz, 0, 0.36);
      era = 0; continue;
    }
    // ordinary blocks: kept low in front of the default camera, a skyline behind
    const tall = clamp(0.55 + (cx * 0.58 - cz * 0.81) / 60, 0.42, 1.5);
    const address = `${cx},${cz}`;
    if (SHOPS[address]) shop(cx, cz, SHOPS[address]);
    else (BLOCKS[address] || mixed)(cx, cz, tall);
    era = 0;
  }
  // Pocket-park subway stairwell: scenery, not a new résumé stop.
  era=0;
  pb(-30,0.37,-32,2.6,0.03,2.5,DARK);
  for(const x of [-31.3,-28.7]) {
    pb(x,0.4,-32,0.06,0.65,2.5,'#38564b');
    pb(x,0.4,-30.8,0.09,1.7,0.09,'#38564b');
    add(new THREE.SphereGeometry(0.19,8,6),glow('#b9e6b7',1.7),x,2.1,-30.8);
  }
  for(let j=0;j<5;j++) pb(-30,0.39,-31+j*0.35,2.4,0.025,0.07,CLAY2);
  // Sparse steam, one point draw; frozen by reduced motion and omitted at tier 3.
  const steamGeo=new THREE.BufferGeometry();
  steamGeo.setAttribute('position',new THREE.Float32BufferAttribute(Array.from({length:18},(_,i)=>[i<9?-17.1:35.1,(i%9)*0.22,i<9?31:-12]).flat(),3));
  const steamMat=new THREE.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{time:U.time},
    vertexShader:`uniform float time;void main(){vec3 p=position;float age=mod(p.y+time*0.32,2.0);p.y=0.3+age;p.x+=sin(age*2.0+position.y)*0.18;vec4 v=modelViewMatrix*vec4(p,1.0);gl_Position=projectionMatrix*v;gl_PointSize=clamp(85.0/-v.z,1.0,10.0)*(1.0+age);}`,
    fragmentShader:`void main(){float a=1.0-smoothstep(0.05,0.5,length(gl_PointCoord-0.5));gl_FragColor=vec4(0.7,0.75,0.8,a*0.12);}`});
  const steam=live(noPick(new THREE.Points(steamGeo,steamMat)));scene.add(steam);
  // Trim the lowest folds above eye level on the narrow quayside path.
  for (let k = 0; k < 9; k++) {
    tree(-35.1, -44 + k * 6.2, 0.9, 0.1, 1.05);
    if (k < 8) bench(-34.9, -40.9 + k * 6.2, -Math.PI / 2, 0.1);
  }
  // Timber landings break up the straight quay. Leave the house's walkway and
  // the tram return free, and keep the gangways aligned with the existing lawn.
  for (const z of [-37, -4]) {
    const timber = '#97745a', iron = '#405250';
    pb(-39.2, 0.26, z, 4.95, 0.17, 2.8, timber);
    pb(-37.1, 0.43, z, 0.75, 0.1, 1.3, timber);
    for (let k = 0; k < 9; k++) pb(-41.5 + k * 0.54, 0.43, z, 0.035, 0.013, 2.78, '#725947');
    for (const x of [-41.2, -38.4]) for (const dz of [-1.24, 1.24]) {
      pb(x, -0.25, z + dz, 0.27, 1.3, 0.27, timber);
      pb(x, 1.05, z + dz, 0.31, 0.08, 0.31, iron);
    }
    for (const dz of [-1.24, 1.24]) pb(-39.8, 0.9, z + dz, 3, 0.07, 0.07, iron);
    lamp(-35.6, z + 1.3, -Math.PI / 2, 0.1);
  }
  // lane dashes and zebra crossings; tram streets carry rails instead
  {
    const MARK = '#eeeeea', XS = [-36, -18, 0, 18, 36], ZS = [-27, -9, 9, 27];
    const wet = (x, z) => x < -37 && z < 8.5;
    // The tram runs in one lane, so its streets keep their centre line and crossings too.
    for (const z of ZS) for (let x = -52; x <= 52; x += 3) if (Math.abs(((x + 54) % 18) - 9) < 6.6 && !wet(x, z)) pb(x, 0, z, 1.3, 0.025, 0.14, MARK);
    for (const x of XS) for (let z = -43; z <= 43; z += 3) if (Math.abs(((z + 45) % 18) - 9) < 6.6 && !wet(x - 1, z)) pb(x, 0, z, 0.14, 0.025, 1.3, MARK);
    for (const x of XS) for (const z of ZS) for (const side of [-1, 1]) {
      if (!wet(x + side * 3, z)) for (let k = -2; k <= 2; k++) pb(x + side * 2.45, 0, z + k * 0.6, 1.1, 0.025, 0.3, MARK);
    }
  }

  /* ---------- animated parts register here ---------- */
  const tick = [];
  const mechanisms = {}, mechanismState = {};
  let mechanismHover = null;
  const paperSound = new PaperSound({ volume: 0.45 });
  canvas.addEventListener('pointerdown', () => { try { paperSound.unlock(); } catch {} }, { passive: true });
  const operable = (mesh,id,action) => {
    live(mesh); mesh.userData.mechanism=id;
    (mechanisms[id] ||= []).push(mesh); mechanismState[id]=0;
    mesh.userData.activate=()=>{mechanismState[id]++;action(mechanismState[id],mesh);api.onMechanism?.(id);
      // a soft, low paper flap, one per gesture (papercraft sound rules: quiet, dull, sparse, never ambient)
      paperSound.flap({ size: 0.45, up: mechanismState[id] % 2 === 1, key: id });};
    return mesh;
  };


  let plazaDisplay, updatePlazaScreen, syncPlazaControl, resetPlazaPlayback, disposePlazaFilm;
  const plazaScreenSize = 6.7;
  /* ---------- 01 Main Square: profile ---------- */
  // The square, media hall, terraces and kiosk come from detail-about.glb; here are the screen, fountain and planting.
  {
    const { x, z } = SITES.about, id = 'about'; since(id);
    const film = document.createElement('video');
    film.muted = true;
    film.playsInline = true;
    film.loop = true;
    film.preload = 'auto';
    const poster = new THREE.TextureLoader().load(new URL('../media/portfolio-poster.jpg', import.meta.url).href);
    poster.colorSpace = THREE.SRGBColorSpace;
    const screen = new THREE.MeshBasicMaterial({ map: poster, toneMapped: false, fog: false });
    const videoTexture = new THREE.VideoTexture(film);
    videoTexture.colorSpace = THREE.SRGBColorSpace;
    film.addEventListener('loadeddata', () => { screen.map = videoTexture; screen.needsUpdate = true; });
    film.addEventListener('error', () => { screen.map = poster; screen.needsUpdate = true; });
    // The film loops on the square all the time. A visitor's pause, a hidden tab, the page view,
    // reduced motion or Save-Data stop it; the screen itself toggles it.
    let manual = null;
    const cityDescription = canvas.getAttribute('aria-label');
    syncPlazaControl = () => {
      if (journey) return;
      const action = film.paused || film.error ? 'Play plaza film' : 'Pause plaza film';
      canvas.setAttribute('role', active === id ? 'button' : 'img');
      canvas.setAttribute('aria-label', active === id ? action : cityDescription);
      if (mechanismHover === plazaDisplay) canvas.title = action;
      else canvas.removeAttribute('title');
    };
    updatePlazaScreen = () => {
      syncPlazaControl();
      if (paused || document.hidden || !(manual ?? (!reduced && !navigator.connection?.saveData))) {
        film.pause();
        return;
      }
      if (!film.hasAttribute('src')) film.src = new URL('../media/portfolio-loop.mp4', import.meta.url).href;
      if (film.paused) film.play().catch(() => {});
    };
    plazaDisplay = add(new THREE.PlaneGeometry(plazaScreenSize, plazaScreenSize), screen, x, 7.3, z - 2.97, id);
    plazaDisplay.castShadow = false;
    resetPlazaPlayback = () => { manual = null; updatePlazaScreen(); };
    disposePlazaFilm = () => {
      film.pause();
      film.removeAttribute('src');
      film.load();
      poster.dispose();
      videoTexture.dispose();
      screen.dispose();
    };
    for (const event of ['play', 'pause', 'error']) film.addEventListener(event, syncPlazaControl);
    operable(plazaDisplay, id, () => { manual = film.paused; updatePlazaScreen(); });
    canvas.addEventListener('keydown', e => {
      if (active !== id || !['Enter', ' '].includes(e.key)) return;
      e.preventDefault();
      if (!e.repeat) plazaDisplay.userData.activate();
    });
    // Assistive technology can activate the focused canvas without sending pointer events.
    canvas.addEventListener('click', e => { if (active === id && e.detail === 0) plazaDisplay.userData.activate(); });
    // A round fountain on the cross of the paving. Picking it sends the jets up.
    const fz = z + 1.2;
    const waterSurface = new THREE.CylinderGeometry(1.54, 1.54, 0.05, 24);
    add(waterSurface, mat('#42aebb', { roughness: 0.12, metalness: 0.3, kind: 'WATER' }), x, 0.91, fz, id).castShadow = false;
    const spray = new THREE.MeshStandardMaterial({ color: '#daf8ff', roughness: 0.15, transparent: true, opacity: 0.83, emissive: '#5faac1', emissiveIntensity: 0.55 });
    const jets = [];
    // Scale a parabola about the waterline so both ends always meet the pool.
    const arc = new THREE.CatmullRomCurve3(Array.from({ length: 11 }, (_, i) => {
      const u = i/10;
      return new THREE.Vector3(0, 4 * u * (1-u), 1.38 - u * 0.98);
    }));
    const arcJet = new THREE.TubeGeometry(arc, 12, 0.038, 5);
    for (let k = 0; k < 7; k++) {
      const jet = noPick(live(add(k ? arcJet : cyl(0.075, 1, 6, 0.03), spray, x, k ? 0.93 : 1.95, fz, id)));
      jet.rotation.y = k * Math.PI / 3; jet.castShadow = false; jets.push(jet);
    }
    const basin = operable(hitBox(3.6, 1.38, 3.6, x, 0.35, fz, id), id, () => { burst = U.time.value; held = !held; spout(U.time.value); });
    basin.castShadow = basin.receiveShadow = false;
    let burst = -99, held = false;
    const spout = now => {
      const b = reduced ? (held ? 1 : 0) : clamp(1 - (now - burst) / 4, 0, 1);
      jets.forEach((j, k) => {
        const pulse = reduced ? 0 : Math.sin(now * 3.1 + k * 1.7) * 0.08;
        j.scale.y = (k ? 0.86 : 0.72) * (1 + pulse) * (1 + b * (k ? 1.65 : 2.55));
      });
    };
    spout(0); tick.push(spout);
    // Two rows of plane trees with benches between them line the square.
    for (const side of [-1, 1]) {
      for (const dz of [-1.9, 1.0, 3.9]) tree(x + side * 5.75, z + dz, 1.05);
      for (const dz of [-0.45, 2.45]) bench(x + side * 5.2, z + dz, -side * Math.PI / 2, 0.35);
    }
  }

  /* ---------- 02 Agent Tower: analytics agent ---------- */
  {
    const { x, z } = SITES.ai, id = 'ai'; since(id);
    entrance(x, z + 4.72, 1.6, id, 0.455);
    tree(x - 5.8, z + 5.8); tree(x + 5.8, z + 5.8); tree(x - 5.8, z - 5.8);
    // The question board above the doors is visible with the whole tower in frame.
    // Ask, check access, answer. Each answer lifts a light up to the crown.
    const STEPS = [['ASK', 'Which invoices are overdue?', '#e3a233'], ['CHECK', 'Only data you may see', '#83b9ed'], ['ANSWER', 'Table and chart ready', '#e6b53a']];
    const terminal = slate(256, 320, (g, w, h, n) => {
      g.fillStyle = '#18211f'; g.fillRect(0, 0, w, h);
      STEPS.forEach(([tag, text, c], k) => {
        const on = n >= 0 && k <= n % 3, y = 30 + k * 96;
        g.fillStyle = on ? c : '#2f3b38'; g.fillRect(18, y, 220, 78);
        g.fillStyle = on ? '#141a18' : c; g.font = `700 32px ${FONT}`; g.textAlign = 'left'; g.textBaseline = 'top'; g.fillText(tag, 30, y + 8);
        g.fillStyle = on ? '#141a18' : '#e9dfca'; g.font = `500 19px ${FONT}`; g.fillText(text, 30, y + 48, 196);
      });
    });
    terminal.show(-1);
    const screen = plate(terminal.tex, 5.8, 7.25, x, 9.1, z + 5.16, 0, id, 0.6);
    const lift = live(noPick(add(new THREE.BoxGeometry(0.46, 0.88, 0.41), glow(GOLD, 2.6, 1.2), x - 3.04, 3, z + 5.28, id))); lift.visible = false; lift.castShadow = false;
    let askedAt = -99;
    operable(screen, id, n => { terminal.show(n - 1); if ((n - 1) % 3 === 2) askedAt = U.time.value; });
    // The light follows the three setbacks before disappearing into the lantern.
    const rise = new THREE.CurvePath();
    const path = [[-3.04,3.8,5.28],[-3.04,15.95,5.28],[-2.2,15.95,3.91],[-2.2,31.25,3.91],[-1.42,31.25,2.85],[-1.42,39.4,2.85],[0,39.4,1.26],[0,42.82,1.26]];
    for (let k = 1; k < path.length; k++) rise.add(new THREE.LineCurve3(...path.slice(k-1,k+1).map(([dx,y,dz]) => new THREE.Vector3(x+dx,y,z+dz))));
    tick.push(t => {
      const u = (t - askedAt) / 2.6;
      lift.visible = !reduced && u >= 0 && u < 1;
      if (lift.visible) rise.getPoint(u, lift.position);
    });
  }

  /* ---------- 03 Signal Box: workflow automation ---------- */
  // A pair of routes for the four workflow stages. The illuminated diagram shows
  // the current stage in green and a change waiting for the tram to pass in amber.
  const routeBoard = [];
  let clearPanel = 0, requestedPanel = 0;
  const showRoute = () => {
    if (tramLine.current === tramLine.requested) clearPanel = requestedPanel;
    routeBoard.forEach(({ panel, textures }, i) => {
      const state = i === clearPanel ? 'clear' : i === requestedPanel ? 'waiting' : 'stop';
      panel.material.map = panel.material.emissiveMap = textures[state];
    });
  };
  {
    const { x, z } = SITES.prediction, id = 'prediction'; since(id);
    const face = -Math.PI / 2;
    const routePanel = (step, label, state, track) => canvasTex(512, 400, g => {
      const selected = state === 'clear', waiting = state === 'waiting';
      g.fillStyle = selected ? '#226554' : waiting ? '#794917' : '#203735'; g.fillRect(0, 0, 512, 400);
      // the track: a line in from the left that the points send on to the signal
      g.lineCap = 'round'; g.lineJoin = 'round';
      for (const k of [1-track, track]) {
        g.strokeStyle = k !== track ? '#607676' : selected ? '#ffcb53' : '#fff1be';
        g.lineWidth = k === track ? 17 : 9;
        g.beginPath(); g.moveTo(36, 156); g.lineTo(138, 156); g.lineTo(216, 156 - k*74); g.lineTo(328, 156 - k*74); g.stroke();
      }
      // Green for the set route, amber for a pending change, red otherwise.
      g.fillStyle = '#141f1e'; g.fillRect(372, 52, 100, 196);
      g.fillStyle = selected ? '#3a2422' : waiting ? '#ffc03a' : '#e2584a'; g.beginPath(); g.arc(422, 104, 30, 0, Math.PI * 2); g.fill();
      g.fillStyle = selected ? '#8fe39a' : '#24382c'; g.beginPath(); g.arc(422, 196, 30, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#f6edd7'; g.font = '700 54px ' + FONT; g.textBaseline = 'middle'; g.textAlign = 'left';
      g.fillText(step, 36, 64);
      g.font = '700 85px ' + FONT; g.fillText(label, 30, 316, 452);
    });
    for (const [i, label] of ['INTAKE', 'CHECK', 'AI DRAFT', 'APPROVE'].entries()) {
      const track = i % 2;
      const textures = {};
      for (const state of ['stop', 'clear', 'waiting']) textures[state] = routePanel(String(i + 1), label, state, track);
      const panel = plate(textures.stop, 2.2, 1.72, x - 1.11, 2.25, z - 3.54 + i * 2.36, face, id, 0.84);
      panel.material.toneMapped = false;
      routeBoard.push({ panel, textures });
      operable(panel, id, () => {
        requestedPanel = i;
        tramLine.request(track);
        updatePoints(U.time.value, true);
      });
    }
    showRoute();
    tree(x + 5.8, z + 1.2); tree(x + 5.9, z - 5.9, 0.9);
  }

  /* ---------- 04 Atelier: image generation and processing ---------- */
  {
    const { x, z } = SITES.images, id = 'images'; since(id);
    // Print centres, yaw and scale on the two easels in scripts/build-images.forma.
    const easels = [[-3.82, 3.4, 3.95, 5, 1], [-0.32, 2.98, 4.55, -26, 0.86]];
    const width = 2.04, height = 2.68;
    // Two public-domain paintings by Vincent van Gogh. See THIRD_PARTY_NOTICES.md.
    const loader = new THREE.TextureLoader();
    const paintings = ['atelier-sunflowers.webp', 'atelier-self-portrait.webp'].map(file => {
      const texture = loader.load(new URL('./textures/' + file, import.meta.url).href, map => {
        const aspect = map.image.width / map.image.height, frameAspect = width / height;
        map.repeat.set(Math.min(1, frameAspect / aspect), Math.min(1, aspect / frameAspect));
        map.offset.set((1 - map.repeat.x) / 2, (1 - map.repeat.y) / 2);
      });
      texture.colorSpace = THREE.SRGBColorSpace;
      return texture;
    });
    const panels = paintings.map((painting, i) => {
      const material = new THREE.MeshBasicMaterial({map: painting, toneMapped: false});
      // The reproductions are paper prints, with warm ink and dimmer colours after dark.
      material.onBeforeCompile = sh => { sh.uniforms.uNight = U.night; sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight;').replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb = (vec3(0.13, 0.095, 0.07) + diffuseColor.rgb * 0.87) * mix(1.0, 0.62, uNight);\n vec2 fq = floor(vMapUv * vec2(420.0, 520.0)); diffuseColor.rgb *= 0.95 + 0.1 * fract(sin(dot(fq, vec2(12.9898, 78.233))) * 43758.5453);'); };
      const [dx, y, dz, yaw, scale] = easels[i];
      const print = add(new THREE.PlaneGeometry(width * scale, height * scale), material, x + dx, y, z + dz, id);
      print.rotation.set(THREE.MathUtils.degToRad(-12), THREE.MathUtils.degToRad(yaw), 0, 'YXZ');
      return print;
    });
    for (const panel of panels) operable(panel, id, n => {
      panels.forEach((frame, i) => { frame.material.map = paintings[(n + i) % paintings.length]; });
    });
    tree(x + 6.35, z - 6.35, 0.85); tree(x - 6.35, z + 2.2, 0.8);
  }

  /* ---------- 05 Lakehouse Works: data platforms ---------- */
  {
    const { x, z } = SITES.data, id = 'data'; since(id);
    entrance(x - 4.8, z + 1, 1.1, id);
    // The intake house, stacks, conveyor and all three tanks are built together in build-data.forma.
    const crate = live(add(new THREE.BoxGeometry(0.6, 0.5, 0.6), glow(BLUE, 1.8, 0.3), x, 1.974, z + 4.6, id));
    tick.push(t => { const u = (t * 0.35) % 1; crate.position.x = x - 1.84 + u * 4.24; crate.scale.setScalar(Math.min(1, u * 8, (1 - u) * 8)); });
    // Picking a tank sends a batch through the medallion layers: bronze raw data, silver cleaned, gold ready to use.
    const levels = [[5.2,-4.4], [6.4,0], [7.6,4.4]];
    const bands = levels.map(([h, dz]) => {
      const strip = live(noPick(add(new THREE.CylinderGeometry(1.945, 1.945, 0.235, 20, 1, true), glow(BLUE, 2.4, 1.1), x + 4.1, 0.39 + h * 0.55, z + dz, id)));
      strip.visible = false; strip.castShadow = false; return strip;
    });
    let batchAt = -99;
    for (const [h, dz] of levels) {
      const tank = new THREE.CylinderGeometry(1.87, 1.87, h + 0.68, 20).translate(0, (h + 0.68) / 2, 0);
      operable(add(tank, hitMat, x + 4.1, 0.3, z + dz, id), id, n => {
        batchAt = U.time.value;
        if (reduced) bands.forEach((b, k) => { b.visible = k <= (n - 1) % levels.length; });
      }).castShadow = false;
    }
    tick.push(t => { const u = t - batchAt; bands.forEach((b, k) => { b.visible = u >= k * 0.8 && u < 4.2; }); });
  }

  /* ---------- 06 TIDK Offices: 2022 to present ---------- */
  {
    const { x, z } = SITES.tidk, id = 'tidk'; since(id);
    entrance(x - 4, z + 2.91, 1.5, id, 0.4);
    pb(x + 3.56, 0.3, z + 3.61, 5.06, 0.16, 5.14, PARK, id);
    tree(x + 1.9, z + 1.95, 1.02, 0.46); tree(x + 5.1, z + 4.95, 1.2, 0.46); tree(x + 4.8, z + 1.97, 0.95, 0.46);
    bench(x + 2.24, z + 4.79, -Math.PI / 2, 0.46);
    pb(x - 0.3, 0.30, z + 2.1, 1.65, 0.055, 9.02, '#c6b8a5', id);
    // The lobby sign sits between the second and third floor slabs; picking it lights the skybridge.
    const names = ['TIDK', '2022 – today', 'Data Engineer'].map((text, k) => textTex(text, { w: 512, h: 196, bg: '#1d2026', fg: '#f3b54a', size: k ? 62 : 112 }));
    const sign = plate(names[0], 3.4, 1.3, x - 4, 4.52, z + 3.16, 0, id, 1.2);
    sign.material.envMapIntensity = 0.10;
    const bridgeLight = live(noPick(add(new THREE.BoxGeometry(4.46, 0.17, 0.10), glow('#ffd49a', 3, 1.4), x, 11.14, z + 0.12, id))); bridgeLight.visible = false; bridgeLight.castShadow = false;
    operable(sign, id, n => { sign.material.map = sign.material.emissiveMap = names[n % 3]; bridgeLight.visible = n % 3 !== 0; });
  }

  const dispatchLight = new THREE.PointLight('#ffcc87', 0, 6, 2);
  let apronMaterial;
  const updateApron = () => {
    if (!apronMaterial) return;
    const wet = weather === 'rain';
    apronMaterial.color.setScalar(wet ? 0.68 : 1);
    apronMaterial.roughness = wet ? 0.38 : 0.94;
  };

  /* ---------- 07 Courier Depot: 2020 to 2021 ---------- */
  {
    const { x, z } = SITES.logistics, id = 'logistics'; since(id);
    const masonry = '#ac7256';
    pb(x - 0.8, 0.3, z - 3.0, 11, 4.5, 5.2, masonry, id);
    for (const dx of [-4.15, 2.55]) pb(x + dx, 0.3, z + 0.2, 4.30, 4.5, 1.2, masonry, id);
    pb(x - 0.8, 3.05, z + 0.2, 2.4, 1.75, 1.2, masonry, id);
    pb(x - 0.8, 4.8, z - 2.4, 11.18, 0.16, 6.55, '#52655c', id);
    const loadingBay = new THREE.Group();
    loadingBay.position.set(x, 0.3, z);
    loadingBay.userData.stop = id;
    // the lamp stands at the scene's top level, outside the bay the opening and the years view fold away: its intensity
    // follows the depot's growth, and a light that left the scene would change every lit shader and rebuild them all
    dispatchLight.position.set(x - 4.38, 0.3 + 1.65, z + 1.72);
    scene.add(loadingBay, dispatchLight);
    // the loading-bay awning is a paper flap hinged at the wall (glTF y up: the wall line sits at z 0.82, height 3.08)
    const canopy = new THREE.Group(); canopy.position.set(0, 3.08, 0.82); canopy.userData.live = true;
    new GLTFLoader().load(new URL('./models/' + modelFile('logistics'), import.meta.url).href, ({ scene: fittings }) => {
      fittings.traverse(part => {
        if (!part.isMesh) return;
        part.castShadow = part.receiveShadow = true;
        // the depot is card like the rest of the town (cardSides and dress are defined below; this runs after the build)
        if (part.material.name !== MATERIAL_ROLES.asphalt && !part.material.userData.paper) { if (!part.material.map) paperTone(part.material.color); dress(part.material, 'PLAIN'); part.material.needsUpdate = true; part.material.userData.paper = true; }
        if (part.material.name !== MATERIAL_ROLES.asphalt) cardSides(part);
        if (part.material.name === MATERIAL_ROLES.asphalt) {
          part.castShadow = false;
          if (!part.material.userData.paper) { dress(part.material, 'PLAIN ASPHALT'); part.material.needsUpdate = true; part.material.userData.paper = true; }
          apronMaterial = part.material;
          updateApron();
        }
      });
      compileFor(fittings).then(() => {
        loadingBay.add(fittings);
        canopy.rotation.x = 0;
        loadingBay.add(canopy); loadingBay.updateMatrixWorld(true);
        const flaps = []; fittings.traverse(part => { if (part.isMesh && MATERIAL_ROLES.hinged.test(part.material.name)) flaps.push(part); });
        for (const part of flaps) canopy.attach(part);
        poseShutter(); // the visitor may have opened the bay while the fittings loaded
      });
    });
    // The loading door reveals the shared dispatch sheet behind it.
    const manifest = canvasTex(320, 300, g => {
      g.fillStyle = '#efe7cf'; g.fillRect(0, 0, 320, 300);
      g.fillStyle = '#203b3d'; g.fillRect(0, 0, 320, 73);
      g.fillStyle = '#fff2ce'; g.font = `800 53px ${FONT}`; g.textAlign = 'center';
      g.fillText('DISPATCH', 160, 56);
      for (let row = 0; row < 4; row++) {
        const top = 96 + row * 50;
        g.fillStyle = row === 3 ? '#c37824' : '#226154';
        g.fillRect(20, top, 36, 27);
        g.fillStyle = '#ffffed'; g.fillRect(28, top + 8, 20, 11);
        g.fillStyle = '#24414b';
        g.fillRect(73, top + 1, 150 - (row % 3) * 31, 10); g.fillRect(73, top + 18, 83 + row * 12, 7);
        if (row === 3) break;
        g.strokeStyle = '#167652'; g.lineWidth = 10;
        g.beginPath(); g.moveTo(251, top + 10); g.lineTo(264, top + 23); g.lineTo(289, top - 3); g.stroke();
      }
    });
    pb(x-0.8, 0.3, z+0.33, 2.35, 2.7, 0.12, DARK, id);
    plate(manifest, 2.06, 1.93, x-0.8, 1.57, z+0.405, 0, id, 0.32);
    // A fixed opening accepts the second click even once the shutter is overhead.
    const hit = add(new THREE.PlaneGeometry(2.34, 2.58), hitMat, x-0.8, 1.65, z+0.86, id);
    hit.castShadow = hit.receiveShadow = false;
    const sections = new THREE.InstancedMesh(new THREE.BoxGeometry(2.28, 0.20, 0.075), mat('#527166'), 12);
    sections.castShadow = sections.receiveShadow = true;
    noPick(sections);
    loadingBay.add(sections);
    for (const dx of [-1.99, 0.39]) pb(x+dx, 0.3, z+0.73, 0.11, 2.7, 0.14, STEEL, id);
    let lift = 0, liftTarget = 0;
    const section = new THREE.Object3D();
    const poseShutter = () => {
      for (let i = 0; i < sections.count; i++) {
        const travel = 0.15 + i*0.216 + lift*2.52;
        const bend = clamp((travel-2.45)/0.36, 0, Math.PI/2);
        const overhead = Math.max(0, travel-2.45-0.36*Math.PI/2);
        section.position.set(-0.8, Math.min(travel, 2.45)+0.36*Math.sin(bend),
          0.66-0.36*(1-Math.cos(bend))-overhead);
        section.rotation.x = -bend;
        section.updateMatrix();
        sections.setMatrixAt(i, section.matrix);
      }
      sections.instanceMatrix.needsUpdate = true;
      sections.computeBoundingSphere();
      // The short travel clears the dispatch sheet without hiding the raised letters.
      canopy.rotation.x = -0.37 * flap(clamp(lift * 1.15, 0, 1));
    };
    poseShutter();
    operable(hit, id, n => {
      liftTarget = n % 2;
      if (reduced) { lift = liftTarget; poseShutter(); }
    });
    let shutterTime = 0;
    tick.push(now => {
      if (lift !== liftTarget) {
        lift = reduced ? liftTarget : lift + clamp(liftTarget-lift, -2*(now-shutterTime), 2*(now-shutterTime));
        poseShutter();
      }
      shutterTime = now;
    });
    tree(x + 6, z - 5.6); tree(x - 6.2, z + 6);
  }

  /* ---------- 08 Old Town Copy Desk: 2015 to 2019 ---------- */
  {
    const { x, z } = SITES.content, id = 'content'; since(id);
    // Either the press or its hanging sign prints the next proof. The sheet clears the
    // press uprights before it slides across to the receiving side of the bench.
    const words = ['WRITE', 'EDIT', 'PUBLISH'].map(w => textTex(w, { w: 360, h: 132, bg: PLUM, fg: '#f6edd7', size: 78 }));
    const blade = plate(words[0], 1.89, 0.72, x - 0.2, 2.84, z + 3.28, 0, id, 0.5);
    const px = x - 4.13, pz = z + 2.64;
    const platen = live(add(new THREE.BoxGeometry(1.09, 0.16, 0.87), mat(STEEL), px, 1.88, pz, id));
    const spindle = live(add(cyl(0.13, 0.52, 8), mat('#ac7344'), px, 1.88, pz, id));
    const bar = live(add(new THREE.BoxGeometry(1.18, 0.11, 0.13), mat('#bd7732'), px, 2.84, pz, id));
    const page = canvasTex(256, 200, g => {
      g.fillStyle = '#fff1cb'; g.fillRect(0, 0, 256, 200);
      g.fillStyle = PLUM; g.fillRect(19, 20, 152, 28);
      g.fillStyle = DARK;
      for (const left of [20, 132]) for (let i = 0; i < 6; i++) g.fillRect(left, 66 + i * 21, i === 5 ? 63 : 98, 9);
      g.fillStyle = '#c4482e'; g.beginPath(); g.arc(213, 147, 23, 0, Math.PI * 2); g.fill();
    });
    const proof = live(noPick(plate(page, 1.03, 0.8, px, 1.54, pz, 0, id, 0.18)));
    proof.rotation.x = -Math.PI / 2; proof.visible = false;
    let pressAt = null;
    const posePress = u => {
      const down = Math.sin(Math.PI * clamp(u / 1.05, 0, 1));
      platen.position.y = spindle.position.y = 1.88 - down * 0.26;
      bar.rotation.y = Math.PI * down;
      proof.visible = u >= 0.55;
      const out = clamp((u - 0.74) / 0.5, 0, 1), across = clamp((u - 1.24) / 0.62, 0, 1), rest = clamp((u - 1.86) / 0.47, 0, 1);
      proof.position.set(px - across * 1.49, 1.54 - rest * 0.11, pz + (out - rest) * 0.62);
    };
    const press = n => {
      blade.material.map = blade.material.emissiveMap = words[n % 3];
      pressAt = reduced ? null : U.time.value;
      posePress(reduced ? 2.33 : 0);
    };
    operable(hitBox(1.82, 1.72, 1.29, px, 1.33, pz, id), id, press);
    operable(blade, id, press);
    tick.push(t => {
      if (pressAt === null) return;
      const u = reduced ? 2.33 : t - pressAt;
      posePress(u);
      if (u >= 2.33) pressAt = null;
    });
    tree(x - 5, z - 6.1, 1.2); tree(x + 5.8, z + 5.6); tree(x + 1.4, z + 5.2, 0.9);
  }

  /* ---------- 09 Site Office: how I work ---------- */
  {
    const { x, z } = SITES.approach, id = 'approach'; since(id);
    // The site board shows the three working stages from the panel; picking it moves the crane to that stage.
    const STAGES = ['UNDERSTAND', 'BUILD', 'CHECK'];
    const blueprint = slate(256, 176, (g, w, h, n) => {
      g.fillStyle = '#4f6274'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(255,255,255,.28)'; g.lineWidth = 1;
      for (let i = 16; i < w; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke(); }
      for (let i = 16; i < h; i += 16) { g.beginPath(); g.moveTo(0, i); g.lineTo(w, i); g.stroke(); }
      g.textAlign = 'center'; g.textBaseline = 'middle';
      STAGES.forEach((label, k) => {
        const cx = 48 + k * 80, on = k === n;
        const top = [52, 18, 30][k];
        g.fillStyle = on ? '#f4b948' : 'rgba(255,255,255,.18)'; g.fillRect(cx - 36, top, 72, 108 - top);
        g.strokeStyle = '#fff'; g.lineWidth = 3; g.strokeRect(cx - 36, top, 72, 108 - top);
        g.fillStyle = on ? '#1d2026' : '#fff'; g.font = `700 32px ${FONT}`; g.fillText(k + 1, cx, (108 + top) / 2);
        g.fillStyle = on ? '#f4b948' : '#fff'; g.font = `700 17px ${FONT}`; g.fillText(label, cx, 141, 72);
      });
    });
    blueprint.show(-1);
    const plan = plate(blueprint.tex, 3.62, 2.49, x - 4.55, 2.04, z + 4.74, 0, id, 0.7);
    plan.rotation.x = -Math.PI / 10;

    // The slewing bearing and the three work areas in scripts/build-approach.forma.
    const mx = 0.8, mz = -3.8;
    const aims = [[-4.65, 0.64], [-1.19, 0.65], [3.55, 1]].map(([px, pz]) => ({
      angle: Math.atan2(mz - pz, px - mx), reach: Math.hypot(px - mx, pz - mz)
    }));
    const yellow = '#f7a624', paint = mat('#ffffff', { vertexColors: true });
    const jib = live(add(merge([
      [boxGeo(10.6, 0.18, 0.60, 2.4, 0.09, 0), yellow],
      [boxGeo(10.6, 0.13, 0.18, 2.4, 0.77, 0), yellow],
      ...Array.from({ length: 16 }, (_, i) => [
        new THREE.BoxGeometry(0.10, 0.94, 0.12).rotateZ((i % 2 ? 1 : -1) * Math.PI / 4).translate(-2.57 + i * 0.66, 0.43, 0), yellow
      ]),
      [boxGeo(1.36, 1.12, 0.96, -2.26, 0.16, 0), DARK],
      [boxGeo(0.35, 0.85, 0.63, 7.55, 0.42, 0), '#d84b27']
    ]), paint, x + mx, 11.6, z + mz, id));
    const trolley = add(merge([
      [boxGeo(0.77, 0.28, 0.68, 0, -0.10, 0), DARK],
      [boxGeo(0.06, 3, 0.06, 0, -1.70, 0), DARK],
      [boxGeo(1.23, 0.77, 0.94, 0, -3.53, 0), CLAY2],
      [boxGeo(0.21, 0.81, 0.98, 0, -3.53, 0), yellow]
    ]), paint, 6.5, 0, 0, id, jib);
    let aim = null, startAngle, startReach, startedAt;
    jib.rotation.y = -2.85;
    const parkCrane = () => {
      jib.rotation.y = aim.angle; trolley.position.x = aim.reach;
      startedAt = null;
    };
    operable(plan, id, n => {
      const stage = (n - 1) % aims.length;
      blueprint.show(stage);
      startAngle = jib.rotation.y; startReach = trolley.position.x; startedAt = U.time.value;
      aim = aims[stage];
      if (reduced) parkCrane();
    });
    tick.push(t => {
      if (!aim) { jib.rotation.y = -2.85 + Math.sin(t * 0.25) * 0.32; return; }
      if (startedAt === null) return;
      if (reduced || t - startedAt >= 1.6) { parkCrane(); return; }
      const u = clamp((t - startedAt) / 1.6, 0, 1), ease = u * u * (3 - 2 * u);
      jib.rotation.y = mix(startAngle, aim.angle, ease);
      trolley.position.x = mix(startReach, aim.reach, ease);
    });
  }

  /* ---------- 10 Harness Workshop: coding agent orchestration ---------- */
  // The hall (detail-tooling.glb) opens three bays onto a yard. Each bay's robot arm works the same task;
  // the review board on the yard shows which result is kept. Picking the board or a workpiece runs a round.
  {
    const { x, z } = SITES.tooling, id = 'tooling'; since(id);
    const AGENTS = ['Claude Code', 'Codex', 'pi'], BAYS = [-4.2, 0, 4.2], colors = [PLUM, ROSE, OLIVE], arms = [];
    const idleLamp = glow(AMBER, 1.2, 0.35), keptLamp = glow(GREEN, 1.6, 0.6);
    BAYS.forEach((bx, k) => {
      const base = new THREE.Group(); base.position.set(x + bx, 0.42, z + 2.05); scene.add(base);
      add(cyl(0.34, 0.3, 14), mat(DARK), 0, 0, 0, id, base);
      const a1 = new THREE.Group(); a1.position.y = 0.3; base.add(a1);
      add(new THREE.BoxGeometry(0.2, 1.25, 0.2), mat(colors[k]), 0, 0.62, 0, id, a1);
      const a2 = new THREE.Group(); a2.position.y = 1.25; a1.add(a2);
      add(new THREE.SphereGeometry(0.17, 10, 8), mat(DARK), 0, 0, 0, id, a2);
      add(new THREE.BoxGeometry(0.16, 1.0, 0.16), mat(colors[k]), 0, 0.5, 0, id, a2);
      add(new THREE.BoxGeometry(0.28, 0.1, 0.28), mat(DARK), 0, 1.03, 0, id, a2);
      const piece = live(add(new THREE.BoxGeometry(0.42, 0.42, 0.42), mat('#cdbfa6'), x + bx, 1.33, z + 3.35, id));
      const lamp = live(add(new THREE.BoxGeometry(0.8, 0.14, 0.06), idleLamp, x + bx, 3.51, z + 0.59, id));
      lamp.castShadow = false;
      arms.push({ base, a1, a2, k, piece, lamp });
    });
    // The review board names the three agents and marks the kept result.
    const reviewTex = canvasTex(512, 256, () => {});
    const drawReview = kept => {
      const g = reviewTex.image.getContext('2d');
      g.fillStyle = '#243230'; g.fillRect(0, 0, 512, 256);
      g.fillStyle = '#d8cdb8'; g.font = `600 30px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('SAME TASK · THREE AGENTS', 256, 38);
      AGENTS.forEach((name, k) => {
        const cx = 90 + k * 166, on = k === kept;
        g.fillStyle = on ? '#58b877' : '#3a4846'; g.fillRect(cx - 74, 78, 148, 112);
        g.fillStyle = on ? '#10251a' : '#e9dfca'; g.font = `700 ${name.length > 6 ? 26 : 34}px ${FONT}`; g.fillText(name, cx, 120);
        g.font = `600 22px ${FONT}`; g.fillText(on ? 'KEEP' : kept < 0 ? 'WORKING' : 'COMPARE', cx, 162);
      });
      reviewTex.needsUpdate = true;
    };
    drawReview(-1);
    const board = plate(reviewTex, 2.6, 1.3, x + 6.01, 2.05, z + 2.27, THREE.MathUtils.degToRad(63), id, 0.6);
    const kept = live(add(new THREE.BoxGeometry(0.42, 0.42, 0.42), mat('#cdbfa6'), x + 6.30, 1.37, z + 2.42, id)); kept.visible = false;
    const pose = (t, k, work) => {
      const { base, a1, a2 } = arms[k], p = t * 2.2 + k * 2.1;
      const lift = (1 + Math.sin(p)) * 0.5 * work;
      base.rotation.y = Math.sin(p * 0.5) * 0.28 * lift;
      a1.rotation.x = 0.25 - 0.10 * lift; a2.rotation.x = 1.60 - 0.42 * lift;
    };
    let roundAt = -99, winner = -1;
    const run = n => { roundAt = U.time.value; winner = (n - 1) % 3; kept.visible = false; drawReview(-1); if (reduced) settle(); };
    const settle = () => {
      roundAt = -99;
      arms.forEach(({ lamp, piece }, k) => { lamp.material = k === winner ? keptLamp : idleLamp; piece.rotation.y = k === winner ? Math.PI / 4 : 0; });
      kept.visible = winner >= 0; drawReview(winner);
    };
    operable(board, id, run);
    for (const { piece } of arms) operable(piece, id, run);
    for (let k = 0; k < 3; k++) pose(0, k, 0);
    tick.push(t => {
      const u = t - roundAt, working = !reduced && u >= 0 && u < 3;
      for (let k = 0; k < 3; k++) pose(t, k, working ? 1 : 0.25);
      arms.forEach(({ piece }) => { if (working) piece.rotation.y = u * 1.6; });
      if (!working && winner >= 0 && !kept.visible) settle();
    });
    tree(x + 6.67, z - 6.54, 0.75); tree(x - 5.1, z + 6.45, 0.8);
  }

  /* ---------- 11 Tool Market: tools ---------- */
  {
    const { x, z } = SITES.tools, id = 'tools'; since(id);
    tree(x - 6.2, z + 6.3, 0.9); tree(x + 6.3, z + 6.3, 0.9);
    // A market chalkboard lists today's stock: the tool groups from the résumé, one per pick.
    const STOCK = [['Languages', 'Python · SQL', 'TypeScript · Rust'], ['AI & ML', 'LangGraph · LangChain', 'Azure OpenAI · Gemini'], ['Data engineering', 'Databricks · Fabric', 'Spark · Airflow'], ['Analytics', 'Power BI', 'Tableau · Looker'], ['Apps & cloud', 'FastAPI · React', 'Azure · GCP']];
    const chalk = slate(320, 240, (g, w, h, n) => {
      g.fillStyle = '#26302c'; g.fillRect(0, 0, w, h); g.strokeStyle = '#8a6a4c'; g.lineWidth = 14; g.strokeRect(0, 0, w, h);
      const [head, a, b] = n < 0 ? ['TODAY', 'Tools for', 'data and AI'] : STOCK[n % STOCK.length];
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#f3d27a'; g.font = `700 34px ${FONT}`; g.fillText(head, w / 2, 62, w - 42);
      g.fillStyle = '#efeae0'; g.font = `500 26px ${FONT}`; g.fillText(a, w / 2, 128); g.fillText(b, w / 2, 172);
    });
    chalk.show(-1);
    const board = plate(chalk.tex, 2.45, 1.84, x + 4.23, 1.54, z + 5.88, 0, id, 0.4);
    board.rotation.set(THREE.MathUtils.degToRad(-12), THREE.MathUtils.degToRad(17), 0, 'YXZ');
    operable(board, id, n => chalk.show(n - 1));
  }

  for (const [id, dx, y, dz] of [['ai', 0, 46.1, 0], ['tidk', -4, 21.5, -1]]) {
    const site = SITES[id]; since(id);
    add(new THREE.SphereGeometry(0.16, 8, 6), glow('#e75a49', 0.9), site.x + dx, y, site.z + dz, id);
  }
  era=0;

  /* ---------- 12 Central Station: contact ---------- */
  let clockDraw = null;
  {
    const { x, z } = SITES.contact, id = 'contact'; since(id);
    const ctex = canvasTex(160, 160, () => {});
    // Picking the clock switches it between the visitor's time and the time in Poznań.
    let poznan = false;
    const timeIn = () => {
      const d = new Date();
      if (!poznan) return [d.getHours(), d.getMinutes()];
      const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Warsaw', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(d);
      return ['hour', 'minute'].map(type => Number(parts.find(p => p.type === type)?.value || 0));
    };
    clockDraw = () => {
      const g = ctex.image.getContext('2d'), [hours, minutes] = timeIn();
      g.clearRect(0, 0, 160, 160); g.fillStyle = '#f6f1e6'; g.beginPath(); g.arc(80, 80, 76, 0, 7); g.fill();
      g.strokeStyle = '#1d2026'; g.lineWidth = 6; g.stroke(); g.lineCap = 'round';
      for (let k = 0; k < 12; k++) { const a = k / 6 * Math.PI; g.lineWidth = 4; g.beginPath(); g.moveTo(80 + Math.sin(a) * 62, 80 - Math.cos(a) * 62); g.lineTo(80 + Math.sin(a) * 70, 80 - Math.cos(a) * 70); g.stroke(); }
      const hand = (a, len, lw, col) => { g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); g.moveTo(80, 80); g.lineTo(80 + Math.sin(a) * len, 80 - Math.cos(a) * len); g.stroke(); };
      g.fillStyle = '#6b5a45'; g.font = `700 15px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(poznan ? 'POZNAŃ' : 'YOUR TIME', 80, 112);
      hand((hours % 12 + minutes / 60) / 6 * Math.PI, 38, 8, '#1d2026'); hand(minutes / 30 * Math.PI, 58, 5, '#b96f12');
      ctex.needsUpdate = true;
    };
    clockDraw();
    for (const ry of [0, -Math.PI / 2, Math.PI, Math.PI / 2]) {
      const c = plate(ctex, 2.35, 2.35, x + 5.2 + 1.438 * Math.sin(ry), 9.6, z + 0.6 + 1.438 * Math.cos(ry), ry, id, 0.23);
      c.material.side = THREE.FrontSide;
      c.material.transparent = true; c.material.alphaTest = 0.5;
      operable(c, id, n => { poznan = n % 2 === 1; clockDraw(); });
    }
    bench(x + 5.7, z + 3.55, -Math.PI / 2);
    tree(x - 6.3, z + 6.2, 0.9);
  }

  const signs = {
    about: [0, 3.20, -2.265], ai: [0, 3.42, 4.96], prediction: [-1.09, 4.15, 0, -Math.PI / 2],
    images: [-2.35, 5.58, 1.26], data: [-3.30, 6.03, 1.36],
    content: [-0.2, 4.2, 2.375], approach: [3.55, 6.09, 3.30], tooling: [0, 4.28, .5],
    tools: [0, 3.28, 5.30], contact: [-1, 3.60, 5.65]
  };
  for (const [id, [dx, y, dz, angle = 0]] of Object.entries(signs)) {
    since(id);
    const site = SITES[id];
    const enamel = textTex(site.name, {w: 768, h: 116, bg: '#334940', fg: CLAY, size: 68});
    plate(enamel, 5.9, .89, site.x + dx, y, site.z + dz, angle, id, .08);
  }
  since('contact');
  // A single practical light washes the entrance and paving; no shadow cube map.
  const stationLight = new THREE.PointLight('#ffe2b5', 0, 17, 2);
  stationLight.position.set(8, 2.45, 42.55);
  scene.add(stationLight);
  for(const x of [4.4,11.6]) {
    pb(x,0.3,40.6,0.16,2.8,0.16,DARK,'contact');
    pb(x,3.1,40.6,0.6,0.12,0.3,CLAY2,'contact');
    add(new THREE.BoxGeometry(0.45,0.045,0.22),glow('#fff1d6',3),x,3.08,40.6,'contact');
  }
  // City-wide rain or snow uses one draw. Reduced motion freezes it.
  const rainGeo=new THREE.BufferGeometry(), rainPositions=[], rainPhases=[];
  for(let i=0;i<500;i++) { const x=hash(i,3)*116-58,y=hash(i,7)*24,z=hash(i,11)*98-49;rainPositions.push(x,0,z,x-0.035,0.28,z);rainPhases.push(y,y); }
  rainGeo.setAttribute('phase',new THREE.Float32BufferAttribute(rainPhases,1));
  rainGeo.setAttribute('position',new THREE.Float32BufferAttribute(rainPositions,3));
  const rainMat=new THREE.ShaderMaterial({transparent:true,depthWrite:false,
    uniforms:{time:U.time,night:U.night,snow:U.snow},
    vertexShader:`attribute float phase;uniform float time;uniform float snow;void main(){vec3 p=position;p.y*=mix(1.0,0.2,snow);p.x+=snow*sin(phase+time*0.4)*0.7;p.y+=mod(phase-time*mix(7.0,0.65,snow),24.0);gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.0);}`,
    fragmentShader:`uniform float night;void main(){gl_FragColor=vec4(0.65,0.76,0.9,0.35+night*0.15);}`});
  const rain=live(noPick(new THREE.LineSegments(rainGeo,rainMat)));scene.add(rain);


  /* ---------- tram: the career line ---------- */
  const PED = [], TRAM = []; // people on a crossing and the tram sections: traffic gives way to both
  // a flat strip along a path, offset sideways: rails, the lit career line
  const ribbon = (path, round, off, w, includeDistance = false, start = 0, end = path.L) => {
    const step = 0.36;
    // Straights need only their endpoints. Keep the original close sampling through bends.
    const distances = new Set([start, end]);
    path.segs.forEach((seg,i) => {
      const previous = path.closed || i > 0 ? path.segs[(i+path.segs.length-1)%path.segs.length] : null;
      const next = path.closed || i < path.segs.length-1 ? path.segs[(i+1)%path.segs.length] : null;
      const r0 = previous ? Math.min(round, seg.len/2, previous.len/2) : 0;
      const r1 = next ? Math.min(round, seg.len/2, next.len/2) : 0;
      for (const [from,to] of [[0,r0],[seg.len-r1,seg.len]]) {
        const count = Math.max(1,Math.ceil((to-from)/step));
        for(let j=0;j<=count;j++) distances.add(seg.s+from+(to-from)*j/count);
      }
    });
    const positions = [...distances].filter(d => d >= start && d <= end).sort((a,b)=>a-b), pos = [], nor = [], idx = [];
    positions.forEach((distance,i) => {
      for (const o of [off - w / 2, off + w / 2]) { const p = sample(path, distance, o, round); pos.push(p.x, 0, p.z); nor.push(0, 1, 0); }
      if (i < positions.length-1) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    if (includeDistance) g.setAttribute('along', new THREE.Float32BufferAttribute(positions.flatMap(s => [s - start, s - start]), 1));
    g.setIndex(idx);
    return g;
  };
  since('logistics'); // the first tram line opens with the second job
  // The tram keeps to its own lane like every other vehicle, so oncoming traffic passes it and its stops sit at the kerb.
  const TRAMR = TRAM_RADIUS, loop = tramLine.path;
  const bed = new THREE.MeshStandardMaterial({ color: '#747276', roughness: 0.9 });
  const steel = new THREE.MeshStandardMaterial({ color: '#dbd8c6', metalness: 0.22, roughness: 0.48 });
  const creosote = new THREE.MeshStandardMaterial({ color: '#855f4a', roughness: 0.86 });
  // Lay the common section only once. The parallel road peels off before the first
  // curve and converges after the second. Its rails use the same samples as the bogies.
  const approachLights = [], pulse = { value: 0 }, approach = 14;
  for (const [i, { path, start, end }] of tramLine.tracks.entries()) {
    const strip = (offset, width, material, y) => {
      const g = ribbon(path, TRAMR, offset, width, false, i ? start : 0, i ? end : path.L);
      noPick(add(g, material, 0, y, 0)).castShadow = false;
    };
    strip(0, 1.36, bed, 0.012 + i * 0.002);
    for (const side of [-1, 1]) strip(side * GAUGE / 2, 0.10, steel, 0.046 + i * 0.002);
    const ties = [];
    for (let d = start + i * 1.6; d <= end - i * 1.6; d += 0.54) {
      const p = sample(path, d, 0, TRAMR);
      ties.push(new THREE.BoxGeometry(1.3, 0.024, 0.19).rotateY(p.ry).translate(p.x, 0.019, p.z));
    }
    noPick(add(mergeGeometries(ties), creosote, 0, 0, 0)).castShadow = false;
    const light = new THREE.MeshBasicMaterial({ color: '#ffc34c', side: THREE.DoubleSide, toneMapped: false, transparent: true, depthWrite: false });
    light.onBeforeCompile = shader => {
      shader.uniforms.uPulse = pulse;
      shader.uniforms.uLength = { value: end - start + 2 * approach };
      shader.vertexShader = shader.vertexShader.replace('void main() {', 'attribute float along; varying float vAlong; void main() { vAlong = along;');
      shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'uniform float uPulse, uLength; varying float vAlong; void main() {')
        .replace('#include <color_fragment>', `#include <color_fragment>
          diffuseColor.a *= smoothstep(0.0, 8.0, min(vAlong, uLength - vAlong));
          diffuseColor.rgb += vec3(0.35,0.66,0.47) * (1.0 - smoothstep(0.0,3.8,abs(vAlong-uPulse)));`);
    };
    const lit = noPick(live(add(ribbon(path, TRAMR, 0, 0.39, true, start - approach, end + approach), light, 0, 0.075, 0)));
    lit.castShadow = lit.receiveShadow = false;
    approachLights.push(lit);
  }
  // two rigid sections that meet at the gangway; the joint and both outer bogies sit on the line
  const SECT = 3, tramCars = [true, false].map(lead => live(noPick(add(tramGeo(lead), carMat, 0, 0, 0))));
  // stops are places along the line: the platform, shelter, sign and the people waiting all come from the same distance
  const STOPS = tramLine.stops;
  const TS = { s: 0, v: 2, wait: 0, skip: -1, at: 0, j: null, in: false, lead: 99, len: SECT * 2 + 1.1, x: 0, z: 0, hx: 0, hz: 1, tram: true };
  since('prediction');
  // The posts belong to the Forma model. Each arm and its spectacle work as one lever.
  const arms = [[-1.51, -5.69, -1], [-6.48, 4.64, 1]].map(([dx, dz, dir]) => {
    const { x, z } = SITES.prediction;
    const arm = live(noPick(add(merge([
      [boxGeo(1.48, 0.28, 0.09, dir * 0.91, 0, 0), '#df3024'],
      [boxGeo(0.21, 0.29, 0.115, dir * 1.34, 0, 0), CLAY],
      [boxGeo(0.57, 0.54, 0.16, 0, 0, 0), '#24322d']
    ]), mat('#ffffff', { vertexColors:true }), x + dx, 6.66, z + dz - 0.145, 'prediction')));
    const lens = new THREE.Mesh(new THREE.SphereGeometry(0.175, 10, 6), new THREE.MeshBasicMaterial({ toneMapped: false }));
    noPick(lens); lens.position.z = -0.07; arm.add(lens);
    return { arm, dir, lens };
  });
  let pulseAt = 0, armTime = 0;
  const updatePoints = (now, picked = false) => {
    const previous = tramLine.current;
    tramLine.update(TS);
    if (picked || previous !== tramLine.current) { pulseAt = now; showRoute(); }
    const { start, end } = tramLine.tracks[tramLine.current];
    pulse.value = reduced ? -10 : ((now - pulseAt) * 13 + approach) % (end - start + 2 * approach);
    const movement = reduced ? 1 : 1 - Math.exp(-10 * (now - armTime));
    armTime = now;
    const occupied = tramLine.occupied(TS);
    for (const [i, { arm, dir, lens }] of arms.entries()) {
      const clear = i === tramLine.current;
      const target = clear ? dir * Math.PI / 4 : 0;
      arm.rotation.z = mix(arm.rotation.z, target, movement);
      lens.material.color.set(clear ? '#74ff97' : tramLine.requested === i ? '#ffc03a' : '#ff412b');
      const lit = approachLights[i];
      lit.visible = clear && gw[BORN.prediction-Y0] > 0.99 && (active === 'prediction' || occupied);
      lit.material.opacity = mechanismState.prediction || occupied ? 0.94 : 0.52;
    }
  };
  since('logistics');
  const brakeTo = (d, b) => d <= 0 ? 0 : Math.sqrt(2 * b * d);
  const crossingLimit = (want, x, z, hx, hz, start, end, width, setback) => {
    for (const q of PED) {
      const dx = q.x - x, dz = q.z - z, ahead = dx * hx + dz * hz;
      if (ahead > start && ahead < end && Math.abs(dx * hz - dz * hx) < width)
        want = Math.min(want, brakeTo(ahead - setback, 1.6));
    }
    return want;
  };
  const tramVisits = [];
  let roadAhead = () => [];
  let junction = () => 9; // set by the traffic section: how fast the tram may approach the junction ahead
  const tram = t => {
    const loop = tramLine.path;
    const dt = reduced ? 0 : clamp(t - TS.at, 0, 0.05); TS.at = t; let want = 3.2;
    const visitor = journey?.pedestrian;
    for (const st of STOPS) {
      const d = st.s - TS.s + (st.s < TS.s ? loop.L : 0);
      if (d >= 9 || TS.skip === st) continue;
      if (d > 0.08) { want = Math.min(want, brakeTo(d - 0.04, 0.7)); continue; }
      // Snap to the exact distance. Rounding a wrapped delta past the stop can skip an entire visit.
      if (visitor && d && journey.traffic.blocksAt(TS, st.s, visitor.x, visitor.z)) { want = 0; continue; }
      TS.s = st.s;
      TS.v = want = 0;
      TS.wait += dt;
      if (TS.wait >= 4.5) {
        TS.skip = st; TS.wait = 0;
        tramVisits.push(st.label);
        if (tramVisits.length > 15) tramVisits.shift();
      }
    }
    const J = sample(loop, TS.s, 0, TRAMR), jx = J.x, jz = J.z, slowJ = J.turn;
    const sa = reach(loop, TS.s, jx, jz, SECT, 1, TRAMR), A = sample(loop, sa, 0, TRAMR), ax = A.x, az = A.z, slowA = A.turn || A.ahead < 3;
    const sc = reach(loop, TS.s, jx, jz, SECT, -1, TRAMR), C = sample(loop, sc, 0, TRAMR), cx = C.x, cz = C.z;
    if (slowA || slowJ || C.turn) want = Math.min(want, 1.7);
    const hx = (ax - jx) / SECT, hz = (az - jz) / SECT; Object.assign(TS, { x: jx, z: jz, hx, hz });
    want = crossingLimit(want, ax, az, hx, hz, 0.4, 6, 1.2, 1.6);
    // Shared track streets: follow road traffic without passing through its tail.
    TS.lead = 99;
    for (const c of roadAhead()) {
      if (c.off || c.e < 0.3 || c.hx * hx + c.hz * hz < 0.3) continue;
      const dx = c.x - ax, dz = c.z - az, ahead = dx * hx + dz * hz;
      if (ahead > 0 && ahead < 12 && Math.abs(dx * hz - dz * hx) < 1.3) {
        // The crossing controller measures from the gangway, not the front bogie.
        TS.lead = Math.min(TS.lead, ahead + SECT);
        const gap = ahead - c.len / 2 - 0.65;
        want = Math.min(want, Math.max(0, c.v + (gap - TS.v) * 1.4));
      }
    }
    const limit = visitor ? journey.traffic.limit(TS, visitor) : Infinity;
    want = Math.min(want, junction(TS), limit);
    TS.v += clamp(want - TS.v, -1.8 * dt, 0.55 * dt);
    if (dt && limit === 0) TS.v = 0;
    TS.s = (TS.s + TS.v * dt) % loop.L;
    tramCars[0].position.set(jx, 0.03, jz); tramCars[0].rotation.y = Math.atan2(ax - jx, az - jz);
    tramCars[1].position.set(jx, 0.03, jz); tramCars[1].rotation.y = Math.atan2(cx - jx, cz - jz);
    const e = gw[BORN.logistics - Y0];
    TRAM[0] = { x: (ax + jx) / 2, z: (az + jz) / 2, hx, hz, len: SECT + 0.6, v: TS.v, e };
    TRAM[1] = { x: (cx + jx) / 2, z: (cz + jz) / 2, hx: (jx - cx) / SECT, hz: (jz - cz) / SECT, len: SECT + 0.6, v: TS.v, e };
  };
  tram(0); tick.push(tram);
  const SHELTER = '#56687a';
  // A kerbside stop: the boarding edge fills the gutter beside the tram doors, and a cantilevered shelter stands
  // against the building line, so traffic in the other lane and people on the footway both keep their way.
  for (const st of STOPS) {
    const p = sample(loop, st.s, 0, TRAMR), hx = Math.sin(p.ry), hz = Math.cos(p.ry), nx = -hz, nz = hx, alongX = Math.abs(hx) > 0.5; // n points to the kerb
    Object.assign(st, { x: p.x, z: p.z, hx, hz, nx, nz }); since(st.id); if (BORN[st.id] < BORN.logistics) since('logistics'); if (st.label === 'Next') since('approach');
    const at = (a, o) => [p.x + hx * a + nx * o, p.z + hz * a + nz * o], bx = (a, o, y, la, lo, h, c) => { const [x, z] = at(a, o); pb(x, y, z, alongX ? la : lo, h, alongX ? lo : la, c, st.id); };
    // At the depot the rear cab swings out over the leading edge on departure.
    const trim = st.id === 'logistics' ? 1.0 : 0;
    bx(-trim / 2, 0.80, 0, 6.8 - trim, 0.13, 0.305, '#cfc9bd');
    bx(-trim / 2, 0.93, 0.3, 6.8 - trim, 0.12, 0.012, CREAM);
    bx(-0.4, 1.4, 0.3, 2.6, 0.05, 1.05, SHELTER); bx(-0.4, 1.17, 1.35, 2.9, 0.6, 0.07, DARK);   // shelter: back and roof
    bx(-0.4, 0.88, 1.34, 2.92, 0.065, 0.085, AMBER);
    bx(-0.4, 1.23, 0.53, 2.16, 0.28, 0.08, WOOD);
    for (const a of [-1.7, 0.9]) bx(a, 1.4, 0.3, 0.07, 0.07, 1.05, DARK);
    const [sx, sz] = at(2.6, 1.17);
    pb(sx, 0.3, sz, 0.08, 2.1, 0.08, DARK, st.id);
    bx(2.6, 1.17, 1.81, 1.65, 0.11, 0.70, AMBER);
    const stopName = textTex(st.label, { w: 240, h: 88, size: 59, bg: '#283844', fg: '#fff2c4' });
    for (const side of [-1, 1]) {
      const [x, z] = at(2.6, 1.17 + side * 0.062);
      plate(stopName, 1.54, 0.57, x, 2.16, z, Math.atan2(nx * side, nz * side), st.id, 0.68).material.side = THREE.FrontSide;
    }
  }
  era = 0;

  /* ---------- traffic: records in (blue), answers out (gold), couriers (amber) ---------- */
  const D = [-18, -18];
  const routes = [
    // Enter at the board edge. Starting on the crossing itself bypasses its traffic lock.
    { pts: [[59, -27], [-18, -27], D], n: 5, c: BLUE }, { pts: [[0, 50], [0, -9], [-18, -9], D], n: 5, c: BLUE },
    { pts: [[59, -9], [-18, -9], D], n: 4, c: BLUE }, { pts: [[-18, -50], D], n: 3, c: BLUE }, { pts: [[36, 50], [36, -27], [-18, -27], D], n: 5, c: BLUE },
    { pts: [D, [-18, -9], [0, -9], [0, -18]], n: 3, c: GOLD }, { pts: [D, [-18, -27], [18, -27], [18, -36]], n: 4, c: GOLD }, { pts: [D, [-18, -9], [18, -9], [18, -18]], n: 4, c: GOLD },
    // ordinary town traffic: it carries no meaning, it only lives here
    { pts: [[-18, -27], [36, -27], [36, -9], [-18, -9]], n: 3, closed: true },
    // Keep through traffic on the opposite side of the passing loop's entry and exit.
    { pts: [[0, -45], [0, -27], [36, -27], [36, -45]], n: 3, closed: true },
    { pts: [[36, -9], [54, -9], [54, 45], [36, 45]], n: 5, closed: true }, { pts: [[36, -45], [54, -45], [54, -9], [36, -9]], n: 3, closed: true },
    { pts: [[-18, -45], [-18, 45], [54, 45], [54, -45]], n: 2, closed: true, bus: true, stops: [40, 126, 192, 284] }
  ].map(r => ({ ...r, n:r.c?r.n:Math.max(1,Math.ceil(r.n/2)), path: mkPath(r.pts, !!r.closed) }));
  const TOWN = ['#d9d6cf', '#8f98a3', '#9c4a40', '#efeae0', '#3d4350', '#6b8f71', '#7a4f3a'];
  const KIND = { car: { geo: carGeo, len: 2.25, list: [] }, truck: { geo: truckGeo, len: 3.5, list: [] }, bus: { geo: busGeo, len: 5.5, list: [] } };
  const V = [], TURN = 1.6, VTURN = 2, SHARE = 1.25; // SHARE: how much of the meaning traffic exists beyond the everyday level
  routes.forEach((r, ri) => { for (let k = 0; k < r.n; k++) {
    const kind = r.bus ? 'bus' : r.c === BLUE && k % 3 === 1 ? 'truck' : 'car', h = hash(ri * 3.1 + 1, k * 1.7 + 2);
    const c = { r, kind, len: KIND[kind].len, s: k * r.path.L / r.n + h * 3, v: 0, vmax: (kind === 'car' ? 2.6 : 2.4) + h * 0.4, i: V.length, k: KIND[kind].list.length, e: 0, x: 0, z: 0, ry: 0, hx: 0, hz: 1, ahead: 99, turn: false,
      brake: 0, wait: 0, skip: -1, j: null, in: false, off: false, rank: r.c ? (k + 0.5) / r.n * SHARE : 0, born: r.c ? 0 : Math.floor(h * 9), color: r.bus ? '#2f8f83' : r.c || TOWN[Math.floor(h * 97) % TOWN.length] };
    c.off = c.rank >= 1; c.v = c.off ? 0 : c.vmax * 0.8; if (c.off) c.s = 0; V.push(c); KIND[kind].list.push(c);
  } });
  for (const K of Object.values(KIND)) {
    Object.assign(K, fleet(K.geo, K.list.length));
    K.list.forEach(c => { c.mesh = K.mesh; K.mesh.setColorAt(c.k, COL.set(c.color)); K.attr.setY(c.k, c.r.c ? 1 : 0); });
  }
  const Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), V3 = new THREE.Vector3(), S3 = new THREE.Vector3();
  const amb = { blue: 1, gold: 1 }; // how much meaning traffic is on the road: it thins while a landmark tells its own story
  // junctions: one vehicle or the tram holds a junction at a time, and takes it only when there is room for it beyond
  const JX = [-54, -36, -18, 0, 18, 36, 54], JZ = [-45, -27, -9, 9, 27, 45], JR = 1.9, locks = new Map(), NODE = { x: 0, z: 0, f: 0, key: 0 };
  const nodeAhead = (c, far) => {
    let f = far;
    for (const x of JX) { const ax = x - c.x; if (Math.abs(ax) > far) continue; for (const z of JZ) {
      const az = z - c.z, fw = ax * c.hx + az * c.hz; if (fw <= 0 || fw >= f || Math.abs(ax * c.hz - az * c.hx) > 1.3) continue;
      f = fw; NODE.x = x; NODE.z = z; NODE.key = x * 1000 + z;
    } }
    NODE.f = f; return f < far;
  };
  const roomBeyond = (c, f) => {
    if (c.tram) return true;
    const L = c.r.path.L, s = c.s + f + JR + c.len / 2 + 0.3; if (!c.r.closed && s >= L - 1) return true;
    const p = sample(c.r.path, s, LANE, TURN), px = p.x, pz = p.z, ex = Math.sin(p.ry), ez = Math.cos(p.ry); // only what stands in its own lane counts
    for (const o of V) if (o !== c && o.e > 0.3 && !(o.v > 1.2 && o.hx * ex + o.hz * ez > 0.5) && Math.abs((o.x - px) * ez - (o.z - pz) * ex) < 0.8 && Math.abs((o.x - px) * ex + (o.z - pz) * ez) < (c.len + o.len) / 2 + 0.5) return false;
    return true;
  };
  const leave = c => { const h = locks.get(c.j.key); if (h && --h.n <= 0) locks.delete(c.j.key); c.j = null; c.in = false; };
  // the speed at which c may approach the junction ahead of it; it takes the junction when it can
  junction = c => {
    if (c.j) {
      const far = Math.max(Math.abs(c.x - c.j.x), Math.abs(c.z - c.j.z)) > 1.75 + c.len / 2; // its tail is clear of the crossing lanes
      if (!far) c.in = true; else if (c.in) leave(c);
      if (c.j) return 9;
    }
    if (!nodeAhead(c, 11) || c.lead < NODE.f - JR) return 9; // only the first in line may ask
    // A tram turning into Signal Box must leave the next crossing available to
    // the car in front. Projecting the nose straight ahead also picks up that crossing.
    if (c.tram && !tramLine.tracks[tramLine.current].crosses(NODE.x, NODE.z)) return 9;
    const gap = NODE.f - JR - c.len / 2, held = locks.get(NODE.key);
    if (gap > c.v * c.v / 2 + (c.tram ? 4.5 : 1.6)) return 9; // not yet near enough to ask; the tram asks early, so it goes first
    // free, or held by vehicles that came the same way: up to four go through together unless someone else is waiting
    const same = held && !held.shut && held.n < 4 && held.hx * c.hx + held.hz * c.hz > 0.9;
    if ((!held || same) && roomBeyond(c, NODE.f)) {
      if (held) held.n++; else locks.set(NODE.key, { hx: c.hx, hz: c.hz, n: 1, shut: false });
      c.j = { x: NODE.x, z: NODE.z, key: NODE.key }; c.in = false; return 9;
    }
    if (held && !same) held.shut = true;
    return brakeTo(gap - 0.3, 1.1);
  };
  const signalHeads=[];
  for(const x of [-18,0,18]) for(const z of [-9,9,27]) for(let dir=0;dir<4;dir++) {
    const hx = Math.round(Math.sin(dir * Math.PI / 2)), hz = Math.round(Math.cos(dir * Math.PI / 2));
    const setback = tramLine.tightTurn(x, z, hz - hx, -hz - hx) ? 5 : 2.8;
    const px=x-hx*setback+hz*1.8,pz=z-hz*setback-hx*1.8;
    era=0;pb(px,0.3,pz,0.08,2.3,0.08,DARK);pb(px,2.3,pz,0.3,0.65,0.3,DARK);
    signalHeads.push({x,z,hx,hz,px,pz,state:'red'});
  }
  const trafficLights=noPick(new THREE.InstancedMesh(new THREE.SphereGeometry(0.1,6,4),new THREE.MeshBasicMaterial({toneMapped:false}),signalHeads.length));
  trafficLights.frustumCulled=false;scene.add(trafficLights);
  const updateSignals=()=>{signalHeads.forEach((h,i)=>{
    const owner=locks.get(h.x*1000+h.z),green=owner&&owner.hx*h.hx+owner.hz*h.hz>0.9;
    h.state=green?'green':'red';trafficLights.setColorAt(i,COL.set(green?'#63cda2':'#e5484d'));
    trafficLights.setMatrixAt(i,M4.makeTranslation(h.px-h.hx*0.18,green?2.45:2.8,h.pz-h.hz*0.18));
  });trafficLights.instanceColor.needsUpdate=true;trafficLights.instanceMatrix.needsUpdate=true;};
  roadAhead = () => V;
  let flowAt = 0;
  // every vehicle keeps its distance, slows for corners and waits for people on a crossing
  const flow = t => {
    const dt = reduced ? 0 : clamp(t - flowAt, 0, 0.05); flowAt = t;
    for (const c of V) {
      const L = c.r.path.L, p = sample(c.r.path, c.s, LANE, TURN); c.x = p.x; c.z = p.z; c.ry = p.ry; c.hx = Math.sin(p.ry); c.hz = Math.cos(p.ry); c.turn = p.turn; c.ahead = p.ahead;
      c.e = c.off ? 0 : (c.r.closed ? 1 : Math.min(1, c.s / (c.len * 0.52), (L - c.s) / 1.5)) * (c.r.c === BLUE ? gw[BORN.data - Y0] : c.r.c ? gw[BORN.ai - Y0] : gw[c.born]);
    }
    const obstacles = V.concat(TRAM), visitor = journey?.pedestrian;
    for (const c of V) {
      if (c.off) { // waiting off the board: it comes back when its share of the traffic is wanted and the first stretch is free
        const share = c.r.c === BLUE ? amb.blue : amb.gold;
        if (dt && c.rank < share && !obstacles.some(o => o !== c && !o.off && Math.abs((o.x - c.x) * c.hx + (o.z - c.z) * c.hz) < 4.5 && Math.abs((o.x - c.x) * c.hz - (o.z - c.z) * c.hx) < 0.9)) { c.off = false; c.s = 0.05; c.v = c.vmax * 0.5; }
        c.mesh.setMatrixAt(c.k, M4.makeScale(0.001, 0.001, 0.001)); continue;
      }
      let want = c.turn ? VTURN : Math.min(c.vmax, Math.sqrt(VTURN * VTURN + 2.2 * Math.max(0, c.ahead - TURN)));
      c.lead = 99;
      if (c.e > 0.3) {
        for (const o of obstacles) {
          if (o === c || o.e < 0.3) continue;
          const ax = o.x - c.x, az = o.z - c.z, fwd = ax * c.hx + az * c.hz; if (fwd <= 0 || fwd > 10) continue;
          if (Math.abs(ax * c.hz - az * c.hx) < (TRAM.includes(o) ? 1.3 : 0.75) && o.hx * c.hx + o.hz * c.hz > 0.3) { c.lead = Math.min(c.lead, fwd); const gap = fwd - (c.len + o.len) / 2 - 0.35; want = Math.min(want, gap <= 0 ? 0 : Math.max(0, o.v + (gap - c.v) * 1.4)); }
        }
        want = crossingLimit(want, c.x, c.z, c.hx, c.hz, 0.2, 4 + c.len / 2, 1.25, c.len / 2 + 0.7);
        if (c.r.stops) for (const st of c.r.stops) {
          const L = c.r.path.L, d = (((st - c.s) % L) + L) % L;
          if (d < 8 && c.skip !== st) { want = Math.min(want, d < 0.08 ? 0 : 0.25 + brakeTo(d, 0.8)); if (d < 0.08 && (c.wait += dt) > 4) { c.skip = st; c.wait = 0; } }
        }
        want = Math.min(want, junction(c));
      } else if (c.j) leave(c); // a receding year or a fading vehicle releases its reservation
      const limit = visitor ? journey.traffic.limit(c, visitor) : Infinity;
      want = Math.min(want, limit);
      const dv = dt && limit === 0 ? -c.v : clamp(want - c.v, -3.2 * dt, (c.kind === 'car' ? 0.9 : 0.55) * dt);
      c.brake += ((dv < -0.4 * dt || (want === 0 && c.v < 0.3) ? 1 : 0) - c.brake) * Math.min(1, dt * 10);
      c.v += dv; c.s += c.v * dt;
      if (c.s >= c.r.path.L) { // a loop goes round again; an open route ends here, and the vehicle returns only if it is still wanted
        if (c.r.closed) c.s -= c.r.path.L; else { c.off = true; c.s = 0; c.v = 0; if (c.j) leave(c); }
      }
      M4.compose(V3.set(c.x, 0, c.z), Q.setFromAxisAngle(UP, c.ry), S3.setScalar(Math.max(0.001, c.e)));
      c.mesh.setMatrixAt(c.k, M4); KIND[c.kind].attr.setX(c.k, c.brake);
    }
    for (const K of Object.values(KIND)) { K.mesh.instanceMatrix.needsUpdate = true; K.attr.needsUpdate = true; }
  };
  flow(0); tick.push(flow);

  /* ---------- signals: timed stories are drawn as chevrons running along the street, never as vehicles ---------- */
  const chev = (() => {
    const s = new THREE.Shape(); s.moveTo(0, 0.55); s.lineTo(0.5, -0.1); s.lineTo(0.5, -0.5); s.lineTo(0, 0.15); s.lineTo(-0.5, -0.5); s.lineTo(-0.5, -0.1); s.closePath();
    const g = new THREE.ShapeGeometry(s); g.rotateX(Math.PI / 2); return g;
  })();
  const NSIG = 4, signalMesh = n => {
    const m = noPick(new THREE.InstancedMesh(chev, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending }), n * NSIG));
    m.frustumCulled = false; m.renderOrder = 2; scene.add(m); return m;
  };
  // the k-th chevron of a signal that is u of the way along a path; the ones behind are dimmer
  const signalAt = (mesh, i, path, u, k, e, lane) => {
    const s = u * path.L - k * 1.25, p = sample(path, clamp(s, 0, path.L * 0.9999), lane, TURN), on = s >= 0 && u <= 1 ? e : 0;
    M4.compose(V3.set(p.x, 0.13, p.z), Q.setFromAxisAngle(UP, p.ry), S3.setScalar(Math.max(0.001, on * 1.5))); mesh.setMatrixAt(i * NSIG + k, M4);
  };
  const signalColor = (mesh, i, c) => { for (let k = 0; k < NSIG; k++) mesh.setColorAt(i * NSIG + k, COL.set(c).multiplyScalar(1.5 * Math.pow(0.62, k))); };

  /* ---------- stories: what moves when a landmark is selected ---------- */
  // each leg is a signal that runs in its time window, so the order of events can be read
  const LIGHT = '#9cc4ff';
  const STORY = {
    prediction: { period: 7.5, legs: [
      { pts: [[54, -27], [18, -27], [18, -36]], c: BLUE, w: [0, 3.2] },
      { pts: [[-18, -45], [0, -45], [0, -36]], c: LIGHT, w: [0, 3.2] },
      { pts: [[36, -45], [18, -45], [18, -36]], c: '#6f9fe8', w: [0, 3.2] },                // three jobs arrive at the box
      { pts: [[0, -36], [0, -9], [-9, -9]], c: AMBER, w: [3.6, 7.5] } ] },                  // the routed job goes on to people
    images: { period: 7.5, legs: [
      { pts: [[-9, -9], [18, -9], [18, -18]], c: AMBER, w: [0, 3] },                        // a query arrives
      { pts: [[18, -18], [18, -9], [-9, -9]], c: GOLD, w: [4.2, 7.5] } ] }                  // a judged picture goes back
  };
  const legs = [];
  for (const [id, st] of Object.entries(STORY)) for (const l of st.legs) legs.push({ ...l, id, period: st.period, path: mkPath(l.pts, false) });
  const storyMesh = signalMesh(legs.length); legs.forEach((l, i) => signalColor(storyMesh, i, l.c));
  const storyNow = { id: null, w: 0 };
  const story = t => {
    legs.forEach((l, i) => { for (let k = 0; k < NSIG; k++) {
      const on = l.id === storyNow.id, u = reduced ? 0.6 : ((t % l.period) - l.w[0]) / (l.w[1] - l.w[0]) * 1.12;
      signalAt(storyMesh, i, l.path, clamp(u, 0, 1.2), k, on && u >= 0 && u < 1.12 ? storyNow.w : 0, 0);
    } });
    storyMesh.instanceMatrix.needsUpdate = true;
  };
  story(0); tick.push(story);

  // the career line: lit along the rails from the 2015 stop as far as the selected job. Choosing a job draws it there
  // once along the real rails (a later job extends it, an earlier one draws it back); position and speed stay continuous
  // through any change of mind. Each vertex carries its distance along the line, so long straights fill smoothly.
  const firstStop = STOPS[0].s;
  const careerGeo = ribbon(mkPath(stretch(loop, firstStop, STOPS[2].s), false), TRAMR, 0, 0.5, true);
  const CAREER_END = { logistics: STOPS[1].s - firstStop, tidk: STOPS[2].s - firstStop };
  const careerFrames = Object.fromEntries(Object.entries(CAREER_END).map(([id, end]) => {
    const points = stretch(loop, firstStop, firstStop + end);
    const bounds = new THREE.Box2().setFromPoints(points.map(([x, z]) => new THREE.Vector2(x, z)));
    const { min, max } = bounds;
    return [id, { x: (min.x + max.x) / 2, z: (min.y + max.y) / 2, width: max.x - min.x, depth: max.y - min.y }];
  }));
  const careerU = { head: { value: 0 }, lit: { value: 0 }, base: { value: 0 }, glow: { value: 0 } };
  const careerMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(AMBER).multiplyScalar(1.5), side: THREE.DoubleSide, transparent: true, depthWrite: false, toneMapped: false });
  careerMat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { uHead: careerU.head, uLit: careerU.lit, uBase: careerU.base, uGlow: careerU.glow });
    sh.vertexShader = sh.vertexShader.replace('void main() {', 'attribute float along;\nvarying float vAlong;\nvoid main() {\n  vAlong = along;');
    // drawn up to the head with a soft leading edge; while it travels the last few units run hotter, and cool as it arrives
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'uniform float uHead, uLit, uBase, uGlow;\nvarying float vAlong;\nvoid main() {')
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', `float drawn = uLit * (1.0 - smoothstep(uHead - 0.4, uHead, vAlong));
  float tip = uGlow * smoothstep(uHead - 3.0, uHead - 0.4, vAlong) * step(vAlong, uHead);
  vec4 diffuseColor = vec4( diffuse * (1.0 + 0.8 * tip), max(uBase, drawn) );`);
  };
  const careerLine = noPick(new THREE.Mesh(careerGeo, careerMat)); careerLine.position.y = 0.14; careerLine.visible = false; scene.add(careerLine);
  // the drawn head: a cubic from (from, v0) to rest at `to` over T seconds of its own clock, which stops while paused
  // or while the rails are still folded away in the years view
  const trace = { s: 0, v: 0, from: 0, v0: 0, to: 0, u: 1, T: 1, lit: 0, base: 0 };
  const traceTo = to => {
    Object.assign(trace, { from: trace.s, v0: trace.v, to, u: 0, T: clamp(0.9 + Math.abs(to - trace.s) / 40, 1.2, 2.4) });
  };
  const traceStep = (dt, k) => {
    const job = CAREER_END[active], rails = gw[BORN.logistics - Y0];
    trace.lit += ((job ? 0.95 : 0) - trace.lit) * k; trace.base += ((active === 'content' ? 0.3 : 0) - trace.base) * k;
    if (job !== undefined && job !== trace.to) traceTo(job);
    if (job === undefined && trace.to !== 0 && trace.lit < 0.01) Object.assign(trace, { s: 0, v: 0, to: 0, u: 1 }); // gone: the next job draws from 2015 again
    if (reduced) Object.assign(trace, { s: trace.to, v: 0, u: 1 });
    else if (trace.u < 1 && rails > 0.99) {
      const u = trace.u = Math.min(1, trace.u + dt / trace.T), u2 = u * u, u3 = u2 * u, { from, v0, to, T } = trace;
      trace.s = (2 * u3 - 3 * u2 + 1) * from + (u3 - 2 * u2 + u) * T * v0 + (3 * u2 - 2 * u3) * to;
      trace.v = ((6 * u2 - 6 * u) * from + (3 * u2 - 4 * u + 1) * T * v0 + (6 * u - 6 * u2) * to) / T;
      trace.s = clamp(trace.s, 0, CAREER_END.tidk);
    } else trace.v = 0;
    careerU.head.value = trace.s; careerU.lit.value = trace.lit * rails; careerU.base.value = trace.base * rails;
    careerU.glow.value = clamp(Math.abs(trace.v) / 12, 0, 1);
    careerLine.visible = careerU.base.value > 0.01 || (careerU.lit.value > 0.01 && trace.s > 0.01);
  };

  era = 0;

  /* ---------- people: they walk, stop, cross at the zebras, wait for the tram and sit by the water ---------- */
  const CLOTHES = ['#b5584a', '#4a5568', '#8a8f7a', '#3d4350', '#6b8f71', '#e8e3d8', '#8a5a83', '#2f8f83', '#c98f78', '#55606e']; // none of them a meaning colour
  const folkList = [], plotAt = {}; for (const q of plots) plotAt[`${q[0]},${q[1]}`] = q;
  const stand = (x, z, ry, e, sit = 0, y = 0.3) => folkList.push({ x, z, ry, e, sit, y, amp: 0, ph: 0 });
  for (let k = 0; k < 72; k++) {
    const [cx, cz, e] = plots[Math.floor(hash(k, 1.3) * plots.length)], below = plotAt[`${cx},${cz + 18}`];
    const behindBox = cx === SITES.prediction.x && cz === SITES.prediction.z;
    const bend = [-1, 1].some(side => tramLine.bendsAt(cx, cz, side, 1) || tramLine.bendsAt(cx, cz + 18, side, -1));
    const far = below && !behindBox && !bend && hash(k, 6.1) < 0.6 ? 18 : 0;
    // Walk behind the relay hut, clear of both tracks, the trees and the stair.
    const path = behindBox ? [[cx+6.6,cz-6.95],[cx+7.05,cz-6.95],[cx+7.05,cz+6.95],[cx+6.6,cz+6.95]] : tramLine.outline(cx, cz, 0.35, far);
    folkList.push({ path: mkPath(path, true), s: hash(k, 2.7) * 80, v: 0.48 + hash(k, 4.1) * 0.15, dir: k % 2 ? 1 : -1,
      e: far ? Math.max(e, below[2]) : e, sit: 0, y: 0.3, amp: 1, ph: k, pause: 0, until: 4 + hash(k, 8.3) * 30, x: 0, z: 0, ry: 0 });
  }
  { // people who stay where they are
    const A = SITES.about, T = SITES.tools, C = SITES.contact, eY = id => BORN[id] - Y0;
    // an audience on the terraces facing the plaza screen, and two people at the kiosk
    for (const [row, dx] of [[0, -3.1], [0, 2.1], [1, -1.6], [1, 3.0], [2, -2.6], [2, 1.4]]) stand(A.x + dx, A.z + 3.5 + row * 0.83, Math.PI + dx * 0.03, 0, 1, 0.43 + row * 0.24);
    stand(A.x - 3.77, A.z + 5.95, -Math.PI / 2, 0);
    for (const [k, r] of [[0, 0], [1, 0], [2, 1], [0, 2], [1, 2]]) stand(T.x - 4.2 + k * 4.2 + (r - 1) * 0.3, T.z - 0.6 + r * 2.7 + 1.05, Math.PI + (k - 1) * 0.3, eY('tools'));
    for (const dx of [-3.4, -2.25, 1.2]) stand(C.x + dx, C.z + 4.84, dx * 0.1, 0);
    for (const st of STOPS) { // waiting on the platform, one of them on the shelter bench
      const face = Math.atan2(-st.nx, -st.nz), e = st.label === 'Next' ? YN - Y0 : Math.max(eY(st.id), eY('logistics')), at = (a, o) => [st.x + st.hx * a + st.nx * o, st.z + st.hz * a + st.nz * o];
      [[-2.4, 1.0, 0.3], [1.5, 1.02, -0.25], [2.1, 0.96, 0.1], [-0.9, 1.0, 0.15]].forEach(([a, o, turn], k) => { if (k < 3 || st.id !== 'content') { const [x, z] = at(a, o); stand(x, z, face + turn, e); } });
    }
    for (const k of [0, 2, 3, 5, 6]) stand(-34.92, -40.9 + k * 6.2 + (k % 2 ? 0.3 : -0.3), -Math.PI / 2, 0, 1, 0.1);
    for (const [dx, dz] of [[-2.9, 1.6], [-2.3, 1.6], [4.4, 1.6], [2.1, -3.4]]) stand(-27 + dx, -36 + dz + 0.02, 0, blockYear(-27, -36) - Y0, 1, 0.36);
  }
  stand(SITES.prediction.x + 5.4, SITES.prediction.z + 5.9, -1.5, BORN.prediction - Y0);
  for(const id of ['images','data','logistics','content','approach','tooling']) {const s=SITES[id];stand(s.x+(id==='content'?-2:2),s.z+(id==='content'?4:5.8),-0.3,BORN[id]-Y0);}
  for(const [x,z,e] of stoops.filter((_,i)=>i%3===0)) stand(x,z+0.15,0,e,1,0.5);
  // couriers: people on bicycles, keeping to the right-hand edge of their round
  const rounds = [mkPath([[-36, 27], [-18, 27], [-18, 45], [-36, 45]], true), mkPath([[-18, 27], [-18, 9], [0, 9], [0, 45], [-18, 45]], true), mkPath([[-36, 45], [-36, 27], [36, 27], [36, 45]], true)];
  const NR = 5, rideBikes = noPick(new THREE.InstancedMesh(bikeGeo(true), mat('#ffffff', { vertexColors: true }), NR)); rideBikes.castShadow = true; rideBikes.frustumCulled = false; scene.add(rideBikes);
  const pedals = noPick(new THREE.InstancedMesh(new THREE.BoxGeometry(0.065, 0.023, 0.075), mat(TYRE), 2 * NR));
  pedals.frustumCulled = false;
  scene.add(pedals);
  const pedalOffset = new THREE.Matrix4(), pedalMatrix = new THREE.Matrix4();
  for (let k = 0; k < NR; k++) folkList.push({ round: rounds[k % 3], off: k * 23, v: 2.3 + (k % 3) * 0.4, bike: k, e: BORN.logistics - Y0, sit: 2, y: 0, amp: 1, ph: 0, x: 0, z: 0, ry: 0 });
  const NF = folkList.length, aFig = new THREE.InstancedBufferAttribute(new Float32Array(NF * 4), 4); figGeo.setAttribute('aFig', aFig);
  const folk = noPick(new THREE.InstancedMesh(figGeo, mat('#ffffff', { vertexColors: true, kind: 'FIGURE' }), NF)); folk.castShadow = true; folk.frustumCulled = false; scene.add(folk);
  folk.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  folk.customDepthMaterial.onBeforeCompile = s => { s.uniforms.uTime = U.time; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;' + FIG_DECL).replace('#include <begin_vertex>', '#include <begin_vertex>' + FIG_MOVE); };
  folkList.forEach((w, k) => { w.size = FIG * (w.round ? 1 : hash(k, 9.9) < 0.1 ? 0.7 : 0.94 + hash(k, 5.5) * 0.11); folk.setColorAt(k, COL.set(CLOTHES[Math.floor(hash(k, 3.3) * CLOTHES.length)])); aFig.setW(k, hash(k, 7.7)); aFig.setZ(k, w.sit); });
  const streetAt = z => { for (const q of [-27, -9, 9, 27]) if (Math.abs(z - q) < 1.72) return q; return null; };
  const umbrellaGeo=merge([[new THREE.SphereGeometry(0.48,8,3,0,Math.PI*2,0,Math.PI/2).translate(0,1.05,0),'#566777'],[boxGeo(0.025,0.6,0.025,0,0.8,0),DARK]]);
  const umbrellas=noPick(new THREE.InstancedMesh(umbrellaGeo,mat('#ffffff',{vertexColors:true}),12));umbrellas.frustumCulled=false;scene.add(umbrellas);
  // A low-poly dog and slack lead share the walker's transform and pauses.
  const leadSegment=(a,b)=>{const from=new THREE.Vector3(...a),to=new THREE.Vector3(...b),delta=to.clone().sub(from),g=new THREE.CylinderGeometry(0.009,0.009,delta.length(),4);g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),delta.normalize()));return g.translate(...from.add(to).multiplyScalar(0.5).toArray());};
  const dogGeo=merge([[boxGeo(0.22,0.22,0.5,0.65,0.28,0.12),'#92715a'],[boxGeo(0.2,0.22,0.23,0.65,0.42,0.38),'#92715a'],

    [boxGeo(0.05,0.25,0.05,0.65,0.36,-0.17),'#92715a'],[boxGeo(0.035,0.16,0.09,0.76,0.4,0.35),DARK],[boxGeo(0.035,0.16,0.09,0.54,0.4,0.35),DARK],
    [boxGeo(0.13,0.1,0.14,0.65,0.39,0.53),'#bca18a'],[boxGeo(0.08,0.05,0.035,0.65,0.42,0.61),DARK],
    [leadSegment([0.15,0.5,0.03],[0.4,0.39,0.17]),DARK],[leadSegment([0.4,0.39,0.17],[0.65,0.45,0.34]),DARK]]);
  const dogs=noPick(new THREE.InstancedMesh(dogGeo,mat('#ffffff',{vertexColors:true}),4));dogs.castShadow=true;dogs.frustumCulled=false;scene.add(dogs);
  const dogLegs=noPick(new THREE.InstancedMesh(new THREE.BoxGeometry(0.055,0.2,0.055),mat(DARK),16));dogLegs.castShadow=true;dogLegs.frustumCulled=false;scene.add(dogLegs);
  const legOffset=new THREE.Matrix4();
  let walkAt = 0;
  const walk = t => {
    const dt = reduced ? 0 : clamp(t - walkAt, 0, 0.05); walkAt = t; PED.length = 0;
    folkList.forEach((w, k) => {
      if (w.path) {
        let p = sample(w.path, w.s + w.dir * 0.7, 0, 0.5); const next = streetAt(p.z);
        p = sample(w.path, w.s, 0, 0.5); w.x = p.x; w.z = p.z; w.ry = p.ry + (w.dir < 0 ? Math.PI : 0);
        const here = streetAt(p.z); let go = w.pause <= 0;
        if (here != null) PED.push(w);
        else if (go && next != null && V.some(c => c.e > 0.3 && c.v > 0.8 && Math.abs(c.z - next) < 1.7 && Math.abs(c.x - w.x) < 2.8)) go = false; // let the car pass first
        else if (go && (w.until -= dt) < 0) { w.pause = 1.5 + hash(k, t) * 4.5; w.until = 8 + hash(t, k) * 30; }
        if (w.pause > 0) w.pause -= dt;
        if (go) { w.s += w.dir * w.v * dt; w.ph += w.v * dt * 7.4; } // one stride for every 0.85 units walked
        w.amp += ((go ? 1 : 0) - w.amp) * Math.min(1, dt * 8);
        aFig.setXY(k, w.ph, w.amp);
      } else if (w.round) { // travelling the round backwards puts the courier on the right-hand side
        const p = sample(w.round, -(t * w.v + w.off), -1.2, 1.2); w.x = p.x; w.z = p.z; w.ry = p.ry + Math.PI;
        const phase = t * w.v * 4.4;
        aFig.setXY(k, phase, 1);
        M4.compose(V3.set(w.x, 0, w.z), Q.setFromAxisAngle(UP, w.ry), S3.setScalar(Math.max(0.001, gw[w.e]))); rideBikes.setMatrixAt(w.bike, M4);
        for (const side of [1, -1]) {
          pedalOffset.makeTranslation(-side * 0.08 * FIG, 0.17 + side * 0.06 * Math.sin(phase), 0.06 + side * 0.06 * Math.cos(phase));
          pedals.setMatrixAt(w.bike * 2 + (side < 0 ? 1 : 0), pedalMatrix.multiplyMatrices(M4, pedalOffset));
        }
      }
      M4.compose(V3.set(w.x, w.y, w.z), Q.setFromAxisAngle(UP, w.ry), S3.setScalar(Math.max(0.001, gw[w.e] * w.size)));
      folk.setMatrixAt(k, M4);
      if(k>=12&&k<16) {M4.compose(V3.set(w.x,w.y,w.z),Q.setFromAxisAngle(UP,w.ry),S3.setScalar(Math.max(0.001,gw[w.e])));dogs.setMatrixAt(k-12,M4);
        for(let leg=0;leg<4;leg++){const phase=reduced?0:Math.sin(w.ph+(leg===0||leg===3?0:Math.PI))*w.amp;
          legOffset.makeTranslation(0.65+(leg%2?0.07:-0.07),0.12+Math.max(0,phase)*0.04,(leg<2?-0.04:0.29)+phase*0.06);
          dogLegs.setMatrixAt((k-12)*4+leg,M4.clone().multiply(legOffset));}
      }
      if(k<12) {M4.compose(V3.set(w.x,w.y,w.z),Q.setFromAxisAngle(UP,w.ry),S3.setScalar(Math.max(0.001,gw[w.e])));umbrellas.setMatrixAt(k,M4);}
    });
    dogs.instanceMatrix.needsUpdate=true;dogLegs.instanceMatrix.needsUpdate=true;
    umbrellas.instanceMatrix.needsUpdate=true;
    folk.instanceMatrix.needsUpdate = true; aFig.needsUpdate = true; rideBikes.instanceMatrix.needsUpdate = true; pedals.instanceMatrix.needsUpdate = true;
  };
  walk(0); tick.push(walk);

  /* ---------- birds over the lake and the park: a body and two wings, flapping, then gliding ---------- */
  {
    const wing = sd => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.1, 0, 0, -0.08, sd * 0.36, 0, -0.03], 3)); g.computeVertexNormals(); return g; };
    const body = new THREE.OctahedronGeometry(1); body.scale(0.045, 0.04, 0.15);
    const bm = mat('#4a4f57', { side: THREE.DoubleSide }), NB = 9, E = new THREE.Euler();
    const parts = [body, wing(-1), wing(1)].map(g => { const m = noPick(new THREE.InstancedMesh(g, bm, NB)); m.frustumCulled = false; scene.add(m); return m; });
    const fly = t => {
      for (let k = 0; k < NB; k++) {
        const fl = k < 5 ? 0 : 1, a = t * (0.2 + fl * 0.05) + k * 0.23 + fl * 2 + Math.sin(t * 0.11 + k) * 0.5, r = (fl ? 9 : 14) + (k % 3) * 1.6 + Math.sin(t * 0.17 + k * 2.3) * 2.5;
        const glide = clamp(Math.sin(t * 0.33 + k * 2.1) * 3, 0, 1), flap = mix(Math.sin(t * 10 + k * 1.9) * 0.65, 0.16, glide);
        V3.set((fl ? -27 : -44) + Math.cos(a) * r, 13 + fl * 4 + Math.sin(t * 0.3 + k) * 1.5 + (k % 4) * 0.5, (fl ? -34 : -18) + Math.sin(a) * r * 1.3);
        parts.forEach((m, i) => { M4.compose(V3, Q.setFromEuler(E.set(0, -a, -0.3 + (i === 1 ? flap : i === 2 ? -flap : 0), 'YXZ')), S3.setScalar(U.night.value > 0.5 ? 0.001 : 1)); m.setMatrixAt(k, M4); });
      }
      for (const m of parts) m.instanceMatrix.needsUpdate = true;
    };
    fly(0); tick.push(fly);
  }

  { // a sailing dinghy: tapered hull, mast and a plain sail
    const plan = new THREE.Shape(); plan.moveTo(0, 1.35); plan.lineTo(0.4, 0.5); plan.lineTo(0.44, -0.9); plan.lineTo(0.3, -1.15); plan.lineTo(-0.3, -1.15); plan.lineTo(-0.44, -0.9); plan.lineTo(-0.4, 0.5); plan.closePath();
    const hull = new THREE.ExtrudeGeometry(plan, { depth: 0.3, bevelEnabled: false }); hull.rotateX(Math.PI / 2); hull.translate(0, 0.36, 0);
    const deck = new THREE.ExtrudeGeometry(plan, { depth: 0.04, bevelEnabled: false }); deck.scale(0.8, 0.8, 1); deck.rotateX(Math.PI / 2); deck.translate(0, 0.38, 0);
    const sail = new THREE.BufferGeometry(); sail.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.75, 0.22, 0, 2.7, 0.3, 0.08, 0.75, -1.0, 0, 0.75, 0.22, 0.08, 0.75, -1.0, 0, 2.7, 0.3], 3)); sail.computeVertexNormals();
    const boat = live(noPick(add(merge([[hull, CLAY], [deck, '#b79a78'], [cyl(0.035, 2.5, 6).translate(0, 0.3, 0.3), GRAPH], [boxGeo(0.04, 0.04, 1.25, 0, 0.72, -0.35), GRAPH], [sail, CREAM]]), mat('#ffffff', { vertexColors: true }), 0, 0, 0)));
    const drift = t => { const a = t * 0.05; boat.position.set(-47 + Math.sin(a) * 5, 0, -30 + Math.cos(a) * 12); boat.rotation.y = a + Math.PI + Math.sin(a) * 0.3 + Math.PI; boat.rotation.z = Math.sin(t * 0.7) * 0.03; };
    drift(0); tick.push(drift);
  }

  /* ---------- trees, bushes, parked cars, lamp glow ---------- */
  const rooted = [], QT = new THREE.Quaternion();
  const TRS = (x, y, z, ry, sx, sy, sz) => M4.compose(PV.set(x, y, z), QT.setFromAxisAngle(UP, ry), SV.set(sx, sy, sz));
  const sow = (geo, material, list, place) => {
    const m = noPick(new THREE.InstancedMesh(geo, material, Math.max(1, list.length))); m.count = list.length;
    list.forEach((q, i) => { const c = place(q); m.setMatrixAt(i, M4); if (c) m.setColorAt(i, COL.set(c)); });
    m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.userData.born = list.map(q => q[3]); scene.add(m); rooted.push(m); return m;
  };
  // undergrowth and a patch of grass under most trees
  for (const [x, z, s, e, y] of trees) {
    const h = hash(x * 1.7, z * 2.3); era = e;
    if (h < 0.62) bush(x + Math.cos(h * 40) * 1.1, z + Math.sin(h * 40) * 1.1, 0.4 + h * 0.5, y);
    if (h < 0.25) bush(x - Math.cos(h * 40) * 0.9, z + Math.sin(h * 70) * 1.2, 0.45, y);
    if (y === 0.3) pb(x, 0.3, z, 1.4, 0.05, 1.4, PARK);
  }
  era = 0;
  // The trunk and crown use the same placement and year, so they rise together.
  const trunk = new THREE.CylinderGeometry(0.048, 0.087, 1, 6).translate(0, 0.5, 0);
  sow(trunk, mat('#66432e'), trees, ([x, z, s, , y, lift]) => { TRS(x, y, z, 0, s, 1.34 * s + lift * 0.7, s); });
  const leaves = dress(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), 'LEAF FOLDED_CROWN');
  const flowerCard = crossGeometry();
  const VARIANTS = 4;
  const variantOf = q => Math.floor(hash(q[0] * 0.71 + 3.3, q[1] * 1.13 - 7.1) * VARIANTS) % VARIANTS;
  const sowVariants = (kind, list, place) => {
    for (let v = 0; v < VARIANTS; v++) {
      const part = list.filter(q => variantOf(q) === v);
      if (!part.length) continue;
      if (kind === 'flowers') {
        const flowers = dress(new THREE.MeshStandardMaterial({
          map: flowerTexture(v), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 1,
        }), 'LEAF');
        sow(flowerCard, flowers, part, place);
      } else {
        sow(foldedCrown(kind, v), leaves, part, place);
      }
    }
  };
  const kindOf = q => { const h = hash(q[0], q[1]); return h < 0.18 ? 1 : h < 0.3 ? 2 : 0; };
  [ { kind: 'round', w: 2.5, h: 3.1, pal: [...LEAVES, ...LEAVES, '#e8a7b6'] },
    { kind: 'pine', w: 2.1, h: 3.7, pal: PINE },
    { kind: 'poplar', w: 1.5, h: 4.0, pal: LEAVES }
  ].forEach((K, k) => sowVariants(K.kind, trees.filter(q => kindOf(q) === k), ([x, z, s, , y, lift]) => {
    TRS(x, y + lift, z, 0.42 + hash(z, x) * 0.5, s * K.w, s * K.h - lift * 0.7, s * K.w); return K.pal[Math.floor(hash(x + 1, z) * K.pal.length)];
  }));
  // low groups in the sharp band: a few printed flower cards at the foot of each street tree, never the same twice
  const flowerBeds = [];
  for (const [x, z, s, e, y] of [...trees, ...lampList.map(([x, z, , e, y]) => [x, z, 1, e, y]), ...benches.map(([x, z, , e, y]) => [x + 0.8, z, 1, e, y])]) {
    if (y !== 0.3) continue;
    const h = hash(x * 3.1, z * 1.3), n = h < 0.5 ? 2 : 3;
    for (let k = 0; k < n; k++) { const a = h * 40 + k * 2.1; flowerBeds.push([x + Math.cos(a) * (0.55 + 0.15 * k), z + Math.sin(a) * (0.55 + 0.15 * k), 0.38 + hash(z + k, x) * 0.22, e, y]); }
  }
  sowVariants('flowers', flowerBeds,
    ([x, z, s, , y]) => { TRS(x, y, z, 0.42 + hash(x, z) * 0.6, s * 1.6, s * 1.1, s * 1.6); return '#ffffff'; });
  sowVariants('bush', bushes, ([x, z, s, , y]) => { TRS(x, y, z, 0.42 + hash(x, z) * 0.5, s * 2.1, s * 1.5, s * 2.1); return LEAVES[Math.floor(hash(z, x + 2) * LEAVES.length)]; });
  sow(carGeo, carMat, parked.map(([x, z, ry, c, e]) => [x, z, ry, e, c]), ([x, z, ry, , c]) => { TRS(x, 0.34, z, ry, 1, 1, 1); return c; });
  const kitMat = mat('#ffffff', { vertexColors: true });
  sow(lampGeo3, kitMat, lampList, ([x, z, ry, , y]) => { TRS(x, y, z, ry, 1, 1, 1); });
  sow(benchGeo, kitMat, benches, ([x, z, ry, , y]) => { TRS(x, y, z, ry, 1, 1, 1); });
  const halo = canvasTex(64, 64, (g) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,240,214,.95)'); r.addColorStop(0.25, 'rgba(255,226,180,.35)'); r.addColorStop(1, 'rgba(255,214,160,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); });
  // a pool of light on the ground under every lamp
  const poolMat = new THREE.MeshBasicMaterial({ map: halo, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
  const pools = sow(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), poolMat, lampList, ([x, z, ry, , y]) => { TRS(x + Math.sin(ry) * 0.45, y + 0.03, z + Math.cos(ry) * 0.45, 0, 5, 1, 5); }); pools.castShadow = pools.receiveShadow = false; pools.renderOrder = 1;
  const lampGeo = new THREE.BufferGeometry(); lampGeo.setAttribute('position', new THREE.Float32BufferAttribute(lamps, 3));
  const lampMat = new THREE.PointsMaterial({ map: halo, size: 2.6, sizeAttenuation: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  const lampPts = noPick(new THREE.Points(lampGeo, lampMat)); lampPts.frustumCulled = false; scene.add(lampPts);

  for (const m of [WIN, BOX, GAB, WARM]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }

  // static one-off parts become one mesh per material, landmark and year: far fewer draw calls, and picking and the years view still work
  {
    const groups = new Map();
    for (const o of [...scene.children]) {
      const m = o.material;
      if (!o.isMesh || o.isInstancedMesh || o.userData.live || Array.isArray(m) || !m.isMeshStandardMaterial || m.map || m.vertexColors || o.children.length) continue;
      const key = [m.uuid, o.userData.stop || '', o.userData.born, o.castShadow, o.raycast === THREE.Mesh.prototype.raycast].join('|');
      if (!groups.has(key)) groups.set(key, []); groups.get(key).push(o);
    }
    for (const list of groups.values()) {
      if (list.length < 2) continue;
      const box = new THREE.Box3(); for (const o of list) { o.updateMatrixWorld(); box.expandByObject(o); }
      const cx = (box.min.x + box.max.x) / 2, cz = (box.min.z + box.max.z) / 2, pos = [], nor = [];
      for (const o of list) {
        const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrixWorld); g.translate(-cx, 0, -cz);
        pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); scene.remove(o);
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      const f = list[0], m = new THREE.Mesh(g, f.material); m.position.set(cx, 0, cz); m.castShadow = f.castShadow; m.receiveShadow = f.receiveShadow; m.raycast = f.raycast === THREE.Mesh.prototype.raycast ? m.raycast : f.raycast;
      Object.assign(m.userData, { stop: f.userData.stop, born: f.userData.born }); sceneAdd(m);
    }
  }
  // Register roots before the years view indexes the model, even if a GLB arrives later.
  const buildingLoader = new GLTFLoader();
  // Forma exports separate, sometimes rescaled parts. Bake the transforms before measuring
  // card edges. Colours of the same stock share a draw, while the lit panes stay independent.
  const batchShell = shell => {
    const finishes = new Map();
    for (const part of shell.children) {
      if (!part.isMesh || part.children.length) continue;
      const m = part.material;
      if (Array.isArray(m)) continue;
      const solid = m.isMeshStandardMaterial && !m.isMeshPhysicalMaterial && !m.transparent && !m.vertexColors &&
        m.name !== MATERIAL_ROLES.warm && m.emissive.getHex() === 0 && !Object.values(m).some(v => v?.isTexture);
      const key = solid ? [MATERIAL_ROLES.paint.test(m.name), m.roughness, m.metalness, m.side].join('|') : m;
      if (!finishes.has(key)) finishes.set(key, []);
      finishes.get(key).push(part);
    }
    for (const parts of finishes.values()) {
      if (parts.length < 2) continue;
      const first = parts[0].material;
      const tint = parts.some(part => part.material !== first);
      const painted = MATERIAL_ROLES.paint.test(first.name);
      const merged = mergeGeometries(parts.map(part => {
        part.updateMatrix();
        const g = part.geometry.clone().applyMatrix4(part.matrix);
        if (tint) {
          const ink = part.material.color.clone();
          if (!painted) paperTone(ink);
          const rgb = new Float32Array(g.attributes.position.count * 3);
          for (let i = 0; i < rgb.length; i += 3) ink.toArray(rgb, i);
          g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
        }
        return g;
      }));
      if (!merged) continue;
      const material = tint ? first.clone() : first;
      if (tint) { material.color.set(0xffffff); material.vertexColors = true; }
      shell.remove(...parts);
      shell.add(new THREE.Mesh(merged, material));
    }
  };
  // The landmark models are extruded elevations and plates: cards with thickness. Their cut sides (long, narrow faces no
  // thicker than a card) print as a darker copy of the face, the stock's edge, so the construction reads as card.
  const TA = new THREE.Vector3(), TB = new THREE.Vector3(), TC = new THREE.Vector3(), TX = new THREE.Vector3();
  const cardSides = part => {
    const g = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone(), p = g.attributes.position, c = g.attributes.color, n = p.count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { col[i * 3] = c ? c.getX(i) : 1; col[i * 3 + 1] = c ? c.getY(i) : 1; col[i * 3 + 2] = c ? c.getZ(i) : 1; }
    for (let t = 0; t + 2 < n; t += 3) {
      TA.fromBufferAttribute(p, t); TB.fromBufferAttribute(p, t + 1); TC.fromBufferAttribute(p, t + 2);
      const area = TX.subVectors(TB, TA).cross(TC.clone().sub(TA)).length() / 2, long = Math.max(TA.distanceTo(TB), TB.distanceTo(TC), TC.distanceTo(TA)), alt = 2 * area / Math.max(long, 1e-6);
      if (alt < 0.22 && long > alt * 2.5) for (let k = t * 3; k < t * 3 + 9; k++) col[k] *= 0.64;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); part.geometry = g; part.material.vertexColors = true;
  };
  for (const [id, site] of Object.entries(SITES)) {
    if (id === 'logistics') continue;
    const building = new THREE.Group();
    building.position.set(site.x, 0, site.z);
    building.userData.born = BORN[id] - Y0;
    building.userData.stop = id;
    scene.add(building);
    buildingLoader.load(new URL('./models/' + modelFile(id), import.meta.url).href, ({ scene: shell }) => {
      batchShell(shell);
      const apertures = new Set();
      shell.traverse(part => {
        if (!part.isMesh) return;
        part.receiveShadow = true;
        part.castShadow = part.material.name !== MATERIAL_ROLES.warm;
        // Painted details and glazing already have their own frames. Keep the matte light
        // without printing bricks, shingles or the edges of triangulated cutouts on them.
        if (MATERIAL_ROLES.paint.test(part.material.name)) return;
        if (part.castShadow) cardSides(part);
        if (part.castShadow && !part.material.userData.paper) { if (!part.material.map) paperTone(part.material.color); dress(part.material, 'PLAIN'); part.material.needsUpdate = true; part.material.userData.paper = true; }
        if (!part.castShadow) apertures.add(part.material);
      });
      for (const m of apertures) glows.push({ m, k: 1.35, day: 0.15 });
      compileFor(shell).then(() => {
        building.add(shell);
        // Pointer events can raycast the new geometry before the next render updates its world matrix.
        shell.updateWorldMatrix(true, true);
      });
    });
  }
  // everything built so far is the model; it rises from the table on load
  const model = new THREE.Group();
  for (const o of [...scene.children]) if (!o.isLight && o !== sun.target) model.add(o);
  scene.add(model);
  // Distant moon shares the directional night light's bearing; camera orbit determines visibility.
  const moon = new THREE.Mesh(new THREE.SphereGeometry(5,24,16), new THREE.MeshBasicMaterial({color:'#d8e0ee',fog:false,toneMapped:false,transparent:true,opacity:0}));
  moon.position.set(-55,130,60).normalize().multiplyScalar(700);
  moon.raycast=()=>{}; scene.add(moon);

  /* ---------- years: the town as it stood in a given year ---------- */
  let yearGoal = YN;
  // neighbours in the same year go up one after another, not all at once
  const rise = (g, h) => { const u = clamp(g * 1.6 - h * 0.6, 0, 1); return u * u * (3 - 2 * u); };
  // Paper pop-up: a building is a box fold on a parallel crease. Folded, its walls lie flat and the roof stays level;
  // rising, the walls swing up about the base with a small overshoot (easeOutBack ~8 %), then settle. Nothing scales.
  const FOLD = (() => { const a = OVERVIEW.az; return [-Math.sin(a), -Math.cos(a)]; })(); // walls fold away from the usual view
  // shear a column-major 4x4 (array `a` at offset o, from `b`) about the plane y = yb, folded by angle phi
  const fold = (a, b, o, yb, phi) => {
    const c = Math.cos(phi), s = Math.sin(phi);
    for (let j = 0; j < 4; j++) {
      const w = j === 3 ? 1 : 0, x = b[o + j * 4], y = b[o + j * 4 + 1] - yb * w, z = b[o + j * 4 + 2];
      a[o + j * 4] = x + y * s * FOLD[0]; a[o + j * 4 + 1] = yb * w + y * c; a[o + j * 4 + 2] = z + y * s * FOLD[1]; a[o + j * 4 + 3] = b[o + j * 4 + 3];
    }
  };
  const growers = [WIN, BOX, GAB, WARM, ...rooted].map(m => { m.geometry.computeBoundingBox(); return { m, born: m.userData.born, base: m.instanceMatrix.array.slice(), lo: m.geometry.boundingBox.min.y }; });
  const aged = model.children.filter(o => typeof o.userData.born === 'number' && o.userData.born > 0)
    .map(o => ({ o, b: o.userData.born, y: o.position.y, s: o.scale.clone(), h: hash(o.position.x, o.position.z) }));
  const ageByMesh=new Map(aged.map(a=>[a.o,a]));
  const grow = k => {
    let any = false;
    for (let i = 1; i < gw.length; i++) {
      const want = Y0 + i <= yearGoal ? 1 : 0; moved[i] = 0;
      if (gw[i] === want) continue;
      const v = gw[i] + (want - gw[i]) * k; gw[i] = Math.abs(want - v) < 0.003 ? want : v; moved[i] = 1; any = true;
    }
    if (!any) return false;
    for (const { m, born, base, lo } of growers) {
      const a = m.instanceMatrix.array;
      for (let i = 0; i < m.count; i++) {
        const b = born[i]; if (!moved[b]) continue;
        const o = i * 16, g = rise(gw[b], hash(base[o + 12], base[o + 14]));
        if (g <= 0) { for (let e = 0; e < 16; e++) a[o + e] = 0; continue; }
        fold(a, base, o, base[o + 13] + base[o + 5] * lo, (1 - flap(g)) * Math.PI / 2 * 0.98);
      }
      m.instanceMatrix.needsUpdate = true;
    }
    return true;
  };
  // single pieces follow after the animated parts have placed themselves for this frame
  const settle = () => { for (const q of aged) if (moved[q.b]) {
    const g = rise(gw[q.b], q.h); q.o.visible = g > 0;
    if (g >= 1) { q.o.matrixAutoUpdate = true; continue; }
    q.o.matrixAutoUpdate = false; q.o.updateMatrix(); const e = q.o.matrix.elements; fold(e, e.slice(), 0, q.y, (1 - flap(g)) * Math.PI / 2 * 0.98);
  } };
  const tableShadow = noPick(new THREE.Mesh(new THREE.PlaneGeometry(230, 200), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, opacity: 0.32,
    map: canvasTex(256, 256, (g) => { const r = g.createRadialGradient(128, 128, 40, 128, 128, 128); r.addColorStop(0, 'rgba(20,16,10,.85)'); r.addColorStop(0.55, 'rgba(20,16,10,.38)'); r.addColorStop(1, 'rgba(20,16,10,0)'); g.fillStyle = r; g.fillRect(0, 0, 256, 256); }) })));
  tableShadow.rotation.x = -Math.PI / 2; tableShadow.position.y = -5.05; tableShadow.renderOrder = -1; scene.add(tableShadow);


  // Close views stand inside the model, so the printed ground runs past every frame edge: beyond the plinth lies one big
  // plain sheet of the same paper a hair lower (the papercraft lens law), where the overview shows the model on its table.
  // the geometry itself lies flat (not the mesh), so the town shader reads its normal as ground, not wall
  const BEYOND_CLOSE = paperTone(new THREE.Color('#86796a')), BEYOND_PAGE = new THREE.Color('#e7e0d2'), BEYOND_NIGHT = new THREE.Color('#3b4157');
  const beyond = noPick(new THREE.Mesh(new THREE.PlaneGeometry(900, 900).rotateX(-Math.PI / 2), mat('#86796a', { kind: 'BEYOND' })));
  beyond.position.y = -0.14; beyond.receiveShadow = false; beyond.visible = false; scene.add(beyond);

  /* ---------- plot outlines for hover and selection ---------- */
  const outline = (opacity) => {
    const s = new THREE.Shape(); s.moveTo(-8, -8); s.lineTo(8, -8); s.lineTo(8, 8); s.lineTo(-8, 8); s.closePath();
    const hole = new THREE.Path(); hole.moveTo(-7.5, -7.5); hole.lineTo(-7.5, 7.5); hole.lineTo(7.5, 7.5); hole.lineTo(7.5, -7.5); hole.closePath(); s.holes.push(hole);
    const m = noPick(new THREE.Mesh(new THREE.ShapeGeometry(s), new THREE.MeshBasicMaterial({ color: AMBER, transparent: true, opacity, depthWrite: false, toneMapped: false })));
    m.rotation.x = -Math.PI / 2; m.position.y = 0.36; m.visible = false; scene.add(m); return m;
  };
  const hoverRing = outline(0.45), activeRing = outline(0.95);

  /* ---------- finish: miniature (tilt-shift) blur and glow ---------- */
  const post = (() => {
    const gl2 = renderer.capabilities.isWebGL2, ext = renderer.extensions;
    if (!gl2) return null;
    const type = ext.has('EXT_color_buffer_float') || ext.has('EXT_color_buffer_half_float') ? THREE.HalfFloatType : THREE.UnsignedByteType;
    const main = new THREE.WebGLRenderTarget(2, 2, { type, samples: 4 });
    main.depthTexture=new THREE.DepthTexture(2,2);
    const mk = () => new THREE.WebGLRenderTarget(2, 2, { type, depthBuffer: false });
    const h1 = mk(), h2 = mk(), q1 = mk(), q2 = mk(), w1 = mk(), w2 = mk();
    const vs = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
    const blur = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, vertexShader: vs,
      uniforms: { t: { value: null }, d: { value: new THREE.Vector2() }, thr: { value: 0 } },
      fragmentShader: `uniform sampler2D t; uniform vec2 d; uniform float thr; varying vec2 vUv;
        vec4 s(vec2 o) { vec4 c = texture2D(t, vUv + o); if (thr > 0.0) c.rgb *= smoothstep(thr, thr + 0.7, max(c.r, max(c.g, c.b))); return c; }
        void main() { gl_FragColor = s(vec2(0.0)) * 0.227 + (s(d * 1.385) + s(-d * 1.385)) * 0.316 + (s(d * 3.231) + s(-d * 3.231)) * 0.0703; }` });
    const mixM = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: vs,
      uniforms: { a: { value: main.texture }, b: { value: h2.texture }, wideBlur: { value: w2.texture }, c: { value: q2.texture }, bloom: { value: 0 }, tilt: { value: 0 }, depthMap:{value:main.depthTexture}, invProjection:{value:new THREE.Matrix4()}, pixel:{value:new THREE.Vector2()}, macro:{value:0}, focal:{value:40}, ao:{value:0}, finish: { value: 0 }, focusY: { value: 0.5 }, edge: { value: 1 }, night: { value: 0 }, sharp: { value: 0 }, keySide: { value: 0 }, vig: { value: 0 }, ovw: { value: 0 } },
      fragmentShader: `uniform sampler2D a; uniform sampler2D b; uniform sampler2D c; uniform float bloom; uniform float tilt; uniform float focusY; uniform float finish; uniform sampler2D depthMap;uniform mat4 invProjection;uniform vec2 pixel;uniform float macro;uniform float focal;uniform float ao; uniform float edge; uniform float night; uniform float sharp; uniform sampler2D wideBlur; uniform float keySide; uniform float vig; uniform float ovw; varying vec2 vUv;
        uniform mat4 plazaFromView;
        uniform float plazaHalfSize;
        vec3 viewPosition(vec2 uv){vec4 v=invProjection*vec4(uv*2.0-1.0,texture2D(depthMap,uv).x*2.0-1.0,1.0);return v.xyz/v.w;}
        void main() {
          vec3 vp=viewPosition(vUv);
          vec3 plazaPoint = (plazaFromView * vec4(vp, 1.0)).xyz;
          vec4 sceneColor = texture2D(a, vUv);
          // Visible points on the display keep their sRGB media colours. The scene depth excludes objects in front.
          if (abs(plazaPoint.z) < 0.015 && all(lessThan(abs(plazaPoint.xy), vec2(plazaHalfSize)))) {
            gl_FragColor = linearToOutputTexel(sceneColor);
            return;
          }
          float defocus = smoothstep(0.16, 0.52, abs(vUv.y - focusY)) * tilt;
          vec4 col = mix(sceneColor, mix(texture2D(b, vUv), texture2D(wideBlur, vUv), smoothstep(0.45, 1.0, defocus)), defocus);
          // the cut edge in silhouette: a thin dark-brown line where a card stands in front of something farther away
          if (edge > 0.0 && texture2D(depthMap, vUv).x < 0.9999) {
            // a silhouette, not a slope: the depth must jump against the plane through the opposite neighbour, so a ground
            // sheet seen at a grazing angle draws no lines
            float dc = -vp.z, far = 0.0;
            for (int i = 0; i < 2; i++) {
              vec2 o = (i == 0 ? vec2(1.0, 0.0) : vec2(0.0, 1.0)) * pixel * 1.25;
              float da = texture2D(depthMap, vUv + o).x >= 0.9999 ? dc * 4.0 : -viewPosition(vUv + o).z;
              float db = texture2D(depthMap, vUv - o).x >= 0.9999 ? dc * 4.0 : -viewPosition(vUv - o).z;
              far = max(far, clamp(((da + db) * 0.5 - dc) / dc * 28.0 - 0.3, 0.0, 1.0));
            }
            col.rgb = mix(col.rgb, mix(vec3(0.15, 0.105, 0.075), vec3(0.05, 0.06, 0.1), night) * col.a, far * edge * (1.0 - defocus) * 0.8);
          }
          float coc=0.0; if(macro>0.0){coc=min(1.0,smoothstep(mix(0.1,0.03,ovw),mix(0.5,0.2,ovw),abs(-vp.z-focal)/focal)*macro*(1.0+0.45*night)); /* darkness hides blur: the night lens opens wider */col=mix(col,mix(texture2D(b,vUv),texture2D(wideBlur,vUv),smoothstep(0.75-0.4*night,1.0,coc)),coc*0.9);}
          // sharpen inside the focus band (the lens's 'sharpen in focus'): crisp cut edges and print where the model is sharp
          if (sharp > 0.0) col.rgb += (col.rgb - texture2D(b, vUv).rgb) * sharp * (1.0 - defocus) * (1.0 - coc); // the macro lens: a shallow band of focus on the landmark
          if(ao>0.0 && texture2D(depthMap,vUv).x<0.9999){
            vec3 normal=normalize(cross(dFdx(vp),dFdy(vp)));float occ=0.0;
            for(int i=0;i<12;i++){float angle=float(i)*2.39996;vec2 off=vec2(cos(angle),sin(angle))*pixel*(3.0+float(i)*1.3);
              vec3 delta=viewPosition(vUv+off)-vp;float len=length(delta);
              occ+=max(0.0,dot(normal,delta/max(len,0.001))-0.12)*(1.0-smoothstep(0.1,3.0,len));
            }
            col.rgb*=1.0-clamp(occ/12.0*2.0,0.0,0.5)*ao*vec3(0.8,0.95,1.15); // contact occlusion in the world's umber, never grey
          }
          vec3 g = texture2D(c, vUv).rgb * bloom;
          col.rgb += g; col.a = clamp(col.a + max(g.r, max(g.g, g.b)), 0.0, 1.0);
          gl_FragColor = vec4(col.rgb / max(col.a, 0.0001), col.a); // tone-map straight colour, then premultiply again
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          float grain=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-0.5;
          // the paper grade: a warm print, the darkest tones in the world's shadow colour (umber by day, navy at night), never neutral grey
          vec3 floorTint = mix(vec3(0.17, 0.11, 0.07), vec3(0.06, 0.08, 0.17), night);
          float lum = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722));
          gl_FragColor.rgb = mix(gl_FragColor.rgb, floorTint + gl_FragColor.rgb * 0.82, (1.0 - smoothstep(0.0, 0.3, lum)) * 0.32 * (1.0 - 0.6 * night)); // the darkest ink is warm, never black
          gl_FragColor.rgb = mix(gl_FragColor.rgb, floorTint * 0.9 + gl_FragColor.rgb * 0.6, (1.0 - smoothstep(0.04, 0.26, lum)) * 0.7 * (1.0 - night)); // near-black prints as dark warm ink
          gl_FragColor.rgb *= mix(vec3(1.01, 1.0, 0.99), vec3(1.0), night); // a whisper of warmth: the light carries the mood, never a filter
          gl_FragColor.rgb *= 1.0 + keySide * (vUv.x - 0.5) * vec3(0.12, 0.07, 0.0) * (1.0 - night);
          gl_FragColor.rgb *= 1.0 - night * smoothstep(0.25, 0.6, lum) * vec3(0.0, 0.03, 0.11); // at night the brightest tones lean amber, like the practicals (blue taken out, nothing pushed to clip) // the lens's falloff: a touch brighter and warmer toward the key side
          gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * gl_FragColor.rgb * (3.0 - 2.0 * gl_FragColor.rgb), 0.5); // a print S-curve: richer darks, clean lights
          gl_FragColor.rgb *= 1.0-(0.2+vig+finish*0.28)*smoothstep(0.2,0.75,length(vUv-0.5)) * vec3(0.97, 1.0, 1.04); // a mild lens vignette
          gl_FragColor.rgb += grain*mix(0.012, 0.018, finish);
          gl_FragColor.rgb *= gl_FragColor.a;
        }` });
    mixM.uniforms.plazaFromView = { value: new THREE.Matrix4() };
    mixM.uniforms.plazaHalfSize = { value: plazaScreenSize / 2 };
    const FOCUS_V = new THREE.Vector3();
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blur); quad.frustumCulled = false;
    const qs = new THREE.Scene(); qs.add(quad); const qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    // what the last completed composite applied, read from the uniforms it was given; the shader prints grain unconditionally
    const applied = { ao: false, dof: false, bloom: false, grain: false };
    const pass = (src, dst, dx, dy, thr) => { quad.material = blur; blur.uniforms.t.value = src.texture; blur.uniforms.d.value.set(dx / dst.width, dy / dst.height); blur.uniforms.thr.value = thr; renderer.setRenderTarget(dst); renderer.render(qs, qc); };
    return {
      target: main,
      // the composite's own programs: the blur draws into a half-size target, the finishing pass onto the screen
      compile() {
        quad.material = blur; renderer.setRenderTarget(h1); const a = compile(qs, qc);
        quad.material = mixM; renderer.setRenderTarget(null); const b = compile(qs, qc);
        return Promise.all([a, b]);
      },
      size(w, h) { main.setSize(w, h); for (const t of [h1, h2, w1, w2]) t.setSize(w >> 1, h >> 1); for (const t of [q1, q2]) t.setSize(w >> 2, h >> 2); },
      // without `blur` the tilt-shift passes are skipped, and by day the glow too
      render(n, focused, focusY, blur) {
        mixM.uniforms.invProjection.value.copy(camera.projectionMatrixInverse);
        mixM.uniforms.keySide.value = -1; mixM.uniforms.ovw.value = active ? 0 : 1; /* the overview spans little depth: its lens ramps sooner */ mixM.uniforms.vig.value = ((active && CLOSE_VIEWS[active]?.vignette) || 0) + ((active && CLOSE_VIEWS[active]?.nightVignette) || 0) * n; // the lens's warm falloff sits on the left of the frame, as in the paper template's key
        mixM.uniforms.pixel.value.set(1/main.width,1/main.height);
        mixM.uniforms.macro.value=q<2 && !journey?(active ? (CLOSE_VIEWS[active]?.dof ?? 1) * (1 + ((CLOSE_VIEWS[active]?.nightDof ?? 1) - 1) * n) : 0.7 * (1 - 0.4 * n)):0; // the overview's lens also focuses in depth, on the point it looks at // per view: the depot's low view keeps its far street legible
        mixM.uniforms.ao.value=q===0?1:0;
        mixM.uniforms.focal.value=camera.position.distanceTo(active?FOCUS_V.copy(closeCamera.focus()):FOCUS_V.set(cam.tx,cam.ty,cam.tz));
        renderer.setRenderTarget(main); renderer.render(scene, camera);
        mixM.uniforms.plazaFromView.value.copy(plazaDisplay.matrixWorld).invert().multiply(camera.matrixWorld);
        const lit = q < 2 && (blur || n > 0.03);
        mixM.uniforms.finish.value = q < 2 ? n : 0; mixM.uniforms.night.value = n; mixM.uniforms.edge.value = q < 2 ? 1 : 0; mixM.uniforms.sharp.value = blur ? 0.6 : 0;
        if (blur) { pass(main, h1, 1, 0, 0); pass(h1, h2, 0, 1, 0); pass(h2, h1, 2.4, 0, 0); pass(h1, h2, 0, 2.4, 0); pass(h2, w1, 3, 0, 0); pass(w1, w2, 0, 3, 0); pass(w2, w1, 5.5, 0, 0); pass(w1, w2, 0, 5.5, 0); }
        if (lit) { pass(blur ? h2 : main, q1, 1.6, 0, mix(3.4, 0.75, n)); pass(q1, q2, 0, 1.6, 0); pass(q2, q1, 3, 0, 0); pass(q1, q2, 0, 3, 0); }
        mixM.uniforms.bloom.value = lit ? mix(0.12, 0.95, n) : 0; mixM.uniforms.tilt.value = blur && !active ? focused : 0; mixM.uniforms.focusY.value = focusY;
        quad.material = mixM; renderer.setRenderTarget(null); renderer.render(qs, qc);
        const u = mixM.uniforms; // recorded only once the composite draw has returned
        applied.ao = u.ao.value > 0; applied.dof = u.macro.value > 0; applied.bloom = u.bloom.value > 0; applied.grain = true;
        return applied;
      }
    };
  })();

  // Shader programs are linked in parallel where the browser can (KHR_parallel_shader_compile) and a part is drawn only once
  // they are ready, so no frame waits on the GPU's compiler (on a phone, seconds for the whole town). A program is keyed by
  // the state that draws it, set here as step() and three's shadow pass set it: the composite's target (no tone mapping
  // there) or the screen, the fog, and for the shadow pass each caster's depth material (WebGLShadowMap.getDepthMaterial).
  const SHADOW_SIDE = { [THREE.FrontSide]: THREE.BackSide, [THREE.BackSide]: THREE.FrontSide, [THREE.DoubleSide]: THREE.DoubleSide };
  const depthTarget = new THREE.WebGLRenderTarget(1, 1), depths = new Map();
  // one stand-in per distinct shadow-pass state; only its program matters, and the shadow pass then finds it built
  const depthFor = m => {
    const side = m.shadowSide ?? SHADOW_SIDE[m.side], scale = m.displacementScale ?? 1, bias = m.displacementBias ?? 0;
    const key = [side, m.map?.uuid, m.alphaMap?.uuid, m.alphaTest, m.displacementMap?.uuid, scale, bias, m.wireframe].join('|');
    if (!depths.has(key)) {
      depths.set(key, new THREE.MeshDepthMaterial({
        depthPacking: THREE.RGBADepthPacking, side, map: m.map ?? null, alphaMap: m.alphaMap ?? null,
        alphaTest: m.alphaTest, displacementMap: m.displacementMap ?? null, displacementScale: scale,
        displacementBias: bias, wireframe: m.wireframe ?? false
      }));
    }
    return depths.get(key);
  };
  // resolves when the programs are linked, or after 5 s whatever happened (a lost context, a driver that never answers):
  // the part is then drawn as before, building its programs in the frame
  function compileFor(root) {
    const target = renderer.getRenderTarget(), fog = scene.fog, ready = [], swapped = [];
    try {
      renderer.setRenderTarget(post && q < 3 ? post.target : null); scene.fog = q < 3 ? streetFog : null;
      ready.push(compile(root, camera, scene));
      if (root === scene && post && q < 3) ready.push(post.compile());
      root.traverse(o => {
        const m = o.material;
        if (!o.isMesh || !o.castShadow || !m || Array.isArray(m)) return;
        swapped.push([o, m]); o.material = o.customDepthMaterial ?? depthFor(m);
      });
      renderer.setRenderTarget(depthTarget);
      ready.push(compile(root, camera, scene));
    } catch {}
    finally {
      for (const [o, m] of swapped) o.material = m;
      try { renderer.setRenderTarget(target); } catch {}
      scene.fog = fog;
    }
    let timeout;
    return Promise.race([Promise.all(ready), new Promise(resolve => { timeout = setTimeout(resolve, 5000); })])
      .catch(() => {}).finally(() => clearTimeout(timeout));
  }

  /* ---------- camera ---------- */
  const cam = reduced ? { ...OVERVIEW } : { ...OVERVIEW, d: 300, az: OVERVIEW.az - 0.55, pol: 0.7 }, goal = { ...OVERVIEW };
  const inset = { r: 0, b: 0 }, insetGoal = { r: 0, b: 0 };
  let W = 1, H = 1, active = null, hovered = null, lastInput = -1e9, userMoved = false, paused = false, nightGoal = night ? 1 : 0;
  const api = { sites: SITES, onSelect: null, onHover: null, onFrame: null };

  // the close view's framing, orbit, zoom and settling live in close-camera.js; the overview's camera stays here
  const closeCamera = createCloseCamera(SITES);
  const viewNow = { width: 1, height: 1, insetRight: 0, insetBottom: 0 }, viewSettled = { ...viewNow };
  const viewport = (into, edges) => { into.width = W; into.height = H; into.insetRight = edges.r; into.insetBottom = edges.b; return into; };
  const place = (orbit = cam) => {
    // keep the subject inside the part of the canvas that panels leave free
    const dist = orbit.d * clamp(Math.max(1.5 * H / Math.max(1, W - Math.abs(inset.r)), H / Math.max(1, H - inset.b)), 1, 3.2);
    const sp = Math.sin(orbit.pol);
    camera.position.set(orbit.tx + dist * sp * Math.sin(orbit.az), orbit.ty + dist * Math.cos(orbit.pol), orbit.tz + dist * sp * Math.cos(orbit.az));
    camera.fov = 26; camera.near = 8;
    if (active) {
      camera.near = 0.12;
      const { fov, eye, look } = closeCamera.pose(viewport(viewNow, inset));
      camera.fov = fov; camera.position.set(eye.x, eye.y, eye.z); camera.lookAt(look.x, look.y, look.z);
    } else camera.lookAt(orbit.tx, orbit.ty, orbit.tz);
    camera.updateProjectionMatrix();
    camera.setViewOffset(W, H, inset.r / 2, inset.b / 2, W, H);
    camera.updateMatrixWorld();
  };
  api.resize = () => {
    const r = canvas.getBoundingClientRect(); W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));
    renderer.setSize(W, H, false); camera.aspect = W / H; camera.updateProjectionMatrix();
    const pr = renderer.getPixelRatio(); post?.size(Math.floor(W * pr), Math.floor(H * pr));
  };
  api.setInsets = (r, b) => { insetGoal.r = r; insetGoal.b = b; };
  // quality steps down when frames run long (a busy or older machine) and stays there; `quality` fixes a level
  const auto = quality == null; let q = -1, renderProfile, qAcc = 0, qN = 0, slow = 0, qHold = performance.now() + 2500, frame = 0;
  const setQuality = (n, lowResolution = false) => {
    n = clamp(Math.round(n), 0, QUALITY.length - 1);
    const c = lowResolution ? LOW_RESOLUTION : QUALITY[n];
    if (n === q && renderProfile === c) return;
    q = n; renderProfile = c;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, c.pr));
    if (sun.shadow.mapSize.x !== c.sh) { sun.shadow.mapSize.set(c.sh, c.sh); sun.shadow.map?.dispose(); sun.shadow.map = null; }
    renderer.shadowMap.autoUpdate = c.every === 1; api.resize();
  };
  api.setQuality = setQuality;
  api.setWeather = value => { weather=value; updateApron(); U.cloud.value=value==='clear'?0.35:1; U.wet.value=value==='rain'?1:0; U.snow.value=value==='snow'?1:0; };
  api.setNight = v => { if (v && !nightGoal) U.district.value = reduced ? 100 : 0; nightGoal = typeof v === 'number' ? clamp(v,0,1) : v ? 1 : 0; };
  api.focus = id => {
    active = id && SITES[id] ? id : null; userMoved = false;
    const target = CAREER_END[active];
    // On the return trip the lit end starts beyond the selected stop.
    const span = trace.s > CAREER_END.logistics ? careerFrames.tidk : careerFrames[active];
    const route = !reduced && target !== undefined && target !== trace.to ? span : null;
    closeCamera.select(active, route);
    updatePlazaScreen();
    storyNow.id = active && STORY[active] ? active : null; storyNow.w = 0;
    if (active) { const s = SITES[active]; Object.assign(goal, { tx: s.x, ty: Math.min(s.h * 0.42, 20), tz: s.z, d: s.d, az: nearestAngle(s.az, cam.az), pol: 0.98 }); activeRing.position.set(s.x, 0.36, s.z); }
    else Object.assign(goal, OVERVIEW, { az: nearestAngle(OVERVIEW.az, cam.az) });
    activeRing.visible = active === 'data';
    if (reduced) { story(t); flow(t); }
  };
  api.beginOpening = () => { yearGoal = Y0; gw.fill(1); grow(1); settle(); };
  api.setYear = y => { yearGoal = clamp(Math.round(y ?? YN), Y0, YN); };
  const nearestAngle = (a, ref) => a + Math.round((ref - a) / (Math.PI * 2)) * Math.PI * 2;
  const VP = new THREE.Vector3(), BOX3 = new THREE.Box3();
  // the career trace for checks: the head along the line, and where it is on screen and whether anything stands in front of it
  const railRay = debug ? new THREE.Raycaster() : null, RP = new THREE.Vector3();
  const railState = () => {
    const descent = closeCamera.approachProgress();
    const result = { head: trace.s, to: trace.to, ends: { ...CAREER_END }, moving: trace.u < 1, descent, held: descent === 0,
      lit: careerU.lit.value, base: careerU.base.value, visible: careerLine.visible };
    if (debug) {
      const p = sample(loop, firstStop + trace.s, 0, TRAMR);
      careerLine.localToWorld(RP.set(p.x, 0, p.z));
      railRay.set(camera.position, VP.copy(RP).sub(camera.position).normalize());
      railRay.far = camera.position.distanceTo(RP) - 0.3;
      result.blocked = railRay.intersectObjects(scene.children, true).some(h => h.object.isMesh && h.object.visible);
      VP.copy(RP).project(camera);
      result.screen = { x: (VP.x + 1) * W / 2, y: (1 - VP.y) * H / 2, inFrame: Math.abs(VP.x) <= 1 && Math.abs(VP.y) <= 1 && Math.abs(VP.z) <= 1 };
    }
    return result;
  };
  api.mechanismPoint = (id,index=0) => {
    const mesh=mechanisms[id]?.[index];if(!mesh)return null;
    BOX3.setFromObject(mesh).getCenter(VP);VP.project(camera);return {x:(VP.x*0.5+0.5)*W,y:(-VP.y*0.5+0.5)*H};
  };
  api.project = (id, anchor = 'label') => {
    const s = SITES[id];
    if (anchor === 'facade') {
      const [dx, y, dz] = signs[id] ?? (id === 'tidk' ? [-4, 4.52, 3.16] : [0, 3, 4]);
      VP.set(s.x + dx, y, s.z + dz);
    } else VP.set(s.x, s.h, s.z);
    VP.project(camera);
    return { x: (VP.x * 0.5 + 0.5) * W, y: (-VP.y * 0.5 + 0.5) * H, z: VP.z };
  };

  /* ---------- pointer ---------- */
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const stopAt = (cx, cy) => {
    const r = canvas.getBoundingClientRect();
    ndc.set((cx - r.left) / r.width * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hits = ray.intersectObjects(scene.children, true).filter(h=>h.object.visible), hit = hits[0];
    // the active landmark's mechanism is reachable through the fittings just in front of it (the depot's awning over its
    // shutter, seen from above): within 4 units of the first hit, never through a whole building
    const mech = active && hits.find(h => h.object.userData.mechanism === active && h.distance - hit.distance < 4);
    const target = hit?.object === plazaDisplay ? plazaDisplay : mech?.object ?? null;
    if (mechanismHover !== target) {
      mechanismHover = target;
      syncPlazaControl();
    }
    if (!hit) return null;
    if (hit.object.isInstancedMesh && hit.object.userData.stops) return hit.object.userData.stops[hit.instanceId] || null;
    for (let o = hit.object; o; o = o.parent) if (o.userData.stop) return o.userData.stop;
    return null;
  };
  api.stopAt = stopAt;
  const ptrs = new Map(); let drag = null, pinch = 0;
  const setHover = id => { if (id === hovered) return; hovered = id; hoverRing.visible = !!id && id !== active; if (id) hoverRing.position.set(SITES[id].x, 0.36, SITES[id].z); canvas.style.cursor = id ? 'pointer' : ''; api.onHover?.(id); };
  api.setHover = setHover;
  // The walk borrows this renderer and its one frame loop. Leave the orbit in
  // place underneath it, including a hand-panned or zoomed view.
  const streetPlan = () => ({ plots, trees, lampList, benches, parked, stops: STOPS, signalHeads });
  if (debug) api.streetPlan = streetPlan;
  api.holdMap = () => {
    mapHeld = true;
    for (const id of ptrs.keys()) if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    ptrs.clear(); drag = null; pinch = 0;
    mechanismHover = null; setHover(null); syncPlazaControl();
    Object.assign(goal, cam);
    // The panel may still be sliding away. Finish its lens offset before
    // projecting a landing so the chosen street stays under the pointer.
    Object.assign(inset, insetGoal);
    place();
  };
  api.beginWalk = (createWalk, ui) => {
    return journey = createWalk({
      ...ui, canvas, scene, camera, sites: SITES, pick: stopAt,
      terrain: streetPlan(), model, roofs: GAB, showMap: () => place(OVERVIEW),
      vehicles: V, tram: TRAM, tramLine, tramState: TS, section: SECT, turn: TURN, azimuth: cam.az,
    });
  };
  api.endWalk = () => {
    if (!mapHeld) return;
    mapHeld = false;
    journey?.dispose(); journey = null;
    mechanismHover = null; syncPlazaControl(); lastInput = performance.now();
    place();
  };
  if (debug) api.projectStreet = (x, z) => {
    VP.set(x, 0.2, z).project(camera);
    return { x: (VP.x + 1) * W / 2, y: (1 - VP.y) * H / 2 };
  };
  canvas.addEventListener('pointerdown', e => {
    if (mapHeld) return;
    ptrs.set(e.pointerId, [e.clientX, e.clientY]); canvas.setPointerCapture(e.pointerId); lastInput = performance.now();
    drag = { x: e.clientX, y: e.clientY, moved: 0, pan: e.button === 2 || e.shiftKey };
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); }
  });
  canvas.addEventListener('pointermove', e => {
    if (mapHeld) return;
    if (!ptrs.has(e.pointerId)) { if (e.pointerType === 'mouse') { const id = stopAt(e.clientX, e.clientY); setHover(id); canvas.style.cursor = id ? 'pointer' : ''; } return; }
    lastInput = performance.now();
    const prev = ptrs.get(e.pointerId), dx = e.clientX - prev[0], dy = e.clientY - prev[1];
    ptrs.set(e.pointerId, [e.clientX, e.clientY]);
    if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()], dist = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (pinch) { if (active) closeCamera.zoomBy(pinch / dist); else goal.d = clamp(goal.d * pinch / dist, 48, 270); }
      pinch = dist; if (drag) drag.moved = 99; userMoved = true; return;
    }
    if (!drag) return;
    drag.moved += Math.abs(dx) + Math.abs(dy);
    if (drag.moved < 6) return;
    userMoved = true;
    if (active) closeCamera.turn(-dx * 0.0055, dy * 0.004, viewport(viewSettled, insetGoal));
    else if (drag.pan) {
      const k = cam.d / 620, c = Math.cos(cam.az), s = Math.sin(cam.az);
      goal.tx = clamp(goal.tx - (dx * c + dy * s) * k, -55, 55); goal.tz = clamp(goal.tz - (-dx * s + dy * c) * k, -46, 46);
    } else {
      goal.az -= dx * 0.0055;
      goal.pol = clamp(goal.pol - dy * 0.004, OVERHEAD, LOW_ANGLE);
    }
  });
  const up = e => {
    if (!ptrs.delete(e.pointerId)) return;
    if (ptrs.size < 2) pinch = 0;
    if (drag && drag.moved < 6 && e.type === 'pointerup') {
      const id=stopAt(e.clientX,e.clientY);
      if(mechanismHover) mechanismHover.userData.activate();
      else api.onSelect?.(id);
    }
    if (!ptrs.size) drag = null;
  };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('pointerleave', () => { mechanismHover=null;setHover(null);syncPlazaControl(); });
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  // framed on the page (compact), the wheel scrolls the page; full screen, it zooms the city
  let compact = false;
  api.setCompact = v => { compact = !!v; };
  canvas.addEventListener('wheel', e => { if (compact || mapHeld) return; e.preventDefault(); lastInput = performance.now(); userMoved = true; const f = Math.exp(e.deltaY * 0.0012); if (active) closeCamera.zoomBy(f); else goal.d = clamp(goal.d * f, 48, 270); }, { passive: false });
  if (debug) api.sound = () => ({ state: paperSound.ctx?.state ?? 'locked', flaps: paperSound.count }); // whether the paper flap played (for checks)
  if (debug) api.folk = () => folkList.map((w, i) => ({ i, x: w.x, z: w.z, amp: w.amp, sit: w.sit })); // where the figures are (for checks)
  api.look = (o, cut) => { Object.assign(goal, o); if (cut) Object.assign(cam, o); userMoved = true; lastInput = performance.now(); }; // point the camera anywhere (used by the checks)
  api.nudge = (daz, dzoom) => { lastInput = performance.now(); if (active) { closeCamera.turn(daz, 0, viewport(viewSettled, insetGoal)); closeCamera.zoomBy(dzoom); return; } goal.az += daz; goal.d = clamp(goal.d * dzoom, 48, 270); };

  /* ---------- frame ---------- */
  const streetFog=new THREE.FogExp2('#eee9df',0.001);
  const fogDay = new THREE.Color('#eee9df'), fogNight = new THREE.Color('#26364e');
  const c1 = new THREE.Color();
  let last = performance.now(), t = reduced ? 7.3 : 0, raf = 0, clockAt = 0, tilt = 0.6;
  model.matrixAutoUpdate = !!reduced; if (!reduced) model.matrix.makeScale(1, 0.001, 1);
  let introLight = false, unfolded = reduced;
  api.setIntroLight = v => { introLight = v; };
  const applyLight = () => {
    const n = U.night.value;
    const fill = introLight ? n : 0;
    hemi.color.copy(c1.copy(DAY.sky).lerp(NIGHT.sky, n)); hemi.groundColor.copy(c1.copy(DAY.ground).lerp(NIGHT.ground, n)); hemi.intensity = mix(0.32, 0.45, n) + fill * 0.4; scene.environmentIntensity = mix(0.5, 0.1, n) + fill * 0.18;
    sun.color.copy(c1.copy(DAY.sun).lerp(NIGHT.sun, n)); sun.intensity = mix(3.1, 0.55, n);
    sun.position.set(mix(70, -55, n), mix(105, 130, n), mix(85, 60, n));
    const overcast = weather === 'clear' ? 0 : weather === 'cloudy' ? 0.65 : 1;
    setPaperLight(n, overcast);
    sun.color.lerp(c1.set('#c4d4e8'), overcast * (1-n) * 0.65);
    sun.intensity *= mix(1, 0.2, overcast * (1-n));
    hemi.intensity += overcast * (1-n) * 0.65;
    scene.environmentIntensity += overcast * (1-n) * 0.18;
    sun.shadow.intensity = mix(1, 0.25, overcast);
    // Sunset changes the scene only; UI theme and explicit theme choices stay independent.
    const dusk = 4*n*(1-n);
    sun.color.lerp(c1.set('#ffb575'), dusk * (1-overcast));
    sun.position.y = mix(sun.position.y, 24, dusk);
    renderer.toneMappingExposure = mix(1.22, 2.9, n) * (1 + ((active ? CLOSE_VIEWS[active]?.nightExposure : 0.7) || 1) * n - n); // a close view may open the lens a little after dark
    fillLight.intensity = mix(0.85, 0.75, n) * (1 - overcast * 0.4); // at night a cool moon fill keeps the print readable
    fillLight.color.set(0xf7dfc0).lerp(c1.set('#a1aad2'), n); // an indigo moon, as the night palette asks
    for (const g of glows) g.m.emissiveIntensity = mix(g.day, g.k, n);
    moon.material.opacity = n * (weather==='clear' ? 0.85 : weather==='cloudy' ? 0.25 : 0);
    moon.visible = moon.material.opacity > 0.01;
    lampMat.size = 2.6; lampMat.opacity = n * 0.9; poolMat.opacity = n * 0.6;
  };
  const advanceSimulation = dt => {
    if (!reduced) t += dt;
    U.time.value = t;
    const k = reduced ? 1 : 1 - Math.exp(-dt * 2.6);
    if (nightGoal) U.district.value += reduced ? 100 : dt;
    U.night.value += (nightGoal - U.night.value) * (reduced ? 1 : 1 - Math.exp(-dt * 2.2));
    applyLight();
    // traffic and overlays follow the selection
    storyNow.w += ((storyNow.id ? 1 : 0) - storyNow.w) * k;
    const grew = grow(reduced ? 1 : 1 - Math.exp(-dt * 3)); // data drives only once there is a lakehouse, answers once there is an agent
    amb.blue += ((active === 'data' ? SHARE : storyNow.id ? 0.5 : 1) - amb.blue) * k;
    amb.gold += ((active === 'data' || storyNow.id ? 0.4 : 1) - amb.gold) * k;
    traceStep(dt, k);
    if (!reduced) for (const f of tick) f(t); else if (grew) { tram(t); flow(t); walk(t); }
    if (grew) settle();
    updatePoints(t);
  };
  if (debug) api.advance = seconds => {
    if (reduced || paused) throw new Error('Simulation must be running');
    const steps = Math.ceil(clamp(seconds,0,30)*60);
    for(let i=0;i<steps;i++) advanceSimulation(1/60);
  };
  // The finishing decisions of the last rendered frame, read at the render seam from what the passes were given (the
  // compositor's record, scene environment and fog, rain visibility, surface-shader uniforms), never re-derived from
  // quality or view. All false until the first frame is drawn. `dof` is the macro depth lens, not the overview's
  // screen-space tilt band. The depot apron's rain colour is a material choice of the weather, not the quality-gated
  // wet-surface shader, and is not reported as `wet`.
  const glContext = renderer.getContext();
  const effects = { ao: false, dof: false, environment: false, bloom: false, grain: false, rain: false, haze: false, wet: false };
  const recordEffects = finish => {
    effects.ao = !!finish?.ao; effects.dof = !!finish?.dof; effects.bloom = !!finish?.bloom; effects.grain = !!finish?.grain;
    effects.environment = !!studioEnvironment && scene.environment === studioEnvironment;
    effects.rain = rain.visible;
    effects.haze = !!scene.fog;
    effects.wet = U.detail.value > 0 && U.wet.value > 0; // the surface shader's wet term is uDetail * uWet * ...
  };
  const step = now => {
    if (paused) return;
    raf = requestAnimationFrame(step);
    const ms = now - last, dt = clamp(ms / 1000, 0, 0.05); last = now;
    renderer.info.reset();
    if (auto && now > qHold && renderProfile !== LOW_RESOLUTION) {
      // The usual average discards isolated stalls. On software WebGL almost
      // every frame can exceed 250 ms, so the average alone never catches up.
      slow = ms > 100 ? slow + 1 : Math.max(0, slow - 1);
      // Keep the existing render target. Switching from the compositor to
      // direct rendering here would recompile the scene on an overloaded GPU.
      if (slow >= 5) setQuality(Math.max(q, 2), true);
      else if (ms < 250 && q < 3) {
        qAcc += ms;
        if (++qN === 50) {
          if (qAcc / qN > 21) { setQuality(q + 1); qHold = now + 1500; }
          qAcc = qN = 0;
        }
      }
    }
    if (renderProfile.every > 1) renderer.shadowMap.needsUpdate = frame++ % renderProfile.every === 0;
    const k = reduced ? 1 : 1 - Math.exp(-dt * 2.6);
    if (!reduced && !active && !mapHeld && !userMoved && now - lastInput > 2500) goal.az += dt * 0.022;
    for (const key in cam) {
      cam[key] += (goal[key] - cam[key]) * k;
      // Subpixel arrival, including at the closest supported view. Retargets
      // always start from cam; no queued transition or elapsed-time restart.
      const epsilon = key === 'az' || key === 'pol' ? 0.000001 : 0.0001;
      if (Math.abs(goal[key] - cam[key]) < epsilon) cam[key] = goal[key];
    }
    closeCamera.settle(k);
    for (const key in inset) {
      inset[key] += (insetGoal[key] - inset[key]) * k;
      if (Math.abs(insetGoal[key] - inset[key]) < 0.01) inset[key] = insetGoal[key];
    }
    advanceSimulation(dt);
    closeCamera.advanceApproach(dt, trace.u >= 1, reduced);
    if (now - clockAt > 20000) { clockAt = now; clockDraw?.(); }
    unfolded ||= t >= 2.2 || reduced || mapHeld;
    if (!unfolded) { const u = clamp(t / 1.5, 0, 1); model.matrixAutoUpdate = false; model.matrix.identity(); fold(model.matrix.elements, model.matrix.elements.slice(), 0, -5, (1 - flap(u)) * Math.PI / 2 * 0.98); tableShadow.material.opacity = 0.32 * u; } // the page opens on its crease
    else if (!model.matrixAutoUpdate) { model.matrixAutoUpdate = true; model.updateMatrix(); }
    if(active && q<3) loadStudio();
    scene.environment=!!active && q<3 && studioEnvironment ? studioEnvironment : originalEnvironment;
    if(!!active && q<3) {scene.environmentIntensity=0.28;sun.intensity*=0.75;}
    beyond.visible=true; tableShadow.visible=false;
    beyond.material.color.copy(BEYOND_CLOSE); // the printed ground runs past every edge of every view; under the page's words it is a pale sheet
    U.detail.value=q<3?1:0;
    dispatchLight.intensity = active === 'logistics' ? U.night.value * 5.0 * gw[BORN.logistics-Y0] : 0;
    stationLight.intensity = q < 3 ? U.night.value * 6 : 0;
    steam.visible=q<3;umbrellas.visible=weather==='rain';
    rain.visible=q<2 && (weather==='rain'||weather==='snow');
    rain.geometry.setDrawRange(0,q===0?1000:500);
    streetFog.color.copy(fogDay).lerp(fogNight, U.night.value);
    // Keep the centre legible at every zoom: exp2 transmittance is exp(-(density*distance)^2).
    // Overview haze is ~27%, rather than an opaque layer in front of the whole maquette.
    const haze = weather==='fog' ? 0.56 : weather==='rain'||weather==='snow' ? 0.22 : weather==='cloudy' ? 0.16 : 0.09;
    streetFog.density = haze / Math.max(48, cam.d);
    scene.fog=q<3 ? streetFog : null;
    for(const meshes of Object.values(mechanisms))for(const mesh of meshes) mesh.scale.setScalar(mesh===mechanismHover?1.035:1); // the years view folds them (settle), nothing scales
    updateSignals();
    place();
    if (journey) {
      const street = journey.update(dt, reduced, U.night.value, weather, clamp(ms / 1000, 0, 0.25));
      streetFog.density = mix(streetFog.density, weather === 'fog' ? 0.033 : 0.009, street);
      hemi.intensity += street * 0.16;
      fillLight.intensity += street * 0.18;
      lampMat.size = mix(2.6, 1.28, street);
      lampMat.opacity *= 1 - street * 0.32;
    }
    fillLight.position.copy(camera.position).add(V_UP30);
    tilt += ((active ? 0.85 : 1.0) - tilt) * k;
    let finish = null; // the direct path runs no composite
    if (post && q<3) finish = post.render(U.night.value, tilt, 0.5 + inset.b / 2 / H, renderProfile.blur && !journey); else renderer.render(scene, camera);
    // only a completed draw is recorded: a throwing frame, or one whose context was lost (Three's render() then returns
    // without drawing; the GL flag flips before the 'webglcontextlost' event), leaves the previous record
    if (!glContext.isContextLost()) recordEffects(finish);
    api.onFrame?.();
  };
  api.setReducedMotion = v => {
    reduced = v;
    resetPlazaPlayback();
    if (v) { for (const f of tick) f(t); model.matrixAutoUpdate = true; model.updateMatrix(); }
  };
  api.setPaused = v => {
    if (paused === v) { updatePlazaScreen(); return; }
    paused = v; updatePlazaScreen(); last = performance.now();
    if (paused) cancelAnimationFrame(raf);
    else if (started) raf = requestAnimationFrame(step);
  };
  api.dispose = () => {
    api.endWalk();
    started = true; cancelAnimationFrame(raf); disposePlazaFilm();
    for (const material of depths.values()) material.dispose();
    depthTarget.dispose(); renderer.dispose();
  };
  api.state = () => ({
    mechanism: { hover: mechanismHover?.userData.mechanism || null, states: { ...mechanismState } },
    life: {
      dogPositions: folkList.slice(12, 16).map(w => [w.x, w.y, w.z]), stoopPositions: stoops.filter((_, i) => i % 3 === 0),
      dogs: 4, stoops: stoops.filter((_, i) => i % 3 === 0).length,
      signals: signalHeads.map(({ x, z, hx, hz, state }) => ({ x, z, hx, hz, state }))
    },
    weather, reducedMotion: reduced, quality: q, rainTime: U.time.value, street: !!active, walk: journey?.state() ?? null,
    environmentReady: !!studioEnvironment, effects: { ...effects }, eye: camera.position.toArray(),
    render: { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, geometries: renderer.info.memory.geometries, programs: renderer.info.programs?.length },
    traffic: {
      tramVisits: [...tramVisits], stops: STOPS.map(({ label, s }) => ({ label, s })),
      maxSpeed: Math.max(...V.filter(c => !c.off).map(c => c.v)), cars: V.filter(c => !c.off).length,
      stopped: V.filter(c => !c.off && c.v < 0.2).length,
      speed: V.reduce((a, c) => a + c.v, 0) / Math.max(1, V.filter(c => !c.off).length),
      locks: locks.size, tramAt: [TS.x, TS.z, TS.s], crossing: PED.length, people: folkList.length, tram: TS.v,
      turnout: {
        track: tramLine.current, request: tramLine.requested, locked: tramLine.occupied(TS),
        lit: approachLights.findIndex(o => o.visible), clearPanel, requestedPanel
      }
    },
    active, hovered, cam: { ...cam }, goal: { ...goal }, orbit: closeCamera.orbit(),
    lighting: { fogColor: streetFog.color.getHexString(), fogDensity: streetFog.density, sun: sun.intensity, fill: hemi.intensity },
    night: U.night.value, boxes: BOX.count + WIN.count, story: storyNow.id,
    year: yearGoal, standing: Object.keys(BORN).filter(id => gw[BORN[id] - Y0] === 1), rail: railState()
  });
  if (reduced) for (const f of tick) f(t);
  // Measure synchronous construction only, excluding downloads. On very slow
  // machines start on the direct path before any shader programs are linked.
  const slowBuild = auto && performance.now() - buildStart > 1000;
  const mobile = (window.devicePixelRatio || 1) > 2 || (navigator.hardwareConcurrency || 8) <= 4;
  setQuality(quality ?? (slowBuild ? 3 : mobile ? 1 : 0), slowBuild);
  applyLight(); place();
  // The first frame is drawn once the town's programs are linked (in parallel: the page stays responsive meanwhile);
  // where the browser links one program at a time they are ready at once.
  let started = false;
  const start = () => { if (started) return; started = true; last = performance.now(); if (!paused) raf = requestAnimationFrame(step); };
  setTimeout(() => compileFor(scene).then(start, start));
  return api;
}
