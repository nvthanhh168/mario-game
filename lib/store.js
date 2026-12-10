/**
 * Shared auth, cryptographic session, Neon Postgres storage (with optional legacy Blob migration),
 * and save-merge helpers.
 */
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { neon } from '@neondatabase/serverless';
import { get as blobGet } from '@vercel/blob';
import { metric } from '@vercel/functions';

const scryptAsync = promisify(crypto.scrypt);
const COOKIE_NAME = 'mg_session';
const SESSION_TTL_SEC = 30 * 24 * 60 * 60;
const BLOB_SUSPENDED_COOLDOWN_MS = 10 * 60 * 1000;

let cachedSql = null;
let cachedDbUrl = null;
let schemaReadyPromise = null;
let legacyBlobCooldownUntil = 0;

export class StorageUnavailableError extends Error {
  constructor(message, code = 'STORAGE_UNAVAILABLE') {
    super(message);
    this.name = 'StorageUnavailableError';
    this.code = code;
    this.status = 503;
  }
}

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

function getDatabaseUrl() {
  return (
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.NEON_DATABASE_URL ||
    ''
  ).trim();
}

function deriveSecret(seed) {
  return crypto.createHmac('sha256', 'mario-game-session-key-v1').update(seed).digest();
}

function getSigningKey() {
  if (process.env.AUTH_SECRET) {
    return Buffer.from(process.env.AUTH_SECRET, 'utf8');
  }
  const dbUrl = getDatabaseUrl();
  if (dbUrl) {
    return deriveSecret(dbUrl);
  }
  const blobToken = process.env.BLOB_READ_WRITE_TOKEN;
  if (blobToken) {
    return deriveSecret(blobToken);
  }
  throw new StorageUnavailableError('Server session secret is not configured');
}

function getVerificationKeys() {
  const keys = [];
  if (process.env.AUTH_SECRET) {
    keys.push(Buffer.from(process.env.AUTH_SECRET, 'utf8'));
  }
  const dbUrl = getDatabaseUrl();
  if (dbUrl) {
    keys.push(deriveSecret(dbUrl));
  }
  const blobToken = process.env.BLOB_READ_WRITE_TOKEN;
  if (blobToken) {
    keys.push(deriveSecret(blobToken));
  }
  return keys;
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
    const givenSig = Buffer.from(sig, 'base64url');
    const keys = getVerificationKeys();
    const matched = keys.some((keyBuf) => {
      const expectedSig = crypto.createHmac('sha256', keyBuf).update(encoded).digest();
      return givenSig.length === expectedSig.length && crypto.timingSafeEqual(givenSig, expectedSig);
    });
    if (!matched) return null;

    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!parsed || !parsed.u || !parsed.exp || Date.now() > parsed.exp) {
      return null;
    }
    return { key: String(parsed.u), nickname: String(parsed.n || parsed.u) };
  } catch (_err) {
    return null;
  }
}

function getSql() {
  const dbUrl = getDatabaseUrl();
  if (!dbUrl) {
    throw new StorageUnavailableError(
      'Cơ sở dữ liệu chưa được kết nối trên máy chủ. Vui lòng hoàn tất kết nối Neon Postgres trên Vercel.'
    );
  }
  if (!cachedSql || cachedDbUrl !== dbUrl) {
    cachedSql = neon(dbUrl);
    cachedDbUrl = dbUrl;
    schemaReadyPromise = null;
  }
  return cachedSql;
}

