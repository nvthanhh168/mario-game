import { clearSessionCookie, jsonResponse } from '../../lib/store.js';

export default {
  async fetch(request) {
    if (request.method !== 'POST') {
      return jsonResponse({ error: 'Method not allowed' }, 405);
    }
    return jsonResponse(
      { ok: true },
      200,
      { 'Set-Cookie': clearSessionCookie(request) }
    );
  }
};
