import {
  getSessionFromRequest,
  jsonResponse,
  listAllRankBlobs,
  readPrivateJson,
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
      const blobs = await listAllRankBlobs();

      const items = (
        await Promise.all(
          blobs.map((b) =>
            readPrivateJson(b.pathname).catch(() => null)
          )
        )
      ).filter(Boolean);

      items.sort((a, b) => {
        if ((b.totalScore || 0) !== (a.totalScore || 0)) {
          return (b.totalScore || 0) - (a.totalScore || 0);
        }
        if ((b.masteredCount || 0) !== (a.masteredCount || 0)) {
          return (b.masteredCount || 0) - (a.masteredCount || 0);
        }
        if ((b.totalStars || 0) !== (a.totalStars || 0)) {
          return (b.totalStars || 0) - (a.totalStars || 0);
        }
        if ((b.bestWpm || 0) !== (a.bestWpm || 0)) {
          return (b.bestWpm || 0) - (a.bestWpm || 0);
        }
        if ((b.totalCoins || 0) !== (a.totalCoins || 0)) {
          return (b.totalCoins || 0) - (a.totalCoins || 0);
        }
        return (a.updatedAt || 0) - (b.updatedAt || 0);
      });

      const ranked = items.map((entry, idx) => ({
        rank: idx + 1,
        key: entry.key,
        nickname: entry.nickname,
        totalScore: entry.totalScore || 0,
        masteredCount: entry.masteredCount || 0,
        totalStars: entry.totalStars || 0,
        stagesCleared: entry.stagesCleared || 0,
        bestWpm: entry.bestWpm || 0,
        totalCoins: entry.totalCoins || 0,
        updatedAt: entry.updatedAt || 0,
        isMe: Boolean(session && entry.key === session.key)
      }));

      const myEntry = session ? ranked.find((r) => r.key === session.key) || null : null;

      recordMetric('leaderboard.fetch', 1, { outcome: 'success' });
      return jsonResponse({
        entries: ranked.slice(0, 50),
        totalPlayers: ranked.length,
        myEntry
      });
    } catch (err) {
      console.error('Leaderboard error:', err);
      recordMetric('leaderboard.fetch', 1, { outcome: 'error' });
      return jsonResponse({ error: 'Không thể tải Bảng Xếp Hạng.' }, 500);
    } finally {
      recordMetric('leaderboard.duration_ms', performance.now() - startedAt, { endpoint: 'leaderboard' });
    }
  }
};
