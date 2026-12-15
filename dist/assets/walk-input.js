// Pointer look is displacement in radians. Held controls are rates for the caller's frame loop.
export function attachWalkInput({ canvas, pad, look, pick, interact }) {
  const controller = new AbortController();
  const on = (target, type, fn) => target.addEventListener(type, fn, { signal: controller.signal });
  const held = new Set();
  const movement = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown',
    'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown'];
  const modified = e => e.metaKey || e.altKey || e.ctrlKey;
  const blocked = () => document.hidden || document.querySelector('dialog[open], [aria-modal="true"]:not([hidden]):not([aria-hidden="true"])');
  const knob = pad.firstElementChild;
  const initialTranslate = knob.style.translate;
  let forward = 0, right = 0;

  on(window, 'keydown', e => {
    if (modified(e)) {
      held.clear();
      return;
    }
    if (e.defaultPrevented || e.isComposing || blocked() || e.target.isContentEditable ||
        (e.target !== canvas && e.target !== document.body)) return;
    if (e.key === 'Enter' && e.target === canvas) {
      e.preventDefault();
      if (!e.repeat) interact();
    } else if (movement.includes(e.code)) {
      e.preventDefault();
      if (!e.repeat) held.add(e.code);
    }
  });
  on(window, 'keyup', e => held.delete(e.code));

  // Independent capture per surface. Either finger can land first, including on the knob.
  function capture(surface, start, move, finish) {
    let id = null;
    function cancel() {
      if (id === null) return;
      const previous = id;
      id = null;
      if (surface.hasPointerCapture(previous)) surface.releasePointerCapture(previous);
      finish();
    }
    on(surface, 'pointerdown', e => {
      if (id !== null || e.button !== 0 || modified(e) || blocked() || e.defaultPrevented) return;
      surface.setPointerCapture(e.pointerId);
      id = e.pointerId;
      if (surface === pad) e.preventDefault();
      start(e);
    });
    function update(e) {
      if (id !== e.pointerId) return;
      if (modified(e) || blocked()) return cancel();
      move(e);
      if (e.type === 'pointerup' && id === e.pointerId) {
        id = null;
        finish(e);
      }
    }
    on(surface, 'pointermove', update);
    on(surface, 'pointerup', update);
    for (const type of ['pointercancel', 'lostpointercapture']) {
      on(surface, type, e => {
        if (id === e.pointerId && e.target === surface) cancel();
      });
    }
    return cancel;
  }

  let x, y, dragging, sensitivity, threshold;
  const cancelLook = capture(canvas, e => {
    x = e.clientX;
    y = e.clientY;
    dragging = false;
    threshold = e.pointerType === 'touch' ? 8 : 4;
    sensitivity = Math.PI / Math.max(480, canvas.clientWidth);
  }, e => {
    const dx = e.clientX - x, dy = e.clientY - y;
    if (!dragging && Math.hypot(dx, dy) < threshold) return;
    dragging = true;
    x = e.clientX;
    y = e.clientY;
    // FPS controls. Right turns toward +X from -Z, up pitches toward +Y.
    if (dx || dy) look(-dx * sensitivity, -dy * sensitivity);
  }, e => {
    if (e && !dragging) pick(e.clientX, e.clientY);
  });

  let centerX, centerY, radius;
  function steer(e) {
    const dx = e.clientX - centerX, dy = e.clientY - centerY;
    const distance = Math.hypot(dx, dy);
    const scale = Math.min(1, radius / (distance || 1));
    knob.style.translate = `${dx * scale}px ${dy * scale}px`;
    const strength = Math.max(0, (Math.min(distance / radius, 1) - 0.1) / 0.9);
    right = dx * strength / (distance || 1);
    forward = -dy * strength / (distance || 1);
  }
  const cancelPad = capture(pad, e => {
    const rect = pad.getBoundingClientRect();
    centerX = rect.left + rect.width / 2;
    centerY = rect.top + rect.height / 2;
    radius = Math.max(1, (rect.width - knob.getBoundingClientRect().width) / 2);
    steer(e);
  }, steer, () => {
    forward = right = 0;
    knob.style.translate = initialTranslate;
  });

  function reset() {
    held.clear();
    cancelLook();
    cancelPad();
  }
  on(window, 'blur', reset);
  on(window, 'pagehide', reset);
  on(document, 'visibilitychange', reset);
  on(document, 'focusout', e => {
    if (e.target === canvas) reset();
    else held.clear();
  });
  on(document, 'focusin', e => {
    if (e.target !== canvas && e.target !== pad) reset();
  });

  return {
    read() {
      const f = forward + (held.has('KeyW') || held.has('ArrowUp')) - (held.has('KeyS') || held.has('ArrowDown'));
      const r = right + held.has('KeyD') - held.has('KeyA');
      const length = Math.max(1, Math.hypot(f, r));
      return {
        forward: f / length, right: r / length,
        turn: held.has('ArrowLeft') - held.has('ArrowRight'),
        pitch: held.has('PageUp') - held.has('PageDown'),
      };
    },
    dispose() {
      controller.abort();
      reset();
    },
  };
}
