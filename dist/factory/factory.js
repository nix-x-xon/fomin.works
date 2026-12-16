// Reuse the theme chosen in the city, even if the reader opens this page first.
const root = document.documentElement;
const toggle = document.querySelector('.theme');
const reflectTheme = () => toggle.setAttribute('aria-pressed', root.dataset.theme === 'dark');
reflectTheme();
toggle.hidden = false;
toggle.addEventListener('click', () => {
  root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
  reflectTheme();
  renderCapture();
  try { sessionStorage.setItem('portfolio-theme-session', root.dataset.theme); } catch {}
});

const view = document.querySelector('.comparison');
const daylight = document.querySelector('#light');
function compare() {
  view.style.setProperty('--light', daylight.value + '%');
  daylight.setAttribute('aria-valuetext', daylight.value + '% day, ' + (100 - daylight.value) + '% night');
}
daylight.addEventListener('input', compare);
for (const button of document.querySelectorAll('[data-light]')) {
  button.hidden = false;
  button.addEventListener('click', () => {
    daylight.value = button.dataset.light;
    compare();
  });
}
view.querySelector('.divider').hidden = daylight.hidden = false;
compare();

// This is an illustration of the memberships on the demo relay. All examples
// are public here, and all conversations remain readable without JavaScript.
const picker = document.querySelector('.room-picker');
const viewer = document.querySelector('#viewer');
const count = document.querySelector('#room-count');
const list = picker.querySelector('.room-list');
const horizontal = matchMedia('(max-width: 800px)');
// The standalone HTML carries the alternate screenshots inline.
const embedded = JSON.parse(document.getElementById('buzz-captures')?.textContent || '{}');
const captures = [...document.querySelectorAll('[data-night]')].map(element => {
  const attr = element.matches('source') ? 'srcset' : element.matches('a') ? 'href' : 'src';
  return { element, attr, panel: element.closest('.conversation'), day: element.getAttribute(attr) };
});

function renderCapture() {
  const role = viewer.value;
  for (const { element, attr, panel, day } of captures) {
    if (panel.hidden) continue;
    const directory = role === 'mykyta' ? 'buzz/' : 'buzz/' + role + '/';
    const night = element.dataset.night.replace('buzz/', directory);
    const path = root.dataset.theme === 'dark' ? night : night.replace('-dark.png', '-light.png');
    const url = embedded[path] ?? (role === 'mykyta' && root.dataset.theme === 'light' ? day : path);
    if (element.getAttribute(attr) !== url) element.setAttribute(attr, url);
  }
}
const rooms = [...list.querySelectorAll('[role="tab"]')].map(tab => {
  const panel = document.getElementById(tab.getAttribute('aria-controls'));
  panel.setAttribute('role', 'tabpanel');
  panel.setAttribute('aria-labelledby', tab.id);
  const readers = panel.dataset.readers.split(' ');
  tab.addEventListener('click', () => {
    showRoom(tab);
    tab.focus({ preventScroll: true });
  });
  const next = document.createElement('button');
  next.className = 'next-room';
  next.type = 'button';
  next.addEventListener('click', () => {
    const available = rooms.filter(room => !room.tab.disabled);
    const index = available.findIndex(room => room.tab === tab);
    if (available.length === 1) {
      viewer.value = 'mykyta';
      filterRooms();
      viewer.focus({ preventScroll: true });
    } else {
      const target = available[(index + 1) % available.length].tab;
      showRoom(target);
      target.focus({ preventScroll: true });
    }
    if (picker.getBoundingClientRect().top < 0) picker.scrollIntoView({ block: 'start' });
  });
  panel.querySelector('.chat-frame').append(next);
  return { tab, panel, readers, next };
});

function showRoom(current) {
  for (const { tab, panel } of rooms) {
    const selected = tab === current;
    tab.setAttribute('aria-selected', selected);
    tab.tabIndex = selected ? 0 : -1;
    panel.hidden = !selected;
    if (!selected) panel.querySelector('details').open = false;
  }
  renderCapture();
}

function filterRooms() {
  for (const { tab, readers } of rooms) tab.disabled = !readers.includes(viewer.value);
  const available = rooms.filter(({ tab }) => !tab.disabled);
  available.forEach(({ next }, index) => {
    next.textContent = available.length === 1 ? 'All rooms' : index === available.length - 1 ? 'First room' : 'Next room';
  });
  const selected = available.find(({ tab }) => tab.getAttribute('aria-selected') === 'true');
  showRoom((selected ?? available[0]).tab);
  count.textContent = available.length + ' of ' + rooms.length + ' rooms';
}

function orient() {
  list.setAttribute('aria-orientation', horizontal.matches ? 'horizontal' : 'vertical');
}
list.addEventListener('keydown', event => {
  const tabs = rooms.map(room => room.tab).filter(tab => !tab.disabled);
  const index = tabs.indexOf(event.target);
  if (index < 0 || event.altKey || event.ctrlKey || event.metaKey) return;
  const [back, next] = horizontal.matches ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown'];
  const moves = { Home: 0, End: tabs.length - 1, [back]: index - 1, [next]: index + 1 };
  if (!Object.hasOwn(moves, event.key)) return;
  event.preventDefault();
  const target = tabs[(moves[event.key] + tabs.length) % tabs.length];
  showRoom(target);
  target.focus();
});
horizontal.addEventListener('change', orient);
viewer.addEventListener('change', filterRooms);
orient();
const request = new URLSearchParams(location.search);
if ([...viewer.options].some(option => option.value === request.get('role'))) {
  viewer.value = request.get('role');
}
filterRooms();
const requestedRoom = rooms.find(room => !room.tab.disabled && room.panel.id === 'room-' + request.get('room'));
if (requestedRoom) showRoom(requestedRoom.tab);
picker.hidden = false;

// Fetch the full application window only when requested. A regular link still
// works for new tabs and for browsers without the dialog API.
const modal = document.querySelector('#buzz-window');
const fullView = modal.querySelector('.window-body');
const zoom = document.querySelector('#zoom-window');
function setZoom(isFull) {
  zoom.setAttribute('aria-pressed', isFull);
  fullView.classList.toggle('actual', isFull);
  fullView.scrollTo(isFull ? (fullView.scrollWidth - fullView.clientWidth) * .68 : 0, 0);
}
if (typeof modal.showModal === 'function') {
  for (const link of document.querySelectorAll('.open-window')) {
    link.setAttribute('aria-haspopup', 'dialog');
    link.addEventListener('click', event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      const channel = link.parentElement.querySelector('h3').textContent.trim();
      const photo = new Image(1884, 1400);
      photo.src = link.href;
      photo.alt = 'Full Buzz window showing ' + channel + ' as seen by ' + viewer.selectedOptions[0].textContent + '.';
      fullView.replaceChildren(photo);
      modal.querySelector('#window-title').textContent = 'Buzz · ' + channel;
      setZoom(false);
      // WebKit doesn't always focus a link on pointer activation. The dialog
      // needs the right return target when it closes, including via Escape.
      link.focus({ preventScroll: true });
      modal.showModal();
    });
  }
  modal.querySelector('#close-window').addEventListener('click', () => modal.close());
  zoom.addEventListener('click', () => setZoom(!fullView.classList.contains('actual')));
  modal.addEventListener('click', event => {
    if (event.target === modal) modal.close();
  });
  modal.addEventListener('close', () => fullView.replaceChildren());
}
