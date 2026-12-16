import { mountConveyor } from './conveyor.js';
import { SITES } from './sites.js';
import { STOPS } from './navigation.js';

const clone = template => template.content.firstElementChild.cloneNode(true);

// Reuse the text of the actual résumé. The profile and personal tool have their own
// panel titles. Everywhere else the containing section supplies its heading.
function panelTitle(source) {
  if (source.dataset.stop === 'about') return 'Profile';
  if (source.dataset.stop === 'tooling') return 'Personal tool';
  return source.closest('section').querySelector('h2').textContent.trim();
}

function panelContent(source) {
  const block = source.cloneNode(true);
  // The page shows these two neighbours together. In the city each has its own panel.
  if (source.dataset.stop === 'approach') block.append(document.querySelector('#tooling .factory-link').cloneNode(true));
  // A freshly opened panel must not inherit temporary feedback from the page.
  block.querySelector('.copy-email button')?.classList.remove('copied');
  const status = block.querySelector('.copy-email [role=status]');
  if (status) status.textContent = '';
  for (const attr of ['id', 'style', 'data-stop']) block.removeAttribute(attr);
  for (const el of block.querySelectorAll('[id]')) el.removeAttribute('id');
  if (block.tagName !== 'HEADER') return block;
  // A second page banner inside the city panel would confuse landmark navigation.
  const wrapper = document.createElement('div');
  wrapper.className = block.className;
  wrapper.append(...block.childNodes);
  return wrapper;
}

