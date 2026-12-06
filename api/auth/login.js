import {
  buildRankSummary,
  createSessionCookie,
  jsonResponse,
  normalizeNickname,
  readPrivateJson,
  recordMetric,
  sanitizeSave,
  validatePassword,
  verifyPassword,
  writePrivateJson
} from '../../lib/store.js';

export default {
  async fetch(request) {
    if (request.method !== 'POST') {
      return jsonResponse({ error: 'Method not allowed' }, 405);
    }

    const startedAt = performance.now();
    try {
      const body = await request.json().catch(() => null);
      const nickCheck = normalizeNickname(body && body.nickname);
      if (nickCheck.error) {
        recordMetric('auth.login', 1, { outcome: 'invalid_input' });
        return jsonResponse({ error: nickCheck.error }, 400);
      }

      const pwCheck = validatePassword(body && body.password);
      if (pwCheck.error) {
        recordMetric('auth.login', 1, { outcome: 'invalid_input' });
        return jsonResponse({ error: pwCheck.error }, 400);
      }

      const userDoc = await readPrivateJson(`users/${nickCheck.key}.json`);
      if (!userDoc) {
        recordMetric('auth.login', 1, { outcome: 'not_found' });
        return jsonResponse({ error: 'Chưa có Nickname này! Bé hãy chuyển sang tab Đăng ký nhé.' }, 401);
      }

      const valid = await verifyPassword(pwCheck.password, userDoc.salt, userDoc.passwordHash);
      if (!valid) {
        recordMetric('auth.login', 1, { outcome: 'wrong_password' });
        return jsonResponse({ error: 'Mật khẩu chưa đúng. Bé kiểm tra lại rồi thử nhé!' }, 401);
      }

      const save = sanitizeSave(userDoc.save);
      const stats = buildRankSummary(userDoc.key, userDoc.nickname, save, userDoc.updatedAt);

      // Ensure leaderboard index record exists if missing
      const existingRank = await readPrivateJson(`ranks/${userDoc.key}.json`);
      if (!existingRank) {
        await writePrivateJson(`ranks/${userDoc.key}.json`, stats, true);
      }

      recordMetric('auth.login', 1, { outcome: 'success' });
      return jsonResponse(
        {
          authenticated: true,
          user: { key: userDoc.key, nickname: userDoc.nickname },
          save,
          stats
        },
        200,
        { 'Set-Cookie': createSessionCookie({ key: userDoc.key, nickname: userDoc.nickname }, request) }
      );
    } catch (err) {
      console.error('Login error:', err);
      recordMetric('auth.login', 1, { outcome: 'error' });
      return jsonResponse({ error: 'Không thể đăng nhập lúc này. Vui lòng thử lại.' }, 500);
    } finally {
      recordMetric('auth.duration_ms', performance.now() - startedAt, { endpoint: 'login' });
    }
  }
};
