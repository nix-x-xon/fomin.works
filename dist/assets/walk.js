// Loaded on the first request to walk. The map, picker, input listeners and
// skyline all belong to a single visit, with no second renderer or frame loop.
import * as THREE from './vendor/three.module.min.js';
import { createWalkMap } from './walk-map.js';
import { attachWalkInput } from './walk-input.js';
import { markStreets, streetView } from './walk-view.js';
import { createWalkTraffic } from './walk-traffic.js';

export function createWalk(options) {
  const { stage, canvas, scene, camera, terrain, model, roofs, azimuth, sites, pick, end, visit } = options;
  const map = createWalkMap(terrain);
  const traffic = createWalkTraffic(options);
  const { clear } = traffic;
  const stopMarking = markStreets(scene, map.lines);
  const controller = new AbortController();
  const on = (el, type, fn) => el.addEventListener(type, fn, { signal: controller.signal });
  const $ = sel => stage.querySelector(sel);
  const ui = $('#walkUI').content.firstElementChild.cloneNode(true);
  stage.append(ui);
  const exitButton = $('#walkExit'), start = $('#walkStart'), nearby = $('#walkNearby');
  const marker = $('#walkMarker'), figure = $('#walkFigure'), arrow = $('.walk-heading');
  const close = $('#closeBtn'), closeLabel = close.title;
  const description = canvas.getAttribute('aria-label');
  const touch = matchMedia('(any-pointer: coarse)');
  const focus = el => el.focus({ preventScroll: true });
  function setPhase(phase) {
    stage.dataset.walk = phase;
    canvas.toggleAttribute('inert', ['reading', 'entering', 'leaving'].includes(phase));
    if (phase === 'walking') {
      canvas.setAttribute('aria-label', 'Street view. Select a building or use Enter when a nearby landmark is shown.');
      canvas.setAttribute('aria-describedby', 'walkHelp');
    } else {
      canvas.setAttribute('aria-label', phase === 'choosing' || phase === 'dragging'
        ? 'Street map. Choose a highlighted street or the marked starting point.'
        : 'Street view');
      canvas.removeAttribute('aria-describedby');
    }
  }
  const cancel = () => end();
  const setExit = text => { exitButton.querySelector('span').textContent = text; };
  let landing = null, view = null, input = null, landmark = null, progress = 0;
  let markerPoint = null, origin = null, wideMap = false;
  setExit('Cancel');
  exitButton.hidden = false;
  close.title = 'Back to walk';
  close.setAttribute('aria-label', close.title);
  $('.walk-roads').setAttribute('d', map.lines.map(line => 'M' + line.join('L')).join(''));
  const ray = new THREE.Raycaster(), point = new THREE.Vector3();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.2);
  const ndc = new THREE.Vector2();
  const snap = from => from && map.snap(from.x, from.z, from.radius, from.angle ?? azimuth, clear);

  const hits = [];
  function ground(x, y, keyboard = false) {
    const rect = canvas.getBoundingClientRect();
    if (x < rect.left || y < rect.top || x > rect.right || y > rect.bottom || !rect.width || !rect.height) return null;
    ndc.set((x - rect.left) * 2 / rect.width - 1, 1 - (y - rect.top) * 2 / rect.height);
    ray.setFromCamera(ndc, camera);
    if (!ray.ray.intersectPlane(plane, point)) return null;
    const target = { x: point.x, z: point.z, radius: 10 };
    // The keyboard default searches around the centre of the frame. A real
    // pointer must reach the street itself, never a roof in front of it.
    if (keyboard) return target;
    if (!map.onLand(point.x, point.z) || document.elementFromPoint(x, y) !== canvas) return null;
    ray.far = ray.ray.origin.distanceTo(point) - 0.1;
    // At close zoom a world-space radius of three can reach across a whole
    // building on screen. Cap snapping at about 30 CSS pixels.
    target.radius = Math.min(3, 60 * ray.far * Math.tan(camera.fov * Math.PI / 360) / rect.height);
    hits.length = 0;
    ray.intersectObject(model, true, hits);
    // Ordinary pitched roofs opt out of landmark picking but do obscure streets.
    THREE.InstancedMesh.prototype.raycast.call(roofs, ray, hits);
    return hits.some(h => h.object.visible && h.object.material.colorWrite && h.point.y > 0.55) ? null : target;
  }

  function showLanding(target, pointer) {
    landing = target;
    marker.hidden = !target;
    markerPoint = pointer;
    const { width, height, left, top } = canvas.getBoundingClientRect();
    let x, y;
    if (target) {
      point.set(target.x, 0.2, target.z).project(camera);
      x = (1 + point.x) * width / 2;
      y = (1 - point.y) * height / 2;
      marker.style.transform = `translate(${x}px, ${y}px)`;
      point.set(target.x - Math.sin(target.yaw), 0.2, target.z - Math.cos(target.yaw)).project(camera);
      const angle = Math.atan2((1 + point.x) * width / 2 - x, y - (1 - point.y) * height / 2);
      marker.firstElementChild.style.transform = `rotate(${angle}rad)`;
    }
    figure.hidden = !(target || pointer);
    if (pointer) { x = pointer.x - left; y = pointer.y - top; }
    figure.style.transform = `translate(${x ?? 0}px, ${y ?? 0}px)`;
    figure.classList.toggle('invalid', !target);
  }

  function markStart() {
    const { left, top, width, height } = canvas.getBoundingClientRect();
    origin = ground(left + width / 2, top + height / 2, true);
    let target = snap(origin);
    if (target) point.set(target.x, 0.2, target.z).project(camera);
    // A close, panned map may show nothing but water or a rooftop. Frame
    // the square for selection without overwriting the visitor's orbit.
    if (!target || Math.abs(point.x) > 0.85 || Math.abs(point.y) > 0.62) {
      wideMap = true;
      options.showMap();
      origin = { x: -9, z: 9, radius: 6, angle: -Math.PI / 2 };
      target = snap(origin);
    }
    showLanding(target);
    start.textContent = wideMap ? 'Main Square' : 'Start here';
  }

  function choose() {
    setPhase('choosing');
    $('#walkPrompt').textContent = 'Choose a highlighted street';
    markStart();
    focus(start);
  }

  function land(target) {
    if (!target || view) return;
    if (!clear(target.x, target.z)) return choose();
    landing = target;
    view = streetView({ scene, camera, map, clear, landing });
    stopMarking();
    setExit('Exit walk');
    setPhase('entering');
    focus(exitButton);
  }

  // This includes the buffered press/move/release from the initial import.
  function track(pointer) {
    if (!pointer || (pointer.up && !pointer.moved)) return choose();
    if (stage.dataset.walk !== 'dragging') {
      setPhase('dragging');
      $('#walkPrompt').textContent = 'Drop on a highlighted street';
    }
    origin = pointer.moved ? ground(pointer.x, pointer.y) : null;
    if (pointer.moved) showLanding(snap(origin), pointer);
    else showLanding(null);
    if (pointer.up) landing ? land(landing) : cancel();
  }

  function exit() {
    if (!view) return cancel();
    if (stage.dataset.walk === 'leaving') return;
    input?.dispose();
    input = null;
    setPhase('leaving');
    focus(exitButton);
  }

  on(exitButton, 'click', exit);
  on(start, 'click', () => land(landing));
  on($('#expandedThemeBtn'), 'click', () => {
    if (input) focus(canvas);
  });
  on(canvas, 'click', e => {
    if (stage.dataset.walk !== 'choosing') return;
    const target = snap(ground(e.clientX, e.clientY));
    if (target) land(target);
    else $('#walkPrompt').textContent = 'Choose a blue street';
  });
  const interact = () => { if (landmark) visit(landmark); };
  on(nearby, 'click', interact);

  function instructions() {
    $('#walkHelp').textContent = touch.matches ? 'Use the pad to move · Drag to look' : 'WASD to move · Drag to look · Esc to exit';
  }
  on(touch, 'change', instructions);
  instructions();

  // A named button gives touch and keyboard users the same destination as
  // clicking the building. A small margin keeps names steady at a crossing.
  const entries = Object.entries(sites);
  let lastX, lastZ, lastYaw;
  function locate() {
    const { x, z } = view.position;
    if (x === lastX && z === lastZ && view.yaw === lastYaw) return;
    lastX = x; lastZ = z; lastYaw = view.yaw;
    arrow.setAttribute('transform', `translate(${x} ${z}) rotate(${-view.yaw * 180 / Math.PI})`);
    let next = null, best = 16;
    for (const [id, site] of entries) {
      const dx = site.x - x, dz = site.z - z;
      const ahead = -Math.sin(view.yaw) * dx - Math.cos(view.yaw) * dz;
      const score = Math.hypot(dx, dz) - 0.28 * ahead - (landmark === id ? 0.5 : 0);
      if (score < best) { next = id; best = score; }
    }
    if (landmark === next) return;
    landmark = next;
    if (!next && document.activeElement === nearby) focus(canvas);
    nearby.hidden = !next;
    if (next) {
      nearby.firstElementChild.textContent = sites[next].name;
      nearby.setAttribute('aria-label', 'Open ' + sites[next].name);
    }
  }

  function read(id) {
    input?.dispose();
    input = null;
    if (id) {
      setPhase('reading');
      return;
    }
    setPhase('walking');
    wideMap = false;
    input = attachWalkInput({
      canvas, pad: $('#walkPad'), look: view.look, interact,
      pick(x, y) {
        const id = pick(x, y);
        if (id) visit(id);
      },
    });
    locate();
    focus(canvas);
  }

  let width, height;
  function update(dt, reduced, night, weather, flightTime) {
    if (wideMap) options.showMap();
    if (!view) {
      if (width !== canvas.width || height !== canvas.height) {
        width = canvas.width; height = canvas.height;
        if (markerPoint) track(markerPoint);
        else if (stage.dataset.walk === 'choosing') markStart();
      } else if (origin && !reduced) {
        // A vehicle can reach a stationary pointer. Reuse the ground hit,
        // checking just the 2D traffic footprints until the pointer moves.
        const next = snap(origin);
        if (next?.x !== landing?.x || next?.z !== landing?.z || next?.yaw !== landing?.yaw)
          showLanding(next, markerPoint);
      }
      return 0;
    }
    // Keep collision steps short even when a slow GPU needs more wall time
    // per frame to complete a flight.
    const leaving = stage.dataset.walk === 'leaving';
    if (leaving) {
      progress = reduced ? 0 : Math.max(0, progress - flightTime / 1.05);
      if (!progress) { end(); return 0; }
    } else if (progress < 1) {
      progress = reduced ? 1 : Math.min(1, progress + flightTime / 1.22);
      if (progress === 1) read(null);
    }
    if (input) { view.move(input.read(), dt); locate(); }
    view.draw(progress, night, weather);
    return progress;
  }

  function dispose() {
    controller.abort();
    input?.dispose();
    if (view) view.dispose();
    else stopMarking();
    ui.remove();
    exitButton.hidden = true;
    close.title = closeLabel;
    close.setAttribute('aria-label', closeLabel);
    canvas.setAttribute('aria-label', description);
    canvas.removeAttribute('inert');
    canvas.removeAttribute('aria-describedby');
    delete stage.dataset.walk;
  }
  return {
    track, exit, update, read, dispose, traffic,
    get pedestrian() { return view?.position; },
    state: () => ({ phase: stage.dataset.walk, progress, landing, ...view?.position, yaw: view?.yaw, pitch: view?.pitch, landmark }),
  };
}
