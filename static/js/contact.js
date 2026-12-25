/* Contact Us page form validation, API submission, and offline fallback. */

import { apiFetch } from './api.js?v=16';
import { $, lsGet, lsSet, toast } from './utils.js?v=16';

const OUTBOX_KEY = 'tp_contact_outbox_v1';

export function initContactView({ getUser }) {
  const form = $('contact-form');
  const nameEl = $('contact-name');
  const emailEl = $('contact-email');
  const topicEl = $('contact-topic');
  const msgEl = $('contact-message');
  const charCountEl = $('contact-char-count');
  const submitBtn = $('contact-submit');
  const alertEl = $('contact-alert');

  function showAlert(kind, text) {
    if (!alertEl) return;
    alertEl.className = `app-alert app-alert-${kind} mb-3`;
    alertEl.textContent = text;
  }

  function clearAlert() {
    if (!alertEl) return;
    alertEl.className = 'hidden';
    alertEl.textContent = '';
  }

  function updateCharCount() {
    if (charCountEl && msgEl) {
      charCountEl.textContent = `${msgEl.value.length} / 2000`;
    }
  }

  function prefillUser() {
    const user = getUser ? getUser() : null;
    if (user) {
      if (nameEl && !nameEl.value) nameEl.value = user.name || '';
      if (emailEl && !emailEl.value) emailEl.value = user.email || '';
    }
  }

  if (msgEl) {
    msgEl.addEventListener('input', updateCharCount);
  }

  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearAlert();

      const name = String(nameEl.value || '').trim();
      const email = String(emailEl.value || '').trim();
      const topic = String(topicEl.value || 'general');
      const message = String(msgEl.value || '').trim();

      if (name.length < 2) {
        showAlert('error', 'Please enter your name (at least 2 characters).');
        nameEl.focus();
        return;
      }
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
        showAlert('error', 'Please enter a valid email address.');
        emailEl.focus();
        return;
      }
      if (message.length < 10) {
        showAlert('error', 'Please write a message of at least 10 characters.');
        msgEl.focus();
        return;
      }

      submitBtn.disabled = true;
      submitBtn.textContent = 'Sending…';

      try {
        const res = await apiFetch('/api/contact', {
          method: 'POST',
          body: { name, email, topic, message },
        });
        if (res.ok) {
          showAlert('success', res.data.message || 'Thanks for reaching out! Your message has been sent.');
          toast('Message sent!');
          msgEl.value = '';
          updateCharCount();
        } else {
          showAlert('error', res.data.error || 'Could not send your message. Please try again.');
        }
      } catch (err) {
        const saved = lsGet(OUTBOX_KEY, []);
        const list = Array.isArray(saved) ? saved : [];
        list.push({ name, email, topic, message, date: Date.now() });
        lsSet(OUTBOX_KEY, list.slice(-20));
        showAlert('success', 'Message saved in your browser (server offline). Thanks for reaching out!');
        toast('Message saved locally');
        msgEl.value = '';
        updateCharCount();
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Send message';
      }
    });
  }

  return {
    enter() {
      clearAlert();
      prefillUser();
      updateCharCount();
    },
  };
}
