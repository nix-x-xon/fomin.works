// The page, its addresses and the model share a single selected landmark ID.
// The renderer is imported only after first paint or when a reader opens the city.
import { localWeather } from './atmosphere.js';
import { adjacentStop, isStop, readAddress, STOPS } from './navigation.js';
import { mountLandmarks } from './landmarks.js';
import { setupPage } from './page.js';

const $ = selector => document.querySelector(selector);
const root = document.documentElement;
const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
let reduced = motionPreference.matches;
// the panel is a bottom sheet here (city-ui.css); elsewhere, short landscape screens included, a side sheet
const narrow = matchMedia('(max-width: 760px) and (min-height: 501px), (max-width: 500px) and (orientation: portrait)');
// touch first: the hints say tap, not click
const coarse = matchMedia('(hover: none) and (pointer: coarse)');

const setInert = (el, inert) => el.toggleAttribute('inert', inert);

let city = null, current = null;
let expanded = false; // followAddress synchronizes the pre-paint class, controls and focus
let stageVisible = true;
const directVisit = !location.hash; // Build up the city once on visits without a deep link.

const stage = $('#stage'), canvas = $('#gl'), panel = $('#panel'), body = $('#panel-body'), hint = $('#hint');
const weatherCredit = $('.weather-credit');
const stageLabel = stage.getAttribute('aria-label');

const refreshTheme = setupPage({
  reduced, onNight: value => city?.setNight(value),
  onPrivacyDismiss() {
    // Enter accepts the marked starting point or opens the nearby landmark.
    if (stage.dataset.walk === 'choosing') $('#walkStart').focus({ preventScroll: true });
    if (stage.dataset.walk === 'walking') canvas.focus({ preventScroll: true });
  },
});

let opening = false, openingStart = null;
const skipOpening = () => {
  if (!opening) return;
  opening = false;
  city?.setYear(null);
};
addEventListener('pointerdown', skipOpening, { capture: true });
addEventListener('keydown', skipOpening, { capture: true });
const beginOpening = () => {
  if (reduced || location.hash) return;
  opening = true; city.beginOpening();
};
// The first visible frame starts the clock. Shader compilation on a slow
// device can take longer than the entire opening.
const advanceOpening = () => {
  const now = performance.now();
  openingStart ??= now;
  const elapsed = now - openingStart;
  if (elapsed < 3500) city.setYear(2015 + Math.floor(elapsed / 3500 * 12));
  else skipOpening();
};

/* ---------- framed and full screen ---------- */
const cityAvailable = () => !root.classList.contains('nogl');
const updatePause = () => city?.setPaused(document.hidden || (!expanded && !stageVisible));
const hints = () => coarse.matches
  ? ['Drag to turn · Tap to expand', 'Drag to orbit · Tap a landmark']
  : ['Drag to turn · Click to expand', 'Drag to orbit · Select a landmark · Esc to return'];
const showHint = () => { hint.textContent = hints()[expanded ? 1 : 0]; };
showHint();
coarse.addEventListener?.('change', showHint);
// The footer is shared by the page, the map and the walk.
const behindCity = document.querySelectorAll('#skip, .site-header, .hero-name-block, #doc, .landmarks-section');
let returnTo = null, returning = false;
function setExpanded(open) {
  const next = open && cityAvailable();
  if (!next) endWalk(false);
  // The address might have changed while the page modules were loading.
  root.classList.toggle('expanded', next);
  if (expanded === next) return;
  expanded = next;
  stage.setAttribute('aria-label', expanded ? 'Interactive 3D city' : stageLabel);
  for (const el of behindCity) setInert(el, expanded);
  if (expanded) startCity();
  city?.setCompact(!expanded);
  showHint();
  if (!expanded) {
    returning = false;
    if (returnTo) {
      // The stage has rejoined the flow. Restore the reading position even when
      // the previous URL names the résumé and the opener is a gallery card.
      scrollTo(0, returnTo.y);
      const { opener } = returnTo;
      const control = isStop(opener) ? $(`.landmark-card[data-id="${opener}"]`) : opener === 'gl' ? canvas : $('#expandBtn');
      control.focus();
    } else if (document.activeElement.closest('#stage, .site-footer')) {
      $('#expandBtn').focus({ preventScroll: true });
    }
    returnTo = null;
    current = null;
    root.classList.remove('focused');
    setInert(panel, true);
    landmarks.show(null);
    city?.focus(null);
  }
  updatePause();
  requestAnimationFrame(() => { city?.resize(); layout(); });
}

