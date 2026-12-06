import {
  buildRankSummary,
  createEmptySave,
  createSessionCookie,
  hashPassword,
  jsonResponse,
  normalizeNickname,
  readPrivateJson,
  recordMetric,
  validatePassword,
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
        recordMetric('auth.register', 1, { outcome: 'invalid_nickname' });
        return jsonResponse({ error: nickCheck.error }, 400);
      }

      const pwCheck = validatePassword(body && body.password);
      if (pwCheck.error) {
        recordMetric('auth.register', 1, { outcome: 'invalid_password' });
        return jsonResponse({ error: pwCheck.error }, 400);
      }

      const { key, nickname } = nickCheck;
      const userPath = `users/${key}.json`;
      const existing = await readPrivateJson(userPath);
      if (existing) {
        recordMetric('auth.register', 1, { outcome: 'duplicate' });
        return jsonResponse(
          { error: `Nickname "${existing.nickname}" đã tồn tại! Bé hãy chọn tên khác hoặc chuyển sang tab Đăng nhập.` },
          409
        );
      }

      const { salt, hash } = await hashPassword(pwCheck.password);
      const now = Date.now();
      const save = createEmptySave();
      const userDoc = {
        key,
        nickname,
        salt,
        passwordHash: hash,
        createdAt: now,
        updatedAt: now,
        save
      };

      try {
        await writePrivateJson(userPath, userDoc, false);
      } catch (writeErr) {
        const msg = String(writeErr && writeErr.message ? writeErr.message : '');
        if (/exist|overwrite|already|409/i.test(msg)) {
          recordMetric('auth.register', 1, { outcome: 'duplicate' });
          return jsonResponse({ error: 'Nickname này vừa được người khác đăng ký. Bé hãy thử tên khác nhé!' }, 409);
        }
        throw writeErr;
      }

      const stats = buildRankSummary(key, nickname, save, now);
      await writePrivateJson(`ranks/${key}.json`, stats, true);

      recordMetric('auth.register', 1, { outcome: 'success' });
      return jsonResponse(
        {
          authenticated: true,
          user: { key, nickname },
          save,
          stats
        },
        201,
        { 'Set-Cookie': createSessionCookie({ key, nickname }, request) }
      );
    } catch (err) {
      console.error('Register error:', err);
      recordMetric('auth.register', 1, { outcome: 'error' });
      return jsonResponse({ error: 'Không thể tạo tài khoản lúc này. Vui lòng thử lại sau.' }, 500);
    } finally {
      recordMetric('auth.duration_ms', performance.now() - startedAt, { endpoint: 'register' });
    }
  }
};
