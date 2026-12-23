/* Login / Register view and navbar account session manager. */

import { apiFetch } from './api.js?v=15';
import { Days, loadHistory, Settings } from './storage.js?v=15';
import { $, lsGet, lsSet, toast } from './utils.js?v=15';

const TOKEN_KEY = 'tp_auth_token_v1';
const USER_KEY = 'tp_auth_user_v1';

function getInitials(name) {
  const clean = String(name || 'U').replace(/[^A-Za-z0-9]/g, '');
  return (clean.slice(0, 2) || 'U').toUpperCase();
}

export function initAuthView({ showView }) {
  let token = lsGet(TOKEN_KEY, '') || '';
  let currentUser = lsGet(USER_KEY, null);
  let activeMode = 'login';

  const aEl = {
    cardForms: $('auth-forms-card'),
    cardAccount: $('auth-account-card'),
    tabLogin: $('auth-tab-login'),
    tabRegister: $('auth-tab-register'),
    formLogin: $('login-form'),
    formRegister: $('register-form'),
    alert: $('auth-alert'),
    navBtn: $('nav-auth-btn'),
    navLabel: $('nav-auth-label'),
    navDot: $('nav-auth-dot'),
    accAvatar: $('auth-acc-avatar'),
    accName: $('auth-acc-name'),
    accEmail: $('auth-acc-email'),
    accSince: $('auth-acc-since'),
    accBest: $('auth-acc-best'),
    accTests: $('auth-acc-tests'),
    accStreak: $('auth-acc-streak'),
    accLogout: $('auth-logout-btn'),
  };

  function showAlert(kind, text) {
    if (!aEl.alert) return;
    aEl.alert.className = `app-alert app-alert-${kind} mb-3`;
    aEl.alert.textContent = text;
  }

  function clearAlert() {
    if (!aEl.alert) return;
    aEl.alert.className = 'hidden';
    aEl.alert.textContent = '';
  }

  function setSession(newToken, user) {
    token = newToken || '';
    currentUser = user || null;
    lsSet(TOKEN_KEY, token);
    lsSet(USER_KEY, currentUser);

    if (currentUser && currentUser.name) {
      Settings.set('name', currentUser.name.slice(0, 14));
    }
    syncNav();
    renderPanel();
  }

  function syncNav() {
    if (!aEl.navBtn || !aEl.navLabel || !aEl.navDot) return;
    if (currentUser && currentUser.name) {
      aEl.navDot.textContent = getInitials(currentUser.name);
      aEl.navDot.classList.remove('hidden');
      aEl.navLabel.textContent = currentUser.name;
      aEl.navBtn.classList.add('signed-in');
    } else {
      aEl.navDot.classList.add('hidden');
      aEl.navLabel.textContent = 'Sign in';
      aEl.navBtn.classList.remove('signed-in');
    }
  }

  function switchTab(mode) {
    activeMode = mode === 'register' ? 'register' : 'login';
    clearAlert();
    const isLogin = activeMode === 'login';
    aEl.tabLogin.classList.toggle('pill-active', isLogin);
    aEl.tabLogin.setAttribute('aria-pressed', isLogin ? 'true' : 'false');
    aEl.tabRegister.classList.toggle('pill-active', !isLogin);
    aEl.tabRegister.setAttribute('aria-pressed', !isLogin ? 'true' : 'false');
    aEl.formLogin.classList.toggle('hidden', !isLogin);
    aEl.formRegister.classList.toggle('hidden', isLogin);
  }

  function renderPanel() {
    if (currentUser && currentUser.name) {
      aEl.cardForms.classList.add('hidden');
      aEl.cardAccount.classList.remove('hidden');
      aEl.accAvatar.textContent = getInitials(currentUser.name);
      aEl.accName.textContent = currentUser.name;
      aEl.accEmail.textContent = currentUser.email || 'Local browser profile';

      const dateStr = currentUser.created_at
        ? new Date(currentUser.created_at * 1000).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })
        : 'Today';
      aEl.accSince.textContent = currentUser.localOnly
        ? `Local browser session · ${dateStr}`
        : `Member since ${dateStr}`;

      const hist = loadHistory().filter((h) => h && typeof h === 'object');
      const best = hist.length ? Math.max.apply(null, hist.map((h) => Number(h.wpm) || 0)) : 0;
      aEl.accBest.textContent = best ? `${best} WPM` : '—';
      aEl.accTests.textContent = String(hist.length);
      aEl.accStreak.textContent = `${Days.streak()} days`;
    } else {
      aEl.cardAccount.classList.add('hidden');
      aEl.cardForms.classList.remove('hidden');
      switchTab(activeMode);
    }
  }

  if (aEl.tabLogin) aEl.tabLogin.addEventListener('click', () => switchTab('login'));
  if (aEl.tabRegister) aEl.tabRegister.addEventListener('click', () => switchTab('register'));

  document.querySelectorAll('.auth-eye-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetId = btn.getAttribute('data-target');
      const input = $(targetId);
      if (!input) return;
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
      btn.textContent = show ? 'Hide' : 'Show';
    });
  });

  if (aEl.formLogin) {
    aEl.formLogin.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearAlert();

      const email = String($('login-email').value || '').trim().toLowerCase();
      const password = String($('login-password').value || '');
      const btn = $('login-submit');

      if (!email || !password) {
        showAlert('error', 'Please enter both your email and password.');
        return;
      }

      btn.disabled = true;
      btn.textContent = 'Signing in…';

      try {
        const res = await apiFetch('/api/auth/login', {
          method: 'POST',
          body: { email, password },
        });
        if (res.ok && res.data.user) {
          setSession(res.data.token, res.data.user);
          $('login-password').value = '';
          toast(`Welcome back, ${res.data.user.name}!`);
        } else {
          showAlert('error', res.data.error || 'Incorrect email or password.');
        }
      } catch (err) {
        showAlert('error', 'Server is offline. Switch to Create account to start a local browser profile, or try again shortly.');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Sign in';
      }
    });
  }

  if (aEl.formRegister) {
    aEl.formRegister.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearAlert();

      const name = String($('reg-name').value || '').replace(/[^A-Za-z0-9 _-]/g, '').trim().slice(0, 14);
      const email = String($('reg-email').value || '').trim().toLowerCase();
      const password = String($('reg-password').value || '');
      const confirm = String($('reg-confirm').value || '');
      const btn = $('reg-submit');

      if (name.length < 2) {
        showAlert('error', 'Display name must be at least 2 characters.');
        $('reg-name').focus();
        return;
      }
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
        showAlert('error', 'Please enter a valid email address.');
        $('reg-email').focus();
        return;
      }
      if (password.length < 6) {
        showAlert('error', 'Password must be at least 6 characters.');
        $('reg-password').focus();
        return;
      }
      if (password !== confirm) {
        showAlert('error', 'Passwords do not match.');
        $('reg-confirm').focus();
        return;
      }

      btn.disabled = true;
      btn.textContent = 'Creating account…';

      try {
        const res = await apiFetch('/api/auth/register', {
          method: 'POST',
          body: { name, email, password },
        });
        if (res.ok && res.data.user) {
          setSession(res.data.token, res.data.user);
          $('reg-password').value = '';
          $('reg-confirm').value = '';
          toast(`Welcome to WPM LAB, ${res.data.user.name}!`);
        } else {
          showAlert('error', res.data.error || 'Could not create account.');
        }
      } catch (err) {
        // Store only non-sensitive profile metadata when backend is unreachable.
        setSession('', {
          name,
          email,
          created_at: Math.floor(Date.now() / 1000),
          localOnly: true,
        });
        $('reg-password').value = '';
        $('reg-confirm').value = '';
        toast(`Local profile ready, ${name}!`);
      } finally {
        btn.disabled = false;
        btn.textContent = 'Create account';
      }
    });
  }

  if (aEl.accLogout) {
    aEl.accLogout.addEventListener('click', async () => {
      const oldToken = token;
      setSession('', null);
      if (oldToken) {
        try {
          await apiFetch('/api/auth/logout', { method: 'POST', token: oldToken });
        } catch (err) { /* ignore offline logout */ }
      }
      toast('Signed out');
      showView('home');
    });
  }

  // Validate saved server session silently on startup.
  if (token) {
    apiFetch('/api/auth/me', { token })
      .then((res) => {
        if (res.ok && res.data.user) {
          setSession(token, res.data.user);
        } else if (res.status === 401) {
          setSession('', null);
        }
      })
      .catch(() => { /* keep cached profile while offline */ });
  }

  syncNav();

  return {
    enter(mode) {
      if (mode === 'login' || mode === 'register') activeMode = mode;
      clearAlert();
      renderPanel();
    },
    getUser() {
      return currentUser;
    },
  };
}
