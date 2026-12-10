import {
  fetchLeaderboard,
  getSessionFromRequest,
  isStorageUnavailable,
  jsonResponse,
  recordMetric
} from '../lib/store.js';

export default {
  async fetch(request) {
    if (request.method !== 'GET') {
      return jsonResponse({ error: 'Method not allowed' }, 405);
    }

    const startedAt = performance.now();
    try {
      const session = getSessionFromRequest(request);
      const { entries, totalPlayers, myEntry } = await fetchLeaderboard(session ? session.key : null, 50);

      recordMetric('leaderboard.fetch', 1, { outcome: 'success' });
      return jsonResponse({
        entries,
        totalPlayers,
        myEntry
      });
    } catch (err) {
      console.error('Leaderboard error:', err);
      recordMetric('leaderboard.fetch', 1, { outcome: isStorageUnavailable(err) ? 'storage_unavailable' : 'error' });
      if (isStorageUnavailable(err)) {
        return jsonResponse({ error: err.message, code: 'STORAGE_UNAVAILABLE' }, 503);
      }
      return jsonResponse({ error: 'Không thể tải Bảng Xếp Hạng.' }, 500);
    } finally {
      recordMetric('leaderboard.duration_ms', performance.now() - startedAt, { endpoint: 'leaderboard' });
    }
  }
};
