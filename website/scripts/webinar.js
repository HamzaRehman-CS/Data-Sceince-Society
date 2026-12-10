'use strict';
(() => {
  // Keep in sync with lib/link-check.js.
  const LINK_PATTERNS = [
    /[a-z][a-z0-9+.-]*:\/\//i,
    /\bwww\./i,
    /@/,
    /\]\s*\(/,
    /<\s*a\b/i,
    /\b(?:mailto|javascript|data):/i,
    /\b[a-z0-9-]{2,}\.(?:com|net|org|info|biz|io|co|pk|edu|gov|me|ly|xyz|app|dev|ai|online|site|link|top|club|live|store|shop|us|uk|in|ru|cn|tk|gg|to|cc|ws)\b/i
  ];
  const containsLink = value => LINK_PATTERNS.some(pattern => pattern.test(String(value || '')));
  const LINK_MESSAGE = 'Please remove links, website addresses and email addresses from your name, program and university.';

  window.handleWebinarRegistration = async event => {
    event.preventDefault();
    const form = event.target;
    const button = form.querySelector('[type=submit]');
    const feedback = form.querySelector('#webinar-feedback');
    const success = document.getElementById('webinar-success');
    if (feedback) feedback.textContent = '';
    if (success) success.dataset.visible = 'false';
    const payload = {
      name: form.elements.name.value,
      registrationId: form.elements.registrationId.value,
      university: form.elements.university.value,
      program: form.elements.program.value,
      semester: form.elements.semester.value,
      email: form.elements.email.value,
      whatsapp: form.elements.whatsapp.value,
      linkedin: form.elements.linkedin.value,
      website: form.elements.website.value
    };
    if ([payload.name, payload.program, payload.university].some(containsLink)) {
      if (feedback) feedback.textContent = LINK_MESSAGE;
      else showAdminToast(LINK_MESSAGE, 'error');
      return;
    }
    button.disabled = true;
    try {
      const result = await api('/api/webinar-register', 'POST', payload);
      const message = result.message || 'Thank you for registering! Your spot request has been received. Our team will contact you soon with the webinar details.';
      form.reset();
      if (success) {
        success.textContent = message;
        success.dataset.visible = 'true';
        success.focus();
      } else {
        showAdminToast(message);
      }
    } catch (error) {
      if (feedback) feedback.textContent = error.message;
      else showAdminToast(error.message, 'error');
    } finally {
      button.disabled = false;
    }
  };
})();
