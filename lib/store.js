/**
 * Shared auth, cryptographic session, private Vercel Blob storage, and save-merge helpers
 */
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { get, list, put } from '@vercel/blob';
import { metric } from '@vercel/functions';

const scryptAsync = promisify(crypto.scrypt);
const COOKIE_NAME = 'mg_session';
const SESSION_TTL_SEC = 30 * 24 * 60 * 60;

export const DEFAULT_PREFS = {
  sfx: true,
  voice: true,
  voiceMode: 'native',
  showMeaning: true,
  showKeyboard: true
};

export function createEmptySave() {
  return {
    unlockedIndex: 0,
    unlockAll: false,
    stars: {},
    bestWpm: {},
    bestScore: {},
    totalCoins: 0,
    masteredWords: [],
    prefs: { ...DEFAULT_PREFS }
  };
}

export function normalizeNickname(raw) {
  if (typeof raw !== 'string') {
    return { error: 'Vui lòng nhập Nickname.' };
  }
  const displayName = raw.trim().replace(/\s+/g, ' ');
  if (displayName.length < 2 || displayName.length > 20) {
    return { error: 'Nickname phải từ 2 đến 20 ký tự.' };
  }
  const ascii = displayName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 24);

  if (ascii.length < 2 || !/[a-z0-9]/.test(ascii)) {
    return { error: 'Nickname cần chứa ít nhất 2 chữ cái hoặc chữ số.' };
  }

  return { key: ascii, nickname: displayName };
}

export function validatePassword(raw) {
  if (typeof raw !== 'string' || raw.length < 4 || raw.length > 64) {
    return { error: 'Mật khẩu cần từ 4 đến 64 ký tự.' };
  }
  return { password: raw };
}

export async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await scryptAsync(password, salt, 64);
  return { salt, hash: Buffer.from(derived).toString('hex') };
}

export async function verifyPassword(password, salt, expectedHex) {
  if (!salt || !expectedHex) return false;
  const derived = Buffer.from(await scryptAsync(password, salt, 64));
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function getSigningKey() {
  if (process.env.AUTH_SECRET) {
    return Buffer.from(process.env.AUTH_SECRET, 'utf8');
  }
  const blobToken = process.env.BLOB_READ_WRITE_TOKEN;
  if (blobToken) {
    return crypto.createHmac('sha256', 'mario-game-session-key-v1').update(blobToken).digest();
  }
  throw new Error('Server storage/session secret is not configured');
}

function isHttpsRequest(request) {
  const proto = request.headers.get('x-forwarded-proto') || '';
  return proto.includes('https') || Boolean(process.env.VERCEL);
}

export function createSessionCookie(user, request) {
  const payload = {
    u: user.key,
    n: user.nickname,
    exp: Date.now() + SESSION_TTL_SEC * 1000
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSigningKey()).update(encoded).digest('base64url');
  const secureAttr = isHttpsRequest(request) ? '; Secure' : '';
  return `${COOKIE_NAME}=${encoded}.${sig}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_TTL_SEC}${secureAttr}`;
}

export function clearSessionCookie(request) {
  const secureAttr = isHttpsRequest(request) ? '; Secure' : '';
  return `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secureAttr}`;
}

export function getSessionFromRequest(request) {
  const cookieHeader = request.headers.get('cookie') || '';
  const pairs = cookieHeader.split(';');
  let rawToken = '';
  for (const part of pairs) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    if (k === COOKIE_NAME) {
      rawToken = part.slice(idx + 1).trim();
      break;
    }
  }
  if (!rawToken || !rawToken.includes('.')) return null;

  const [encoded, sig] = rawToken.split('.');
  if (!encoded || !sig) return null;

  try {
    const expectedSig = crypto.createHmac('sha256', getSigningKey()).update(encoded).digest();
    const givenSig = Buffer.from(sig, 'base64url');
    if (givenSig.length !== expectedSig.length || !crypto.timingSafeEqual(givenSig, expectedSig)) {
      return null;
    }
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!parsed || !parsed.u || !parsed.exp || Date.now() > parsed.exp) {
      return null;
    }
    return { key: String(parsed.u), nickname: String(parsed.n || parsed.u) };
  } catch (_err) {
    return null;
  }
}

export async function readPrivateJson(pathname) {
  try {
    const result = await get(pathname, { access: 'private', useCache: false });
    if (!result || result.statusCode !== 200 || !result.stream) {
      return null;
    }
    const text = await new Response(result.stream).text();
    return JSON.parse(text);
  } catch (err) {
    const msg = String(err && err.message ? err.message : '');
    if (/not found|404|does not exist/i.test(msg)) {
      return null;
    }
    throw err;
  }
}

export async function writePrivateJson(pathname, data, allowOverwrite = true) {
  return put(pathname, JSON.stringify(data), {
    access: 'private',
    allowOverwrite,
    addRandomSuffix: false,
    contentType: 'application/json'
  });
}

export async function listAllRankBlobs() {
  const collected = [];
  let cursor;
  do {
    const page = await list({ prefix: 'ranks/', limit: 500, cursor });
    collected.push(...(page.blobs || []));
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor && collected.length < 500);
  return collected;
}