async function ensureSchema() {
  const sql = getSql();
  if (!schemaReadyPromise) {
    schemaReadyPromise = (async () => {
      await sql`
        CREATE TABLE IF NOT EXISTS players (
          key TEXT PRIMARY KEY,
          nickname TEXT NOT NULL,
          salt TEXT NOT NULL,
          password_hash TEXT NOT NULL,
          save JSONB NOT NULL DEFAULT '{}'::jsonb,
          total_score INTEGER NOT NULL DEFAULT 0,
          mastered_count INTEGER NOT NULL DEFAULT 0,
          total_stars INTEGER NOT NULL DEFAULT 0,
          stages_cleared INTEGER NOT NULL DEFAULT 0,
          best_wpm INTEGER NOT NULL DEFAULT 0,
          total_coins INTEGER NOT NULL DEFAULT 0,
          created_at BIGINT NOT NULL,
          updated_at BIGINT NOT NULL,
          blob_migrated BOOLEAN NOT NULL DEFAULT FALSE
        )
      `;
      await sql`
        ALTER TABLE players
        ADD COLUMN IF NOT EXISTS blob_migrated BOOLEAN NOT NULL DEFAULT FALSE
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS idx_players_leaderboard
        ON players (
          total_score DESC,
          mastered_count DESC,
          total_stars DESC,
          best_wpm DESC,
          total_coins DESC,
          updated_at ASC
        )
      `;
    })().catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
  }
  await schemaReadyPromise;
  return sql;
}

function rowToPlayer(row) {
  if (!row) return null;
  let parsedSave = row.save;
  if (typeof parsedSave === 'string') {
    try {
      parsedSave = JSON.parse(parsedSave);
    } catch (_e) {
      parsedSave = createEmptySave();
    }
  }
  return {
    key: String(row.key),
    nickname: String(row.nickname),
    salt: String(row.salt),
    passwordHash: String(row.password_hash),
    save: sanitizeSave(parsedSave),
    createdAt: Number(row.created_at) || Date.now(),
    updatedAt: Number(row.updated_at) || Date.now(),
    blobMigrated: Boolean(row.blob_migrated)
  };
}

async function tryReadLegacyBlobUser(key) {
  if (!process.env.BLOB_READ_WRITE_TOKEN) return { status: 'disabled', user: null };
  if (Date.now() < legacyBlobCooldownUntil) return { status: 'cooldown', user: null };

  try {
    const result = await blobGet(`users/${key}.json`, { access: 'private', useCache: false });
    if (!result || result.statusCode !== 200 || !result.stream) {
      return { status: 'not_found', user: null };
    }
    const text = await new Response(result.stream).text();
    const doc = JSON.parse(text);
    if (!doc || !doc.key || !doc.salt || !doc.passwordHash) {
      return { status: 'not_found', user: null };
    }
    return {
      status: 'found',
      user: {
        key: String(doc.key),
        nickname: String(doc.nickname || doc.key),
        salt: String(doc.salt),
        passwordHash: String(doc.passwordHash),
        save: sanitizeSave(doc.save),
        createdAt: Number(doc.createdAt) || Date.now(),
        updatedAt: Number(doc.updatedAt) || Date.now(),
        blobMigrated: true
      }
    };
  } catch (err) {
    const msg = String(err && err.message ? err.message : '');
    if (/not found|404|does not exist/i.test(msg)) {
      return { status: 'not_found', user: null };
    }
    if (/403|forbidden|suspended|quota|limit/i.test(msg)) {
      legacyBlobCooldownUntil = Date.now() + BLOB_SUSPENDED_COOLDOWN_MS;
      return { status: 'suspended', user: null };
    }
    return { status: 'error', user: null };
  }
}