// One history entry for the entire visit. Switching landmarks only changes the hash in place.
function expand(id = null, opener = $('#expandBtn')) {
  if (!cityAvailable()) {
    const section = id && document.getElementById(id);
    if (section) {
      section.tabIndex = -1;
      section.focus({ preventScroll: true });
      section.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
    }
    return;
  }
  if (!expanded) {
    // Save serializable IDs so Forward can restore the same opener and reading position.
    returnTo = { opener: opener.dataset.id ?? opener.id, y: scrollY, hash: location.hash };
    history.pushState({ cityReturn: returnTo }, '', '#' + (id ?? 'city'));
    setExpanded(true);
  }
  select(id, { focus: !!id });
  if (!id) canvas.focus({ preventScroll: true });
}
function collapse() {
  if (!expanded || returning) return;
  if (history.state?.cityReturn) {
    returning = true; // wait for hashchange before accepting another Back
    history.back();
  } else {
    // A deep link or an edited hash need not have the résumé one entry behind it.
    history.replaceState(null, '', location.pathname + location.search + (returnTo?.hash ?? ''));
    setExpanded(false);
  }
}
$('#expandBtn').addEventListener('click', () => expand());
$('#collapseBtn').addEventListener('click', collapse);

/* ---------- addresses ---------- */
function followAddress() {
  const { view, id } = readAddress(location.hash);
  endWalk(false);
  // A modal opened from Contact would otherwise keep the returning page inert.
  $('#chat-preview[open]')?.close();
  returning = false;
  if (view === 'page' || view === 'resume') {
    if (location.hash === '#doc') history.replaceState(null, '', '#page');
    if (view === 'resume' && !returnTo) $('#doc').scrollIntoView();
    setExpanded(false);
    return;
  }
  if (!cityAvailable()) return;
  if (history.state?.cityReturn) returnTo = history.state.cityReturn;
  setExpanded(true);
  select(id ?? null);
}
addEventListener('hashchange', followAddress);
$('#skip').addEventListener('click', event => {
  event.preventDefault();
  history.replaceState(null, '', '#page');
  followAddress();
  $('#doc').focus({ preventScroll: true });
});

/* ---------- panel ---------- */
const layout = () => {
  if (!city) return;
  setInert($('.zoom'), !expanded || narrow.matches);
  if (!expanded || current == null || outing) city.setInsets(0, 0);
  else if (narrow.matches) city.setInsets(0, panel.offsetHeight + 8);
  else city.setInsets(panel.offsetWidth + 16, 0);
};
const landmarks = mountLandmarks({
  onSelect: select,
  onHover: id => city?.setHover(id),
  onOpen: expand,
  isReduced: () => reduced,
});

function select(id, { focus = false, onFoot = false } = {}) {
  if (!onFoot) endWalk(false);
  current = isStop(id) ? id : null;
  if (current && !expanded) setExpanded(true);
  root.classList.toggle('focused', !!current);
  setInert(panel, !current);
  landmarks.show(current, focus);
  layout();
  if (onFoot) outing.walk.read(current);
  else city?.focus(current);
  if (expanded) history.replaceState(history.state, '', '#' + (current ?? 'city'));
  if (focus && current) body.focus({ preventScroll: true });
}

const stepBy = (direction, focus = true) => select(adjacentStop(current, direction), { focus });
$('#prevBtn').addEventListener('click', () => stepBy(-1, false));
$('#nextBtn').addEventListener('click', () => stepBy(1, false));
$('#closeBtn').addEventListener('click', () => {
  if (outing?.walk) return select(null, { onFoot: true });
  const previous = current;
  select(null);
  landmarks.focusButton(previous);
});

/* ---------- street walk ---------- */
const walkButton = $('#walkBtn');
const walker = walkButton.querySelector('.walker');
// Some browsers remember a failed ES module fetch for the lifetime of the
// document. Retry only on a fresh user action and leave successful URLs alone.
function lazyModule(path) {
  let failures = 0;
  return async () => {
    try { return await import(failures ? `${path}?retry=${failures}` : path); }
    catch (error) { failures++; throw error; }
  };
}
const loadWalk = lazyModule('./walk.js'), loadCity = lazyModule('./city.js');
let outing = null;
function clearWalkLoading() {
  walkButton.removeAttribute('aria-busy');
  walker.style.translate = '';
  if (stage.dataset.walk === 'loading') delete stage.dataset.walk;
}
function endWalk(restoreFocus = true) {
  if (!outing) return;
  const { pointer } = outing;
  outing = null;
  if (pointer && walkButton.hasPointerCapture(pointer.id)) walkButton.releasePointerCapture(pointer.id);
  clearWalkLoading();
  city.endWalk();
  if (restoreFocus) walkButton.focus({ preventScroll: true });
}

