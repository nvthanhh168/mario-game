/**
 * Mario Game - Cloud Account Auth, Cross-Device Save Sync & Leaderboard Client
 */
(function (global) {
  'use strict';

  const MarioGame = (global.MarioGame = global.MarioGame || {});
  const isHttpOrigin = /^https?:$/i.test(global.location.protocol);

  const WORD_SYNC_DELAY_MS = 30000;
  const PREF_SYNC_DELAY_MS = 4000;

  let currentUser = null;
  let syncTimer = null;
  let pendingSave = null;
  let lastSyncedSig = null;
  let isDirty = false;
  let inFlightPromise = null;
  let statusHandler = null;

  function setStatus(state, detail = '') {
    if (typeof statusHandler === 'function') {
      statusHandler(state, detail);
    }
  }

  function sortedObject(obj) {
    if (!obj || typeof obj !== 'object') return {};
    const out = {};
    Object.keys(obj)
      .sort()
      .forEach((k) => {
        const v = Number(obj[k]) || 0;
        if (v > 0) out[k] = Math.floor(v);
      });
    return out;
  }

  function serializeSave(save) {
    if (!save || typeof save !== 'object') return '';
    const words = Array.isArray(save.masteredWords)
      ? Array.from(new Set(save.masteredWords.map((w) => String(w || '').trim().toUpperCase()).filter(Boolean))).sort()
      : [];
    const prefs = save.prefs && typeof save.prefs === 'object' ? save.prefs : {};
    return JSON.stringify({
      unlockedIndex: Math.floor(Number(save.unlockedIndex) || 0),
      unlockAll: Boolean(save.unlockAll),
      totalCoins: Math.floor(Number(save.totalCoins) || 0),
      stars: sortedObject(save.stars),
      bestWpm: sortedObject(save.bestWpm),
      bestScore: sortedObject(save.bestScore),
      masteredWords: words,
      prefs: {
        sfx: Boolean(prefs.sfx),
        voice: Boolean(prefs.voice),
        voiceMode: String(prefs.voiceMode || 'native'),
        showMeaning: Boolean(prefs.showMeaning),
        showKeyboard: Boolean(prefs.showKeyboard)
      }
    });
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
      err.code = data.code || null;
      throw err;
    }
    return data;
  }

  async function flushSync(saveOverride = null, keepalive = false) {
    if (!isHttpOrigin || !currentUser) return null;
    const payloadSave = saveOverride || pendingSave;
    if (!payloadSave) return null;

    const payloadSig = serializeSave(payloadSave);
    if (payloadSig && payloadSig === lastSyncedSig) {
      pendingSave = null;
      isDirty = false;
      if (syncTimer) {
        clearTimeout(syncTimer);
        syncTimer = null;
      }
      setStatus('synced');
      return null;
    }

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
      lastSyncedSig = serializeSave(res && res.save ? res.save : payloadSave);
      isDirty = Boolean(pendingSave && serializeSave(pendingSave) !== lastSyncedSig);
      setStatus(isDirty ? 'pending' : 'synced');
      return res;
    } catch (err) {
      // Retain unsynced snapshot so next trigger can retry
      if (!pendingSave) {
        pendingSave = payloadSave;
      }
      isDirty = true;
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

    markSyncedSave(save) {
      if (!save) return;
      lastSyncedSig = serializeSave(save);
      isDirty = false;
      pendingSave = null;
      if (syncTimer) {
        clearTimeout(syncTimer);
        syncTimer = null;
      }
      if (currentUser) setStatus('synced');
    },

    async checkSession() {
      if (!isHttpOrigin) {
        return { authenticated: false, offlineLocal: true };
      }
      const data = await apiFetch('/api/auth/me', { method: 'GET' });
      currentUser = data.authenticated ? data.user : null;
      if (currentUser && data.save) {
        lastSyncedSig = serializeSave(data.save);
        isDirty = false;
        setStatus('synced');
      }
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
      if (data.save) {
        lastSyncedSig = serializeSave(data.save);
        isDirty = false;
      }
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
      if (data.save) {
        lastSyncedSig = serializeSave(data.save);
        isDirty = false;
      }
      setStatus('synced');
      return data;
    },

    async logout() {
      if (isDirty || pendingSave) {
        await flushSync(null, true);
      }
      pendingSave = null;
      isDirty = false;
      lastSyncedSig = null;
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

    scheduleSync(save, mode = 'debounced') {
      if (!isHttpOrigin || !currentUser || !save) return;

      const sig = serializeSave(save);
      if (sig && sig === lastSyncedSig) {
        pendingSave = null;
        isDirty = false;
        if (syncTimer) {
          clearTimeout(syncTimer);
          syncTimer = null;
        }
        setStatus('synced');
        return;
      }

      pendingSave = JSON.parse(JSON.stringify(save));
      isDirty = true;

      const normalizedMode = mode === true ? 'immediate' : mode === false ? 'word' : mode;
      if (normalizedMode === 'immediate') {
        if (syncTimer) {
          clearTimeout(syncTimer);
          syncTimer = null;
        }
        flushSync(pendingSave, false);
        return;
      }

      setStatus('pending');
      if (normalizedMode === 'word') {
        // Coalesce word-level saves into at most one background write every 30s
        if (!syncTimer) {
          syncTimer = setTimeout(() => {
            syncTimer = null;
            if (isDirty && pendingSave) {
              flushSync(pendingSave, false);
            }
          }, WORD_SYNC_DELAY_MS);
        }
        return;
      }

      if (syncTimer) {
        clearTimeout(syncTimer);
      }
      syncTimer = setTimeout(() => {
        syncTimer = null;
        if (isDirty && pendingSave) {
          flushSync(pendingSave, false);
        }
      }, PREF_SYNC_DELAY_MS);
    },

    flushOnExit(save) {
      if (!isHttpOrigin || !currentUser) return;
      const candidate = pendingSave || (isDirty ? save : null);
      if (!candidate) {
        if (!save || serializeSave(save) === lastSyncedSig) return;
        flushSync(save, true);
        return;
      }
      flushSync(candidate, true);
    },

    async fetchLeaderboard() {
      if (!isHttpOrigin) {
        return { entries: [], totalPlayers: 0, offlineLocal: true };
      }
      return apiFetch('/api/leaderboard', { method: 'GET' });
    }
  };
})(window);
