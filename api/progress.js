import {
  getPlayer,
  getSessionFromRequest,
  isStorageUnavailable,
  jsonResponse,
  mergeSaves,
  recordMetric,
  updatePlayerSave
} from '../lib/store.js';

export default {
  async fetch(request) {
    if (request.method !== 'POST') {
      return jsonResponse({ error: 'Method not allowed' }, 405);
    }

    const startedAt = performance.now();
    try {
      const session = getSessionFromRequest(request);
      if (!session) {
        recordMetric('progress.sync', 1, { outcome: 'unauthorized' });
        return jsonResponse({ error: 'Vui lòng đăng nhập để đồng bộ tiến độ.' }, 401);
      }

      const body = await request.json().catch(() => null);
      const incomingSave = body && body.save ? body.save : body;

      const userDoc = await getPlayer(session.key);
      if (!userDoc) {
        recordMetric('progress.sync', 1, { outcome: 'missing_user' });
        return jsonResponse({ error: 'Không tìm thấy tài khoản.' }, 404);
      }

      const mergedSave = mergeSaves(userDoc.save, incomingSave);
      const now = Date.now();
      const { save, stats } = await updatePlayerSave(userDoc.key, userDoc.nickname, mergedSave, now);

      recordMetric('progress.sync', 1, { outcome: 'success' });
      return jsonResponse({ ok: true, save, stats });
    } catch (err) {
      console.error('Progress sync error:', err);
      recordMetric('progress.sync', 1, { outcome: isStorageUnavailable(err) ? 'storage_unavailable' : 'error' });
      if (isStorageUnavailable(err)) {
        return jsonResponse({ error: err.message, code: 'STORAGE_UNAVAILABLE' }, 503);
      }
      return jsonResponse({ error: 'Không thể đồng bộ tiến độ lên cloud.' }, 500);
    } finally {
      recordMetric('progress.duration_ms', performance.now() - startedAt, { endpoint: 'sync' });
    }
  }
};
