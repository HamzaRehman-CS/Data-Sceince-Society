'use strict';
(() => {
  const STORAGE_KEY = 'dss-webinar-popup-dismissed';
  const ENDS_AT = Date.parse('2026-12-16T20:00:00+05:00');
  if (Date.now() >= ENDS_AT) return;
  if (sessionStorage.getItem(STORAGE_KEY) === '1') return;

  const root = document.createElement('div');
  root.className = 'webinar-popup-root';
  root.innerHTML = `
    <div class="webinar-popup-backdrop" data-webinar-backdrop>
      <div class="webinar-popup-dialog" role="dialog" aria-modal="true" aria-labelledby="webinar-popup-title" tabindex="-1">
        <button type="button" class="webinar-popup-close" data-webinar-close aria-label="Close webinar announcement">×</button>
        <h2 id="webinar-popup-title" class="sr-only">Upcoming webinar</h2>
        <img src="/assets/webinar-poster.jpeg" alt="Data Science Community webinar poster" width="1024" height="1024" decoding="async">
        <div class="webinar-popup-actions">
          <a class="soc-button primary" href="webinar.html">Register Now</a>
          <button type="button" class="soc-button" data-webinar-close>Close</button>
        </div>
      </div>
    </div>`;

  const previousFocus = document.activeElement;
  const dialog = root.querySelector('.webinar-popup-dialog');
  const focusables = () => [...dialog.querySelectorAll('a[href], button:not([disabled])')];

  function close() {
    sessionStorage.setItem(STORAGE_KEY, '1');
    root.hidden = true;
    root.remove();
    document.removeEventListener('keydown', onKey);
    if (previousFocus && typeof previousFocus.focus === 'function') previousFocus.focus();
  }

  function onKey(event) {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      return;
    }
    if (event.key !== 'Tab') return;
    const items = focusables();
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  root.querySelectorAll('[data-webinar-close]').forEach(el => el.addEventListener('click', close));
  root.querySelector('[data-webinar-backdrop]').addEventListener('click', event => {
    if (event.target === event.currentTarget) close();
  });
  document.addEventListener('keydown', onKey);
  document.body.append(root);
  (focusables()[0] || dialog).focus();
})();
