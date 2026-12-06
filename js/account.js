/**
 * Mario Game - Cloud Account Auth, Cross-Device Save Sync & Leaderboard Client
 */
(function (global) {
  'use strict';

  const MarioGame = (global.MarioGame = global.MarioGame || {});
  const isHttpOrigin = /^https?:$/i.test(global.location.protocol);

  let currentUser = null;
  let syncTimer = null;
  let pendingSave = null;
  let inFlightPromise = null;
  let statusHandler = null;

  function setStatus(state, detail = '') {
    if (typeof statusHandler === 'function') {
      statusHandler(state, detail);
    }
  }

  async function apiFetch(url, options = {}) {
    const res = await global.fetch(url, {
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {})
      },
      ...options
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || `Lỗi máy chủ (${res.status})`);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  async function flushSync(saveOverride = null, keepalive = false) {
    if (!isHttpOrigin || !currentUser) return null;
    const payloadSave = saveOverride || pendingSave;
    if (!payloadSave) return null;

    pendingSave = null;
    if (syncTimer) {
      clearTimeout(syncTimer);
      syncTimer = null;
    }

    setStatus('syncing');
    try {
      const req = apiFetch('/api/progress', {
        method: 'POST',
        keepalive,
        body: JSON.stringify({ save: payloadSave })
      });
      inFlightPromise = req;
      const res = await req;
      setStatus('synced');
      return res;
    } catch (err) {
      setStatus('offline', err.message);
      return null;
    } finally {
      inFlightPromise = null;
    }
  }

  MarioGame.Cloud = {
    isServerMode: isHttpOrigin,

    onStatusChange(fn) {
      statusHandler = fn;
    },

    getUser() {
      return currentUser;
    },

    async checkSession() {
      if (!isHttpOrigin) {
        return { authenticated: false, offlineLocal: true };
      }
      const data = await apiFetch('/api/auth/me', { method: 'GET' });
      currentUser = data.authenticated ? data.user : null;
      if (currentUser) setStatus('synced');
      return data;
    },

    async register(nickname, password) {
      if (!isHttpOrigin) {
        const clean = (nickname || '').trim() || 'Mario Nhí';
        currentUser = { key: clean.toLowerCase().replace(/\s+/g, '_'), nickname: clean };
        return { authenticated: true, user: currentUser, save: null };
      }
      const data = await apiFetch('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ nickname, password })
      });
      currentUser = data.user;
      setStatus('synced');
      return data;
    },

    async login(nickname, password) {
      if (!isHttpOrigin) {
        const clean = (nickname || '').trim() || 'Mario Nhí';
        currentUser = { key: clean.toLowerCase().replace(/\s+/g, '_'), nickname: clean };
        return { authenticated: true, user: currentUser, save: null };
      }
      const data = await apiFetch('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ nickname, password })
      });
      currentUser = data.user;
      setStatus('synced');
      return data;
    },

    async logout() {
      await flushSync(null, true);
      pendingSave = null;
      if (syncTimer) {
        clearTimeout(syncTimer);
        syncTimer = null;
      }
      if (isHttpOrigin) {
        await apiFetch('/api/auth/logout', { method: 'POST', body: '{}' }).catch(() => null);
      }
      currentUser = null;
      setStatus('idle');
    },

    scheduleSync(save, immediate = false) {
      if (!isHttpOrigin || !currentUser) return;
      pendingSave = JSON.parse(JSON.stringify(save));
      if (syncTimer) {
        clearTimeout(syncTimer);
        syncTimer = null;
      }
      if (immediate) {
        flushSync(pendingSave, false);
        return;
      }
      setStatus('pending');
      syncTimer = setTimeout(() => {
        flushSync(pendingSave, false);
      }, 1200);
    },

    flushOnExit(save) {
      if (!isHttpOrigin || !currentUser) return;
      if (!pendingSave && !inFlightPromise && !save) return;
      flushSync(save || pendingSave, true);
    },

    async fetchLeaderboard() {
      if (!isHttpOrigin) {
        return { entries: [], totalPlayers: 0, offlineLocal: true };
      }
      return apiFetch('/api/leaderboard', { method: 'GET' });
    }
  };
})(window);
