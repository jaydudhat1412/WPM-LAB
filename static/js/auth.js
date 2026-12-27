/* Login / Register / Guest session manager and navbar account indicator. */

import { apiFetch } from './api.js?v=18';
import {
  clearGuestData,
  configureStorageMode,
  Days,
  getGuestSession,
  hydrateUserData,
  loadHistory,
  pruneExpiredGuest,
  Settings,
  startGuestSession,
} from './storage.js?v=18';
import { $, lsGet, lsSet, randInt, toast } from './utils.js?v=18';

const TOKEN_KEY = 'tp_auth_token_v1';
const USER_KEY = 'tp_auth_user_v1';

function getInitials(name) {
  const clean = String(name || 'U').replace(/[^A-Za-z0-9]/g, '');
  return (clean.slice(0, 2) || 'U').toUpperCase();
}

function formatExpiry(ts) {
  const daysLeft = Math.max(1, Math.ceil((ts - Date.now()) / (24 * 60 * 60 * 1000)));
  const dateStr = new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  return { daysLeft, dateStr };
}

export function initAuthView({ showView, onSessionChange }) {
  let token = lsGet(TOKEN_KEY, '') || '';
  let currentUser = lsGet(USER_KEY, null);
  let guestSession = null;
  let activeMode = 'login';
  let pendingView = '';
  let gateReason = '';

  const aEl = {
    cardForms: $('auth-forms-card'),
    cardAccount: $('auth-account-card'),
    gateBanner: $('auth-gate-banner'),
    tabLogin: $('auth-tab-login'),
    tabRegister: $('auth-tab-register'),
    formLogin: $('login-form'),
    formRegister: $('register-form'),
    guestBtn: $('guest-continue-btn'),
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
    accUpgrade: $('auth-guest-upgrade-btn'),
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

  function updateGateBanner() {
    if (!aEl.gateBanner) return;
    if (gateReason && !isAuthenticated()) {
      aEl.gateBanner.textContent = gateReason;
      aEl.gateBanner.classList.remove('hidden');
    } else {
      aEl.gateBanner.classList.add('hidden');
      aEl.gateBanner.textContent = '';
    }
  }

  function isGuest() {
    if (currentUser && currentUser.id !== undefined && currentUser.id !== null) return false;
    if (guestSession) {
      const fresh = getGuestSession();
      if (!fresh) {
        guestSession = null;
        configureStorageMode({ mode: 'none' });
        syncNav();
        return false;
      }
      guestSession = fresh;
      return true;
    }
    return false;
  }

  function isAuthenticated() {
    return !!(currentUser && currentUser.id !== undefined && currentUser.id !== null && token) || isGuest();
  }

  function notifyChange() {
    if (onSessionChange) onSessionChange(getActiveProfile());
  }

  function syncStorageFromState() {
    if (currentUser && currentUser.id !== undefined && currentUser.id !== null && token) {
      configureStorageMode({ mode: 'user', userId: currentUser.id, token });
    } else if (guestSession && getGuestSession()) {
      configureStorageMode({ mode: 'guest' });
    } else {
      guestSession = null;
      configureStorageMode({ mode: 'none' });
    }
  }

  function pullUserDataFromServer() {
    if (!token || !currentUser || currentUser.id === undefined) return;
    const activeToken = token;
    apiFetch('/api/user/data', { token: activeToken })
      .then((res) => {
        if (res.ok && res.data && token === activeToken) {
          hydrateUserData({
            history: res.data.history || [],
            days: res.data.days || {},
            pbs: res.data.pbs || {},
          });
          renderPanel();
          notifyChange();
        }
      })
      .catch(() => { /* keep cached data if offline */ });
  }

  function setUserSession(newToken, user, { redirect = false, syncData = true } = {}) {
    token = newToken || '';
    currentUser = user || null;
    if (currentUser) {
      // Clear any previous guest mode state once signed into a real SQLite account.
      guestSession = null;
      clearGuestData();
    }
    lsSet(TOKEN_KEY, token);
    lsSet(USER_KEY, currentUser);

    if (currentUser && currentUser.name) {
      Settings.set('name', currentUser.name.slice(0, 14));
    }
    syncStorageFromState();
    syncNav();
    renderPanel();
    notifyChange();

    if (syncData && token && currentUser) pullUserDataFromServer();

    if (redirect && currentUser) {
      const next = pendingView || 'home';
      pendingView = '';
      gateReason = '';
      updateGateBanner();
      showView(next);
    }
  }

  function beginGuest({ redirect = true } = {}) {
    const existing = Settings.get('name');
    const name = existing && !/^Guest/i.test(existing)
      ? existing
      : (existing || `Guest${randInt(100, 999)}`);
    token = '';
    currentUser = null;
    lsSet(TOKEN_KEY, '');
    lsSet(USER_KEY, null);
    guestSession = startGuestSession(name);
    Settings.set('name', guestSession.name);
    syncNav();
    renderPanel();
    notifyChange();

    toast(`Guest mode active — saved in browser for 15 days (${guestSession.name})`);
    if (redirect) {
      const next = pendingView || 'test';
      pendingView = '';
      gateReason = '';
      updateGateBanner();
      showView(next);
    }
  }

  function getActiveProfile() {
    if (currentUser && currentUser.id !== undefined && currentUser.id !== null && token) {
      return { ...currentUser, guest: false };
    }
    if (isGuest()) {
      return { ...guestSession, guest: true };
    }
    return null;
  }

  function syncNav() {
    if (!aEl.navBtn || !aEl.navLabel || !aEl.navDot) return;
    const prof = getActiveProfile();
    if (prof && prof.name) {
      aEl.navDot.textContent = prof.guest ? 'G' : getInitials(prof.name);
      aEl.navDot.classList.remove('hidden');
      aEl.navLabel.textContent = prof.guest ? 'Guest' : prof.name;
      aEl.navBtn.classList.add('signed-in');
      aEl.navBtn.classList.toggle('guest-mode', !!prof.guest);
    } else {
      aEl.navDot.classList.add('hidden');
      aEl.navLabel.textContent = 'Sign in';
      aEl.navBtn.classList.remove('signed-in', 'guest-mode');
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
    const prof = getActiveProfile();
    updateGateBanner();
    if (prof && prof.name) {
      aEl.cardForms.classList.add('hidden');
      aEl.cardAccount.classList.remove('hidden');
      aEl.accAvatar.textContent = prof.guest ? 'G' : getInitials(prof.name);
      aEl.accName.textContent = prof.name;

      if (prof.guest) {
        const exp = formatExpiry(prof.expiresAt);
        aEl.accEmail.textContent = 'Guest session · Not saved in database';
        aEl.accSince.textContent = `Browser memory · ${exp.daysLeft}d left (auto-deletes ${exp.dateStr})`;
        if (aEl.accUpgrade) aEl.accUpgrade.classList.remove('hidden');
        if (aEl.accLogout) aEl.accLogout.textContent = 'End guest & delete data';
      } else {
        const dateStr = prof.created_at
          ? new Date(prof.created_at * 1000).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })
          : 'Today';
        aEl.accEmail.textContent = prof.email || 'Account';
        aEl.accSince.textContent = `Saved to SQLite database · Member since ${dateStr}`;
        if (aEl.accUpgrade) aEl.accUpgrade.classList.add('hidden');
        if (aEl.accLogout) aEl.accLogout.textContent = 'Sign out';
      }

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

  function showFormsForUpgrade() {
    activeMode = 'register';
    gateReason = 'Create an account to save your typing stats permanently in SQLite.';
    aEl.cardAccount.classList.add('hidden');
    aEl.cardForms.classList.remove('hidden');
    switchTab('register');
    if (aEl.gateBanner) {
      aEl.gateBanner.textContent = gateReason;
      aEl.gateBanner.classList.remove('hidden');
    }
  }

  /* ---------- Event Listeners ---------- */
  if (aEl.tabLogin) aEl.tabLogin.addEventListener('click', () => switchTab('login'));
  if (aEl.tabRegister) aEl.tabRegister.addEventListener('click', () => switchTab('register'));
  if (aEl.guestBtn) aEl.guestBtn.addEventListener('click', () => beginGuest({ redirect: true }));
  if (aEl.accUpgrade) aEl.accUpgrade.addEventListener('click', showFormsForUpgrade);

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
          $('login-password').value = '';
          toast(`Welcome back, ${res.data.user.name}!`);
          setUserSession(res.data.token, res.data.user, { redirect: true });
        } else {
          showAlert('error', res.data.error || 'Incorrect email or password.');
        }
      } catch (err) {
        showAlert('error', 'Cannot reach the server right now. Use "Continue as Guest" below for 15-day browser mode.');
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
          $('reg-password').value = '';
          $('reg-confirm').value = '';
          toast(`Welcome to WPM LAB, ${res.data.user.name}!`);
          setUserSession(res.data.token, res.data.user, { redirect: true });
        } else {
          showAlert('error', res.data.error || 'Could not create account.');
        }
      } catch (err) {
        showAlert('error', 'Cannot reach the server right now. Use "Continue as Guest" below for 15-day browser mode.');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Create account';
      }
    });
  }

  if (aEl.accLogout) {
    aEl.accLogout.addEventListener('click', async () => {
      if (isGuest()) {
        guestSession = null;
        clearGuestData();
        configureStorageMode({ mode: 'none' });
        syncNav();
        renderPanel();
        notifyChange();
        toast('Guest session ended and browser data deleted.');
        showView('home');
        return;
      }

      const oldToken = token;
      setUserSession('', null, { syncData: false });
      if (oldToken) {
        try {
          await apiFetch('/api/auth/logout', { method: 'POST', token: oldToken });
        } catch (err) { /* ignore offline logout */ }
      }
      toast('Signed out');
      showView('home');
    });
  }

  /* ---------- Startup Check: Purge expired 15-day guest data ---------- */
  const expiredGuest = pruneExpiredGuest();
  if (expiredGuest) {
    toast('Your 15-day guest session expired and local data was deleted.');
  }

  if (token && currentUser && currentUser.id !== undefined) {
    syncStorageFromState();
    apiFetch('/api/auth/me', { token })
      .then((res) => {
        if (res.ok && res.data.user) {
          setUserSession(token, res.data.user, { syncData: true });
        } else if (res.status === 401) {
          setUserSession('', null, { syncData: false });
        }
      })
      .catch(() => { /* keep cached profile while offline */ });
  } else {
    token = '';
    currentUser = null;
    guestSession = getGuestSession();
    syncStorageFromState();
  }

  // Re-check guest 15-day expiry whenever the user returns to the tab.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && guestSession && pruneExpiredGuest()) {
      guestSession = null;
      configureStorageMode({ mode: 'none' });
      syncNav();
      renderPanel();
      notifyChange();
      toast('Your 15-day guest session expired and local data was deleted.');
    }
  });

  syncNav();

  return {
    enter(mode) {
      if (mode === 'login' || mode === 'register') activeMode = mode;
      clearAlert();
      renderPanel();
    },
    requireFor(viewName, label) {
      pendingView = viewName;
      gateReason = `Sign in, register, or continue as a guest (15-day browser memory) to open ${label}.`;
      activeMode = 'login';
      clearAlert();
      renderPanel();
    },
    checkExpiry() {
      if (guestSession && pruneExpiredGuest()) {
        guestSession = null;
        configureStorageMode({ mode: 'none' });
        syncNav();
        renderPanel();
        notifyChange();
        toast('Your 15-day guest session expired and local data was deleted.');
        return true;
      }
      return false;
    },
    isAuthenticated,
    isGuest,
    getUser: getActiveProfile,
  };
}
