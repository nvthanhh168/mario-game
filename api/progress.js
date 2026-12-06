import {
  buildRankSummary,
  getSessionFromRequest,
  jsonResponse,
  mergeSaves,
  readPrivateJson,
  recordMetric,
  writePrivateJson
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

      const userPath = `users/${session.key}.json`;
      const userDoc = await readPrivateJson(userPath);
      if (!userDoc) {
        recordMetric('progress.sync', 1, { outcome: 'missing_user' });
        return jsonResponse({ error: 'Không tìm thấy tài khoản.' }, 404);
      }

      const mergedSave = mergeSaves(userDoc.save, incomingSave);
      const now = Date.now();
      const updatedUser = {
        ...userDoc,
        updatedAt: now,
        save: mergedSave
      };
      const stats = buildRankSummary(userDoc.key, userDoc.nickname, mergedSave, now);

      await Promise.all([
        writePrivateJson(userPath, updatedUser, true),
        writePrivateJson(`ranks/${userDoc.key}.json`, stats, true)
      ]);

      recordMetric('progress.sync', 1, { outcome: 'success' });
      return jsonResponse({ ok: true, save: mergedSave, stats });
    } catch (err) {
      console.error('Progress sync error:', err);
      recordMetric('progress.sync', 1, { outcome: 'error' });
      return jsonResponse({ error: 'Không thể đồng bộ tiến độ lên cloud.' }, 500);
    } finally {
      recordMetric('progress.duration_ms', performance.now() - startedAt, { endpoint: 'sync' });
    }
  }
};
