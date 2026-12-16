'use strict';
(() => {
  const form = document.getElementById('verify-form');
  const input = document.getElementById('verify-input');
  const btn = document.getElementById('verify-btn');
  const feedback = document.getElementById('verify-feedback');
  const resultBox = document.getElementById('verify-result');
  const nameEl = document.getElementById('verify-name');
  const idEl = document.getElementById('verify-id');
  const eventEl = document.getElementById('verify-event');
  const speakerEl = document.getElementById('verify-speaker');
  const dateEl = document.getElementById('verify-date');
  const previewEl = document.getElementById('verify-preview');
  const downloadEl = document.getElementById('verify-download');

  if (!form || !input) return;

  async function lookup(query) {
    const q = String(query || '').trim();
    feedback.textContent = '';
    if (!q) {
      resultBox.hidden = true;
      feedback.textContent = 'Enter a Verification ID or Gmail address.';
      return;
    }
    btn.disabled = true;
    btn.textContent = 'Searching...';
    try {
      const res = await fetch('/api/verify-certificate?q=' + encodeURIComponent(q), {
        headers: { Accept: 'application/json' }
      });
      const data = await res.json();
      if (!res.ok || !data.certificate) {
        resultBox.hidden = true;
        feedback.textContent = data.error || 'No matching certificate found.';
        return;
      }
      const c = data.certificate;
      nameEl.textContent = c.name;
      idEl.textContent = c.id;
      eventEl.textContent = c.event;
      speakerEl.textContent = c.speaker;
      dateEl.textContent = c.date;
      const certVer = '?v=20261216c';
      previewEl.src = c.file + certVer;
      previewEl.alt = 'Certificate for ' + c.name + ' (' + c.id + ')';
      const pdfUrl = (c.pdf || c.file.replace(/\.png$/i, '.pdf')) + certVer;
      downloadEl.href = pdfUrl;
      downloadEl.setAttribute('download', c.id + '.pdf');
      resultBox.hidden = false;
    } catch {
      resultBox.hidden = true;
      feedback.textContent = 'Unable to verify right now. Please try again.';
    } finally {
      btn.disabled = false;
      btn.textContent = 'Search';
    }
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    lookup(input.value);
  });

  const params = new URLSearchParams(location.search);
  const initialQuery = params.get('id') || params.get('q') || '';
  if (initialQuery) {
    input.value = initialQuery;
    lookup(initialQuery);
  }
})();