// Capture synchronously. A short drag can finish before the first import resolves.
async function beginWalk(event) {
  if (outing || !expanded || !city || current || returning) return;
  const pointer = event && { id: event.pointerId, startX: event.clientX, startY: event.clientY, moved: false };
  if (pointer) walkButton.setPointerCapture(pointer.id);
  const request = outing = { pointer };
  city.holdMap();
  stage.dataset.walk = 'loading';
  $('#walkNotice').textContent = '';
  walkButton.setAttribute('aria-busy', 'true');
  try {
    const { createWalk } = await loadWalk();
    if (outing !== request) return;
    clearWalkLoading();
    request.walk = city.beginWalk(createWalk, {
      stage, end: endWalk, visit: id => select(id, { onFoot: true, focus: true }),
    });
    request.walk.track(pointer);
  } catch (error) {
    if (outing !== request) return;
    endWalk();
    $('#walkNotice').textContent = 'Walk couldn’t load. Select Walk to retry.';
  }
}
walkButton.addEventListener('pointerdown', e => {
  if (e.isPrimary && e.button === 0 && !e.ctrlKey && !e.metaKey && !e.altKey) beginWalk(e);
});
walkButton.addEventListener('click', e => { if (!e.detail) beginWalk(); });
for (const name of ['pointermove', 'pointerup', 'pointercancel', 'lostpointercapture']) {
  walkButton.addEventListener(name, e => {
    const pointer = outing?.pointer;
    if (!pointer || pointer.up || e.pointerId !== pointer.id) return;
    if (name === 'pointercancel' || name === 'lostpointercapture') return endWalk();
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    pointer.moved ||= Math.hypot(pointer.x - pointer.startX, pointer.y - pointer.startY) >= 5;
    pointer.up = name === 'pointerup';
    if (outing.walk) outing.walk.track(pointer);
    else if (pointer.moved) walker.style.translate = `${pointer.x - pointer.startX}px ${pointer.y - pointer.startY}px`;
  });
}
addEventListener('blur', () => {
  if (outing?.pointer && !outing.pointer.up) endWalk();
});

/* ---------- keys ---------- */
document.addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
  if (!expanded) {
    if ((e.key === 'Enter' || e.key === ' ') && e.target === canvas) { e.preventDefault(); expand(null, canvas); }
    return;
  }
  if (e.target.closest('input, textarea, dialog[open]')) return;
  if (outing) {
    if (e.key === 'Escape') {
      e.preventDefault();
      if (current) $('#closeBtn').click();
      else if (outing.walk) outing.walk.exit();
      else endWalk();
    }
    return;
  }
  if (e.key === 'Escape') {
    if (current != null) $('#closeBtn').click();
    else collapse();
    return;
  }
  if (e.target.closest('a[href], .footer-privacy')) return;
  if (e.key === 'ArrowRight') { e.preventDefault(); stepBy(1); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); stepBy(-1); }
  else if (e.key === '+' || e.key === '=') city?.nudge(0, 0.85);
  else if (e.key === '-') city?.nudge(0, 1.18);
});
document.querySelectorAll('[data-zoom]').forEach(b => b.addEventListener('click', () => city?.nudge(0, Number(b.dataset.zoom))));
document.querySelectorAll('[data-turn]').forEach(b => b.addEventListener('click', () => current != null ? select(null) : city?.nudge(Number(b.dataset.turn), 1)));

// The city keeps moving alongside the résumé. Offer the same still view
// without requiring the reader to change a system-wide preference.
const motionButton = $('#motionBtn');
let still = false;
function updateMotion() {
  reduced = motionPreference.matches || still;
  city?.setReducedMotion(reduced);
  if (reduced) {
    skipOpening();
    // Changing transition-duration does not finish transitions already in flight.
    for (const animation of document.getAnimations()) {
      if (animation instanceof CSSTransition && ['transform', 'translate', 'right', 'left', 'top', 'bottom', 'visibility'].includes(animation.transitionProperty)) animation.finish();
    }
  }
}
motionPreference.addEventListener('change', updateMotion);
motionButton.addEventListener('click', () => {
  still = !still;
  motionButton.classList.toggle('paused', still);
  motionButton.title = still ? 'Resume city animation' : 'Pause city animation';
  motionButton.setAttribute('aria-label', motionButton.title);
  updateMotion();
});

