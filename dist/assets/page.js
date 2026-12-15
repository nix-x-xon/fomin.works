// Enhancements that work even when the 3D model is idle or unavailable.
export function setupPage({ reduced, onNight, onPrivacyDismiss }) {
  setupPrivacy(onPrivacyDismiss);
  setupEmail();
  document.querySelector('#doc').addEventListener('keydown', event => {
    if (event.key === 'Escape' && !event.defaultPrevented) {
      event.target.closest('.principle-note:target')?.querySelector('a').click();
    }
  });
  if (!reduced && 'IntersectionObserver' in window) revealSections();
  return setupTheme(onNight);
}

// Render the address once, even without JavaScript. The city clones both sections.
function setupEmail() {
  const box = document.querySelector('#contact .copy-email');
  box.querySelector('button').hidden = false;
  document.querySelector('#about .intro-links').prepend(box.cloneNode(true));
  const timers = new WeakMap();
  document.addEventListener('click', async event => {
    const button = event.target.closest('.copy-email button');
    if (!button) return;
    const container = button.closest('.copy-email');
    const address = container.querySelector('.email-address');
    const status = container.querySelector('[role=status]');
    clearTimeout(timers.get(button));
    try {
      await navigator.clipboard.writeText(address.textContent);
      button.classList.add('copied');
      status.textContent = 'Email copied';
    } catch {
      const selection = window.getSelection();
      if (!selection || !address.isConnected) return;
      const range = document.createRange();
      range.selectNodeContents(address);
      selection.removeAllRanges();
      selection.addRange(range);
      button.classList.remove('copied');
      status.textContent = 'Email selected. Copy the selected text.';
    }
    timers.set(button, setTimeout(() => {
      button.classList.remove('copied');
      status.textContent = '';
    }, 2000));
  });
}

// CSS previews the privacy note on hover or focus. A click pins it. Escape must
// dismiss even a preview with no focus inside the note.
function setupPrivacy(onDismiss) {
  const privacy = document.querySelector('.footer-privacy');
  const button = privacy.querySelector('.footer-privacy-btn');
  const note = privacy.querySelector('#privacyNote');
  function pin(open) {
    privacy.classList.toggle('is-open', open);
    button.setAttribute('aria-expanded', String(open));
  }
  function dismiss() {
    pin(false);
    privacy.classList.add('is-dismissed');
    // WebKit can leave focus on the document after a button click.
    if (document.activeElement === button || document.activeElement === document.body) onDismiss();
  }
  const reset = () => privacy.classList.remove('is-dismissed');
  privacy.addEventListener('pointerenter', reset);
  button.addEventListener('focus', reset);
  button.addEventListener('click', () => {
    if (privacy.classList.contains('is-open')) return dismiss();
    reset();
    pin(true);
  });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.defaultPrevented || privacy.classList.contains('is-dismissed')) return;
    if (getComputedStyle(note).visibility !== 'visible') return;
    event.preventDefault(); // Close only this note, leaving a panel, the map or a walk open.
    dismiss();
  }, { capture: true });
  function outside(event) {
    if (privacy.classList.contains('is-open') && !privacy.contains(event.target)) pin(false);
  }
  document.addEventListener('pointerdown', outside);
  document.addEventListener('focusin', outside);
}

function revealSections() {
  document.body.classList.add('js-animate');
  const observer = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      target.classList.replace('will-reveal', 'is-visible');
      observer.unobserve(target);
    }
  }, { threshold: 0.12 });
  for (const section of document.querySelectorAll('[data-reveal]')) {
    section.classList.add('will-reveal');
    observer.observe(section);
  }
}

// The inline script sets the first paint. Keep one manual choice for both views.
// Without a choice the city fades through twilight while the page switches at sunset.
function setupTheme(onNight) {
  const root = document.documentElement;
  const buttons = [document.querySelector('#themeBtn'), document.querySelector('#expandedThemeBtn')];
  const storageKey = 'portfolio-theme-session';
  let manual;
  try {
    const saved = sessionStorage.getItem(storageKey);
    if (saved === 'dark' || saved === 'light') manual = saved;
  } catch {} // Private browsing may block storage. The switch still works for this page.

  function refresh() {
    const now = new Date();
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const theme = manual ?? daylightTheme(now, zone);
    const dark = theme === 'dark';
    root.dataset.theme = theme;
    for (const meta of document.querySelectorAll('meta[name="theme-color"]')) {
      meta.content = dark ? '#10192e' : '#d5cdc0';
    }
    for (const button of buttons) {
      button.title = dark ? 'Switch to day' : 'Switch to night';
      button.setAttribute('aria-label', button.title);
    }
    onNight(manual ? dark : daylightTheme(now, zone, true));
  }
  function toggle() {
    manual = root.dataset.theme === 'dark' ? 'light' : 'dark';
    try { sessionStorage.setItem(storageKey, manual); } catch {}
    refresh();
  }
  for (const button of buttons) button.addEventListener('click', toggle);
  setInterval(refresh, 60_000);
  refresh();
  return refresh;
}