// Each stop has a pin in the city, a destination button and a gallery card. Keep their
// DOM references together so a selection doesn't have to find every button again.
export function mountLandmarks({ onSelect, onHover, onOpen, isReduced }) {
  const stage = document.querySelector('#stage');
  const topBar = stage.querySelector('.city-hud-top');
  const bottomBar = stage.querySelector('.city-hud-bottom');
  const walker = stage.querySelector('#walkBtn');
  const labels = stage.querySelector('#labels');
  const destinations = stage.querySelector('#destination-list');
  const gallery = document.querySelector('#landmarksTrack');
  const labelTemplate = document.querySelector('#map-label');
  const destinationTemplate = document.querySelector('#map-destination');
  const cardTemplate = document.querySelector('#landmark-card');
  const body = stage.querySelector('#panel-body');
  const items = new Map();

  STOPS.forEach((id, index) => {
    const { name } = SITES[id];
    const number = String(index + 1).padStart(2, '0');
    const source = document.querySelector(`#doc [data-stop="${id}"]`);
    const label = clone(labelTemplate);
    label.dataset.id = id;
    label.querySelector('.n').textContent = number;
    label.querySelector('.name').textContent = name;
    label.addEventListener('click', () => onSelect(id));
    label.addEventListener('pointerenter', () => onHover(id));
    label.addEventListener('pointerleave', () => onHover(null));
    labels.append(label);

    const row = clone(destinationTemplate);
    const button = row.querySelector('button');
    button.dataset.id = id;
    button.title = name;
    button.querySelector('.city-landmark-pill-num').textContent = number;
    button.querySelector('.city-landmark-pill-name').textContent = name;
    button.setAttribute('aria-label', `${number} ${name}`);
    button.addEventListener('click', () => onSelect(id, { focus: true }));
    destinations.append(row);

    const card = clone(cardTemplate);
    const link = card.querySelector('a');
    link.dataset.id = id;
    link.href = '#' + id;
    for (const theme of ['light', 'dark']) {
      card.querySelector('.landmark-photo--' + theme).src = `./assets/landmarks/${id}-${theme}.webp`;
    }
    card.querySelector('.landmark-num-badge').textContent = number;
    card.querySelector('.landmark-card-name').textContent = name;
    link.addEventListener('click', event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      onOpen(id, link);
    });
    gallery.append(card);
    items.set(id, { number, name, label, button, source, kind: panelTitle(source) });
  });

  let active, hovered;
  const turn = stage.querySelector('[data-turn]');
  const announcement = stage.querySelector('#landmark-status');
  const counter = stage.querySelector('#panel-count');
  const scrollBehavior = () => isReduced() || document.activeElement?.matches(':focus-visible') ? 'auto' : 'smooth';

  function show(id, focus) {
    turn.title = id ? 'Show whole city' : 'Turn the city';
    turn.setAttribute('aria-label', turn.title);
    announcement.textContent = '';
    active?.button.setAttribute('aria-current', 'false');
    active = items.get(id);
    if (!active) return;

    const { number, name, label, button, source, kind } = active;
    stage.querySelector('#panel-kind').textContent = kind;
    counter.textContent = `${number} / ${items.size}`;
    if (!focus) announcement.textContent = `${name}, ${kind}, ${counter.textContent}`;
    body.replaceChildren(panelContent(source));
    body.scrollTop = 0;
    stage.querySelector('#readoutNum').textContent = number;
    stage.querySelector('#readoutName').textContent = name;
    button.setAttribute('aria-current', 'true');
    button.setAttribute('aria-label', `${number} ${name}, visited`);
    button.classList.add('visited');
    label.classList.add('seen');

    reveal(active);
  }
  function reveal(item, behavior = scrollBehavior()) {
    if (!item || !destinations.clientWidth) return;
    const { offsetLeft: left, offsetWidth: width } = item.button;
    const { clientWidth, scrollLeft } = destinations;
    if (left < scrollLeft || left + width > scrollLeft + clientWidth) {
      // Only move the rail. scrollIntoView would also move the résumé behind the city.
      destinations.scrollTo({ left: left + (width - clientWidth) / 2, behavior });
    }
  }

  // The city rail advances most of a viewport
  // so the last stop remains visible to help the reader follow the route.
  function bindScroller(scroller, previous, next) {
    function sync() {
      const end = scroller.scrollWidth - scroller.clientWidth;
      previous.setAttribute('aria-disabled', String(scroller.scrollLeft <= 1));
      next.setAttribute('aria-disabled', String(scroller.scrollLeft >= end - 1));
    }
    for (const [button, direction] of [[previous, -1], [next, 1]]) {
      button.addEventListener('click', () => {
        if (button.getAttribute('aria-disabled') === 'true') return;
        scroller.scrollBy({ left: direction * scroller.clientWidth * 0.8, behavior: scrollBehavior() });
      });
    }
    scroller.addEventListener('scroll', sync);
    let frame;
    const resize = new ResizeObserver(() => {
      // Showing the arrows changes the size being observed. Make that change
      // outside delivery and measure the space available with both arrows gone.
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (!scroller.clientWidth) return;
        const available = scroller.clientWidth + previous.offsetWidth + next.offsetWidth;
        previous.hidden = next.hidden = scroller.scrollWidth <= available + 1;
        reveal(active);
        sync();
      });
    });
    resize.observe(scroller);
  }
  bindScroller(destinations, stage.querySelector('#railPrev'), stage.querySelector('#railNext'));
  mountConveyor(gallery);

  function hover(id) {
    hovered?.classList.remove('hover');
    hovered = items.get(id)?.label;
    hovered?.classList.add('hover');
  }

  // Read every measurement before writing any transforms. A pin that would overlap
  // a nearer one climbs its stem. Never put a pin on top of a toolbar.
  function placeLabels(city, reduced) {
    const pins = STOPS.map(id => {
      const item = items.get(id);
      return { item, point: city.project(id), w: item.label.offsetWidth, h: item.label.offsetHeight };
    });
    const top = stage.getBoundingClientRect().top;
    const safeTop = topBar.getBoundingClientRect().bottom - top + 8;
    const safeBottom = bottomBar.getBoundingClientRect().top - top - 8;
    const safeRight = stage.clientWidth - 8;
    // The corner control sits above the bottom bar. Treat it as a fixed pin
    // so the labels in that corner can still be clicked after zooming in.
    const button = walker.getBoundingClientRect();
    const placed = [{ x: button.left + button.width / 2, top: button.top - top, w: button.width, h: button.height }];
    for (const { item, point, w, h } of pins.sort((a, b) => b.point.y - a.point.y)) {
      const { x, y, z } = point;
      const base = y - 14 - h;
      let target = base;
      for (let pass = 0; pass < 4; pass++) {
        const previous = target;
        for (const pin of placed) {
          if (Math.abs(pin.x - x) < (pin.w + w) / 2 + 6 && target < pin.top + pin.h + 5 && target + h > pin.top - 5)
            target = pin.top - h - 5;
        }
        if (previous === target) break;
      }
      placed.push({ x, top: target, w, h });
      const lift = base - target;
      const byButton = Math.abs(x - placed[0].x) < (w + button.width) / 2 + 6 && y - 14 > button.top - top - 5;
      item.lift = reduced || item.lift == null || byButton ? lift : item.lift + (lift - item.lift) * 0.18;
      const bottom = y - 14 - item.lift;
      const style = item.label.style;
      style.transform = `translate(${x.toFixed(1)}px, ${bottom.toFixed(1)}px) translate(-50%, -100%)`;
      style.setProperty('--stem', Math.max(0, y - bottom).toFixed(1) + 'px');
      const outside = x - w / 2 < 8 || x + w / 2 > safeRight || bottom - h < safeTop || bottom > safeBottom;
      style.visibility = z < 1 && !outside ? '' : 'hidden';
    }
  }

  function focusButton(id) {
    const item = items.get(id);
    reveal(item, 'auto');
    item?.button.focus({ preventScroll: true });
  }
  return { show, hover, placeLabels, focusButton };
}
