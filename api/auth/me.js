import {
  buildRankSummary,
  clearSessionCookie,
  getPlayer,
  getSessionFromRequest,
  isStorageUnavailable,
  jsonResponse,
  recordMetric,
  sanitizeSave
} from '../../lib/store.js';

export default {
  async fetch(request) {
    if (request.method !== 'GET') {
      return jsonResponse({ error: 'Method not allowed' }, 405);
    }

    const startedAt = performance.now();
    try {
      const session = getSessionFromRequest(request);
      if (!session) {
        recordMetric('auth.me', 1, { outcome: 'anonymous' });
        return jsonResponse({ authenticated: false }, 200);
      }

      const userDoc = await getPlayer(session.key);
      if (!userDoc) {
        recordMetric('auth.me', 1, { outcome: 'missing_user' });
        return jsonResponse(
          { authenticated: false },
          200,
          { 'Set-Cookie': clearSessionCookie(request) }
        );
      }

      const save = sanitizeSave(userDoc.save);
      const stats = buildRankSummary(userDoc.key, userDoc.nickname, save, userDoc.updatedAt);

      recordMetric('auth.me', 1, { outcome: 'authenticated' });
      return jsonResponse({
        authenticated: true,
        user: { key: userDoc.key, nickname: userDoc.nickname },
        save,
        stats
      });
    } catch (err) {
      console.error('Session check error:', err);
      recordMetric('auth.me', 1, { outcome: isStorageUnavailable(err) ? 'storage_unavailable' : 'error' });
      if (isStorageUnavailable(err)) {
        return jsonResponse({ authenticated: false, error: err.message, code: 'STORAGE_UNAVAILABLE' }, 503);
      }
      return jsonResponse({ authenticated: false, error: 'Lỗi kiểm tra phiên đăng nhập' }, 500);
    } finally {
      recordMetric('auth.duration_ms', performance.now() - startedAt, { endpoint: 'me' });
    }
  }
};