export function sanitizeSave(raw) {
  const base = createEmptySave();
  if (!raw || typeof raw !== 'object') return base;

  base.unlockedIndex = Number.isFinite(raw.unlockedIndex)
    ? Math.max(0, Math.min(500, Math.floor(raw.unlockedIndex)))
    : 0;
  base.unlockAll = Boolean(raw.unlockAll);
  base.totalCoins = Number.isFinite(raw.totalCoins)
    ? Math.max(0, Math.min(10000000, Math.floor(raw.totalCoins)))
    : 0;

  if (raw.stars && typeof raw.stars === 'object') {
    for (const [id, val] of Object.entries(raw.stars)) {
      if (typeof id === 'string' && /^\d+-\d+$/.test(id)) {
        const s = Math.max(0, Math.min(3, Math.floor(Number(val) || 0)));
        if (s > 0) base.stars[id] = s;
      }
    }
  }

  if (raw.bestWpm && typeof raw.bestWpm === 'object') {
    for (const [id, val] of Object.entries(raw.bestWpm)) {
      if (typeof id === 'string' && /^\d+-\d+$/.test(id)) {
        const w = Math.max(0, Math.min(300, Math.floor(Number(val) || 0)));
        if (w > 0) base.bestWpm[id] = w;
      }
    }
  }

  if (raw.bestScore && typeof raw.bestScore === 'object') {
    for (const [id, val] of Object.entries(raw.bestScore)) {
      if (typeof id === 'string' && /^\d+-\d+$/.test(id)) {
        const sc = Math.max(0, Math.min(50000, Math.floor(Number(val) || 0)));
        if (sc > 0) base.bestScore[id] = sc;
      }
    }
  }

  if (Array.isArray(raw.masteredWords)) {
    const dedup = new Set();
    for (const item of raw.masteredWords) {
      if (typeof item === 'string') {
        const clean = item.trim().toUpperCase();
        if (clean && clean.length <= 40) dedup.add(clean);
      }
      if (dedup.size >= 5000) break;
    }
    base.masteredWords = Array.from(dedup);
  }

  if (raw.prefs && typeof raw.prefs === 'object') {
    base.prefs = {
      sfx: typeof raw.prefs.sfx === 'boolean' ? raw.prefs.sfx : DEFAULT_PREFS.sfx,
      voice: typeof raw.prefs.voice === 'boolean' ? raw.prefs.voice : DEFAULT_PREFS.voice,
      voiceMode: typeof raw.prefs.voiceMode === 'string' ? raw.prefs.voiceMode.slice(0, 120) : DEFAULT_PREFS.voiceMode,
      showMeaning: typeof raw.prefs.showMeaning === 'boolean' ? raw.prefs.showMeaning : DEFAULT_PREFS.showMeaning,
      showKeyboard: typeof raw.prefs.showKeyboard === 'boolean' ? raw.prefs.showKeyboard : DEFAULT_PREFS.showKeyboard
    };
  }

  return base;
}

export function mergeSaves(serverRaw, clientRaw) {
  const srv = sanitizeSave(serverRaw);
  const cli = sanitizeSave(clientRaw);

  const stars = { ...srv.stars };
  for (const [id, val] of Object.entries(cli.stars)) {
    stars[id] = Math.max(stars[id] || 0, val);
  }

  const bestWpm = { ...srv.bestWpm };
  for (const [id, val] of Object.entries(cli.bestWpm)) {
    bestWpm[id] = Math.max(bestWpm[id] || 0, val);
  }

  const bestScore = { ...srv.bestScore };
  for (const [id, val] of Object.entries(cli.bestScore)) {
    bestScore[id] = Math.max(bestScore[id] || 0, val);
  }

  const wordSet = new Set([...srv.masteredWords, ...cli.masteredWords]);

  return {
    unlockedIndex: Math.max(srv.unlockedIndex, cli.unlockedIndex),
    unlockAll: cli.unlockAll || srv.unlockAll,
    stars,
    bestWpm,
    bestScore,
    totalCoins: Math.max(srv.totalCoins, cli.totalCoins),
    masteredWords: Array.from(wordSet),
    prefs: { ...srv.prefs, ...cli.prefs }
  };
}

export function buildRankSummary(key, nickname, save, updatedAt) {
  const starValues = Object.values(save.stars || {});
  const wpmValues = Object.values(save.bestWpm || {});
  const scoreValues = Object.values(save.bestScore || {});
  return {
    key,
    nickname,
    totalScore: scoreValues.reduce((acc, n) => acc + n, 0),
    masteredCount: (save.masteredWords || []).length,
    totalStars: starValues.reduce((acc, n) => acc + n, 0),
    stagesCleared: starValues.filter((n) => n > 0).length,
    bestWpm: wpmValues.length ? Math.max(...wpmValues) : 0,
    totalCoins: save.totalCoins || 0,
    updatedAt: updatedAt || Date.now()
  };
}

export function jsonResponse(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...headers
    }
  });
}

export function recordMetric(name, value, tags) {
  try {
    metric(name, value, tags);
  } catch (_err) {
    // No-op outside Vercel Function runtime
  }
}