export async function getPlayer(key, { allowLegacyMigration = true } = {}) {
  const startedAt = performance.now();
  try {
    const sql = await ensureSchema();
    const rows = await sql`
      SELECT key, nickname, salt, password_hash, save, created_at, updated_at, blob_migrated
      FROM players
      WHERE key = ${key}
      LIMIT 1
    `;
    if (rows.length > 0) {
      let player = rowToPlayer(rows[0]);
      if (allowLegacyMigration && !player.blobMigrated) {
        const legacyRes = await tryReadLegacyBlobUser(key);
        if (legacyRes.status === 'found' && legacyRes.user) {
          const mergedSave = mergeSaves(player.save, legacyRes.user.save);
          const mergedUpdatedAt = Math.max(player.updatedAt, legacyRes.user.updatedAt);
          const { save } = await updatePlayerSave(player.key, player.nickname, mergedSave, mergedUpdatedAt, true);
          player = { ...player, save, updatedAt: mergedUpdatedAt, blobMigrated: true };
          recordMetric('db.query_ms', performance.now() - startedAt, { op: 'get_player', outcome: 'merged_legacy' });
          return player;
        }
        if (legacyRes.status === 'not_found') {
          await sql`UPDATE players SET blob_migrated = TRUE WHERE key = ${key}`.catch(() => null);
          player.blobMigrated = true;
        }
      }
      recordMetric('db.query_ms', performance.now() - startedAt, { op: 'get_player', outcome: 'hit' });
      return player;
    }

    if (allowLegacyMigration) {
      const legacyRes = await tryReadLegacyBlobUser(key);
      if (legacyRes.status === 'found' && legacyRes.user) {
        await createPlayer(legacyRes.user).catch(() => false);
        recordMetric('db.query_ms', performance.now() - startedAt, { op: 'get_player', outcome: 'migrated' });
        return legacyRes.user;
      }
    }

    recordMetric('db.query_ms', performance.now() - startedAt, { op: 'get_player', outcome: 'miss' });
    return null;
  } catch (err) {
    recordMetric('db.query_ms', performance.now() - startedAt, { op: 'get_player', outcome: 'error' });
    throw err;
  }
}

export async function createPlayer(userDoc) {
  const startedAt = performance.now();
  try {
    const sql = await ensureSchema();
    const save = sanitizeSave(userDoc.save);
    const createdAt = Number(userDoc.createdAt) || Date.now();
    const updatedAt = Number(userDoc.updatedAt) || createdAt;
    const blobMigrated = Boolean(userDoc.blobMigrated);
    const stats = buildRankSummary(userDoc.key, userDoc.nickname, save, updatedAt);

    const rows = await sql`
      INSERT INTO players (
        key,
        nickname,
        salt,
        password_hash,
        save,
        total_score,
        mastered_count,
        total_stars,
        stages_cleared,
        best_wpm,
        total_coins,
        created_at,
        updated_at,
        blob_migrated
      )
      VALUES (
        ${userDoc.key},
        ${userDoc.nickname},
        ${userDoc.salt},
        ${userDoc.passwordHash},
        ${JSON.stringify(save)}::jsonb,
        ${stats.totalScore},
        ${stats.masteredCount},
        ${stats.totalStars},
        ${stats.stagesCleared},
        ${stats.bestWpm},
        ${stats.totalCoins},
        ${createdAt},
        ${updatedAt},
        ${blobMigrated}
      )
      ON CONFLICT (key) DO NOTHING
      RETURNING key
    `;

    const inserted = rows.length > 0;
    recordMetric('db.query_ms', performance.now() - startedAt, {
      op: 'create_player',
      outcome: inserted ? 'created' : 'duplicate'
    });
    return inserted;
  } catch (err) {
    recordMetric('db.query_ms', performance.now() - startedAt, { op: 'create_player', outcome: 'error' });
    throw err;
  }
}

