'use strict';
window.handleWebinarRegistration = async event => {
  event.preventDefault();
  const form = event.target;
  const button = form.querySelector('[type=submit]');
  const feedback = form.querySelector('#webinar-feedback');
  const success = document.getElementById('webinar-success');
  if (feedback) feedback.textContent = '';
  if (success) success.dataset.visible = 'false';
  button.disabled = true;
  try {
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
    await api('/api/webinar-register', 'POST', payload);
    form.reset();
    if (success) {
      success.dataset.visible = 'true';
      success.focus();
    } else {
      showAdminToast('Thank you for registering! Your spot request has been received. Our team will contact you soon with the webinar details.');
    }
  } catch (error) {
    if (feedback) feedback.textContent = error.message;
    else showAdminToast(error.message, 'error');
  } finally {
    button.disabled = false;
  }
};
