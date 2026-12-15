// One set of links, in résumé order. Move the leading card to the far end
// with CSS order only after it has cleared the window, in either direction.
export function mountConveyor(track) {
  const section = track.closest('.landmarks-section');
  const viewport = track.parentElement;
  const toggle = section.querySelector('.belt-switch');
  const rollers = section.querySelector('.belt-rollers');
  const prev = section.querySelector('#sliderPrev');
  const next = section.querySelector('#sliderNext');
  const cards = [...track.children];
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const wrap = index => (index % cards.length + cards.length) % cards.length;

  // Position and velocity are measured in cards and cards per second.
  let position = 0, velocity = 0, target = null, first = -1;
  let columns, pitch, manual, visible = false, keyboard = false;
  let drag = null, dragged = false, frame, lastTime, wheelTimer;

  function paint() {
    const start = wrap(Math.floor(position));
    if (start !== first) {
      cards.forEach((card, i) => { card.style.order = i < start ? 1 : 0; });
      first = start;
    }
    rollers.style.setProperty('--angle', `${-position * pitch / 10}rad`);
    const fraction = position - Math.floor(position);
    track.style.transform = `translateX(${-fraction * 100 / columns}%)`;
  }

  function tick(now) {
    const dt = Math.max(0, Math.min((now - lastTime) / 1000, 0.05));
    lastTime = now;
    if (target === null) {
      position += dt * 32 / pitch;
    } else {
      // Critically damped spring, preserving the release speed of a swipe.
      const offset = position - target;
      const slope = velocity + 18 * offset;
      const decay = Math.exp(-18 * dt);
      position = target + (offset + slope * dt) * decay;
      velocity = (velocity - 18 * slope * dt) * decay;
      if (Math.abs(position - target) < 0.001 && Math.abs(velocity) < 0.02) {
        position = target;
        target = null;
        velocity = 0;
      }
    }
    paint();
    if (target !== null || !manual) frame = requestAnimationFrame(tick);
  }

  function sync() {
    cancelAnimationFrame(frame);
    if (!visible || document.hidden || section.inert || drag || keyboard || (manual && target === null)) return;
    lastTime = performance.now();
    frame = requestAnimationFrame(tick);
  }

  function cancelWheel() {
    clearTimeout(wheelTimer);
    wheelTimer = null;
  }

  function settle(destination, speed = 0) {
    cancelWheel();
    velocity = speed;
    target = destination;
    if (motion.matches) {
      position = target;
      target = null;
      velocity = 0;
      paint();
    }
    sync();
  }

  function setManual(value) {
    cancelWheel();
    manual = value;
    toggle.setAttribute('aria-checked', String(manual));
    toggle.title = manual ? 'Resume automatic scrolling' : 'Stop and drag the belt';
    prev.disabled = next.disabled = !manual;
    section.classList.toggle('is-manual', manual);
    target = drag = null;
    viewport.classList.remove('dragging');
    if (manual) settle(Math.round(position));
    else sync();
  }

  function measure() {
    columns = Number(getComputedStyle(track).getPropertyValue('--columns'));
    pitch = track.getBoundingClientRect().width / columns;
    paint();
  }
  measure();
  setManual(motion.matches);
  new ResizeObserver(measure).observe(viewport);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    sync();
  }).observe(viewport);
  new MutationObserver(sync).observe(section, { attributes: true, attributeFilter: ['inert'] });
  document.addEventListener('visibilitychange', sync);
  motion.addEventListener('change', () => { if (motion.matches) setManual(true); });
  toggle.addEventListener('click', () => setManual(!manual));
  prev.addEventListener('click', () => settle((target ?? Math.round(position)) - columns));
  next.addEventListener('click', () => settle((target ?? Math.round(position)) + columns));

  // Pause for keyboard navigation and reveal the focused link without
  // changing focus or duplicating any stops in the tab sequence.
  track.addEventListener('focusin', event => {
    keyboard = event.target.matches(':focus-visible');
    if (!keyboard || drag) return;
    target = null;
    const index = cards.indexOf(event.target.closest('li'));
    const delta = wrap(index - first);
    if (delta >= columns || position % 1) position = index;
    viewport.scrollLeft = 0;
    paint();
    sync();
  });
  track.addEventListener('focusout', () => { keyboard = false; sync(); });

  // Preserve horizontal trackpad scrolling without trapping vertical page scroll.
  viewport.addEventListener('wheel', event => {
    if (!manual || drag || event.ctrlKey || Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
    event.preventDefault();
    keyboard = false;
    target = null;
    sync();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? pitch * columns : 1;
    position += event.deltaX * unit / pitch;
    paint();
    clearTimeout(wheelTimer);
    wheelTimer = setTimeout(() => settle(Math.round(position)), 120);
  }, { passive: false });

  viewport.addEventListener('dragstart', event => event.preventDefault());
  viewport.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || drag) return;
    if (wheelTimer) {
      cancelWheel();
      target = Math.round(position);
    }
    keyboard = false;
    dragged = false;
    drag = { id: event.pointerId, start: position, x: event.clientX, time: event.timeStamp };
    velocity = 0;
    event.target.setPointerCapture(event.pointerId);
    sync();
  });
  viewport.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    const dx = event.clientX - drag.x;
    if (!dragged && Math.abs(dx) < 5) return;
    dragged = true;
    if (!manual) return;
    viewport.classList.add('dragging');
    const nextPosition = drag.start - dx / pitch;
    const dt = Math.max(8, event.timeStamp - drag.time);
    velocity = (nextPosition - position) * 1000 / dt;
    drag.time = event.timeStamp;
    position = nextPosition;
    paint();
  });
  function release(event) {
    if (drag?.id !== event.pointerId) return;
    const start = drag.start;
    const flick = event.type === 'pointerup' && event.timeStamp - drag.time < 90;
    drag = null;
    viewport.classList.remove('dragging');
    if (!dragged || !manual) return sync();
    const speed = flick && !motion.matches ? Math.max(-8, Math.min(8, velocity)) : 0;
    // A quick swipe shorter than one card must not skip the next stop.
    const projected = Math.round(position + speed * 0.16);
    const limit = Math.max(1, Math.ceil(Math.abs(position - start)));
    const origin = Math.round(start);
    settle(Math.max(origin - limit, Math.min(origin + limit, projected)), speed);
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) viewport.addEventListener(type, release);
  viewport.addEventListener('click', event => {
    if (dragged && event.detail) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, true);
}