export async function updatePlayerSave(key, nickname, save, updatedAt = Date.now(), markBlobMigrated = false) {
  const startedAt = performance.now();
  try {
    const sql = await ensureSchema();
    const cleanSave = sanitizeSave(save);
    const stats = buildRankSummary(key, nickname, cleanSave, updatedAt);

    const rows = await sql`
      UPDATE players
      SET
        save = ${JSON.stringify(cleanSave)}::jsonb,
        total_score = ${stats.totalScore},
        mastered_count = ${stats.masteredCount},
        total_stars = ${stats.totalStars},
        stages_cleared = ${stats.stagesCleared},
        best_wpm = ${stats.bestWpm},
        total_coins = ${stats.totalCoins},
        updated_at = ${updatedAt},
        blob_migrated = CASE WHEN ${markBlobMigrated} THEN TRUE ELSE blob_migrated END
      WHERE key = ${key}
      RETURNING key
    `;

    const updated = rows.length > 0;
    recordMetric('db.query_ms', performance.now() - startedAt, {
      op: 'update_save',
      outcome: updated ? 'success' : 'missing'
    });
    return { updated, save: cleanSave, stats };
  } catch (err) {
    recordMetric('db.query_ms', performance.now() - startedAt, { op: 'update_save', outcome: 'error' });
    throw err;
  }
}

function mapLeaderboardRow(row, sessionKey) {
  return {
    rank: Number(row.rank) || 0,
    key: String(row.key),
    nickname: String(row.nickname),
    totalScore: Number(row.total_score) || 0,
    masteredCount: Number(row.mastered_count) || 0,
    totalStars: Number(row.total_stars) || 0,
    stagesCleared: Number(row.stages_cleared) || 0,
    bestWpm: Number(row.best_wpm) || 0,
    totalCoins: Number(row.total_coins) || 0,
    updatedAt: Number(row.updated_at) || 0,
    isMe: Boolean(sessionKey && String(row.key) === sessionKey)
  };
}

export async function fetchLeaderboard(sessionKey = null, limit = 50) {
  const startedAt = performance.now();
  try {
    const sql = await ensureSchema();
    const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));

    const [topRows, countRows] = await Promise.all([
      sql`
        SELECT
          ROW_NUMBER() OVER (
            ORDER BY total_score DESC, mastered_count DESC, total_stars DESC, best_wpm DESC, total_coins DESC, updated_at ASC
          )::int AS rank,
          key,
          nickname,
          total_score,
          mastered_count,
          total_stars,
          stages_cleared,
          best_wpm,
          total_coins,
          updated_at
        FROM players
        ORDER BY total_score DESC, mastered_count DESC, total_stars DESC, best_wpm DESC, total_coins DESC, updated_at ASC
        LIMIT ${safeLimit}
      `,
      sql`SELECT COUNT(*)::int AS total FROM players`
    ]);

    const entries = topRows.map((row) => mapLeaderboardRow(row, sessionKey));
    const totalPlayers = Number(countRows[0] && countRows[0].total) || entries.length;
    let myEntry = sessionKey ? entries.find((r) => r.key === sessionKey) || null : null;

    if (sessionKey && !myEntry) {
      const myRows = await sql`
        WITH ranked AS (
          SELECT
            ROW_NUMBER() OVER (
              ORDER BY total_score DESC, mastered_count DESC, total_stars DESC, best_wpm DESC, total_coins DESC, updated_at ASC
            )::int AS rank,
            key,
            nickname,
            total_score,
            mastered_count,
            total_stars,
            stages_cleared,
            best_wpm,
            total_coins,
            updated_at
          FROM players
        )
        SELECT * FROM ranked WHERE key = ${sessionKey} LIMIT 1
      `;
      if (myRows.length > 0) {
        myEntry = mapLeaderboardRow(myRows[0], sessionKey);
      }
    }

    recordMetric('db.query_ms', performance.now() - startedAt, { op: 'leaderboard', outcome: 'success' });
    return { entries, totalPlayers, myEntry };
  } catch (err) {
    recordMetric('db.query_ms', performance.now() - startedAt, { op: 'leaderboard', outcome: 'error' });
    throw err;
  }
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

export function isStorageUnavailable(err) {
  return err instanceof StorageUnavailableError || (err && err.code === 'STORAGE_UNAVAILABLE');
}

export function recordMetric(name, value, tags) {
  try {
    metric(name, value, tags);
  } catch (_err) {
    // No-op outside Vercel Function runtime
  }
}