// the framed city renders only while it can be seen
new IntersectionObserver(([entry]) => { stageVisible = entry.isIntersecting; updatePause(); }).observe(stage);

/* ---------- the city runtime ---------- */
// The page is complete without the model: the model loads after the page's fonts and builds into the framed stage.
async function waitForPagePaintAndFonts() {
  let observer, timeout;
  try {
    // Give the HTML and its type the first use of the connection before fetching the WebGL modules.
    let paint;
    if (!document.hidden && globalThis.PerformanceObserver?.supportedEntryTypes?.includes('paint')
        && !performance.getEntriesByName('first-contentful-paint').length) {
      paint = new Promise(resolve => {
        observer = new PerformanceObserver(list => {
          if (list.getEntriesByName('first-contentful-paint').length) resolve();
        });
        observer.observe({ type: 'paint', buffered: true });
      });
    }
    await Promise.race([
      Promise.all([document.fonts?.ready, paint]),
      new Promise(resolve => { timeout = setTimeout(resolve, 1200); }),
    ]);
  } finally {
    observer?.disconnect();
    clearTimeout(timeout);
  }
}

let inspector, loading = false, started = false;
export function start(diagnostics = null) {
  if (started) return;
  started = true;
  inspector = diagnostics;
  const reading = readAddress(location.hash).view === 'resume';
  followAddress();
  if (reading) {
    inspector?.pending('idle');
    const onVisible = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { onVisible.disconnect(); startCity(); }
    });
    onVisible.observe(stage);
  } else startCity();
}
const startCity = async () => {
  if (!started || city || loading || root.classList.contains('nogl')) return;
  loading = true;
  inspector?.pending('loading');
  try { await waitForPagePaintAndFonts(); } catch {}
  let createCity;
  try { ({ createCity } = await loadCity()); }
  catch {
    // the model did not arrive (offline, say): the page alone
    inspector?.pending('failed');
    loading = false;
    if (expanded) history.replaceState(null, '', '#page');
    setExpanded(false);
    hint.textContent = 'City couldn’t load. Select Explore city to retry.';
    return;
  }
  buildCity(createCity);
};
const buildCity = createCity => {
  try {
    city = createCity(canvas, { reduced, night: root.dataset.theme === 'dark', ...inspector?.options });
  } catch (err) {
    // no WebGL: the page alone, with a note; an address that named the city stays as it was
    if (returnTo) history.replaceState(null, '', '#page');
    root.classList.add('nogl');
    $('.landmarks-sub').textContent = 'Select a building to jump to that section of the résumé.';
    setExpanded(false);
    inspector?.fallback();
    return;
  }
  loading = false;
  city.setCompact(!expanded);
  root.classList.add('enhanced');
  refreshTheme();
  let weatherSource = 'fallback', rendered;
  const firstFrame = new Promise(resolve => { rendered = resolve; });
  localWeather(firstFrame).then(({ kind, source }) => {
    city.setWeather(kind);
    weatherSource = source;
    weatherCredit.hidden = source !== 'Open-Meteo';
  });
  // framed, a click anywhere on the model opens it full screen (at the landmark under the pointer, if any)
  city.onSelect = id => { if (!expanded) expand(id ?? null); else select(id); };
  city.onHover = landmarks.hover;
  const onFrame = () => {
    if (opening) advanceOpening();
    if (expanded && !current && !outing) landmarks.placeLabels(city, reduced);
  };
  city.onFrame = () => {
    city.onFrame = onFrame;
    walkButton.hidden = false;
    rendered();
    onFrame();
  };
  const ro = new ResizeObserver(() => { city.resize(); layout(); });
  ro.observe(stage); ro.observe(panel); // the panel is as tall as its text, so the camera's inset follows it
  narrow.addEventListener('change', layout);
  document.addEventListener('visibilitychange', updatePause);
  // Keep the panel and its keyboard focus if a landmark was selected during loading.
  if (current) city.focus(current);
  layout();
  updatePause();
  if (directVisit) beginOpening();
  inspector?.ready(city, {
    select, expand, collapse, stops: [...STOPS],
    state: () => ({ weatherSource, opening, expanded, current })
  });
};
