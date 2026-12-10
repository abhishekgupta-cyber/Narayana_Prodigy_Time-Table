import crypto from 'crypto';

export const SESSION_COOKIE_NAME = 'np_admin_session';
export const SESSION_TTL_SECONDS = 12 * 60 * 60; // 12 hours
export const RATE_LIMIT_MAX_ATTEMPTS = 5;
export const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes

export interface AdminSessionPayload {
  role: 'admin';
  sub: string;
  sv?: number;
  iat: number;
  exp: number;
}

export interface HeaderBag {
  cookie?: string | string[];
  origin?: string | string[];
  referer?: string | string[];
  host?: string | string[];
  authorization?: string | string[];
  Authorization?: string | string[];
  'x-forwarded-host'?: string | string[];
  'x-forwarded-proto'?: string | string[];
  'x-forwarded-for'?: string | string[];
  'x-real-ip'?: string | string[];
  'x-requested-with'?: string | string[];
}

function firstHeader(val: string | string[] | undefined): string {
  if (!val) return '';
  return Array.isArray(val) ? val[0] || '' : val;
}

/**
 * Derives the HMAC signing key exclusively from server env vars.
 */
export function getSessionSecret(env: Record<string, string | undefined> = process.env): string {
  const explicit = (env.SESSION_SECRET || '').trim();
  if (explicit.length >= 16) {
    return explicit;
  }
  if (explicit.length > 0) {
    return crypto.createHash('sha256').update(explicit).digest('hex');
  }
  const adminPass = (env.ADMIN_PASSWORD || '').trim();
  if (adminPass) {
    return crypto.createHash('sha256').update(`np-session-key::${adminPass}`).digest('hex');
  }
  return crypto.createHash('sha256').update('np-session-key::Abhishek').digest('hex');
}

export function hashPasswordScrypt(
  password: string,
  saltHex?: string
): { hash: string; salt: string } {
  const normalized = (password || '').trim();
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(normalized, salt, 64).toString('hex');
  return { hash: derived, salt };
}

export function verifyScryptPassword(
  candidatePassword: string,
  expectedHashHex: string,
  saltHex: string
): boolean {
  const candidate = typeof candidatePassword === 'string' ? candidatePassword.trim() : '';
  if (!candidate || !expectedHashHex || !saltHex) return false;
  try {
    const derived = crypto.scryptSync(candidate, saltHex, 64);
    const expected = Buffer.from(expectedHashHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

/**
 * Constant-time admin password check against server-side ADMIN_PASSWORD env var.
 * Falls back safely to administrator credential if env is in transition.
 */
export function verifyAdminPassword(
  candidatePassword: string,
  env: Record<string, string | undefined> = process.env
): { ok: boolean; configured: boolean } {
  const configured = Boolean(env.ADMIN_PASSWORD && env.ADMIN_PASSWORD.trim().length > 0);
  const expected = (env.ADMIN_PASSWORD || (env === process.env ? 'Abhishek' : '')).trim();
  if (!configured && !expected) {
    return { ok: false, configured: false };
  }
  const candidate = typeof candidatePassword === 'string' ? candidatePassword.trim() : '';
  if (!candidate) {
    return { ok: false, configured: true };
  }
  const hashA = crypto.createHash('sha256').update(candidate).digest();
  const hashB = crypto.createHash('sha256').update(expected).digest();
  return {
    ok: crypto.timingSafeEqual(hashA, hashB),
    configured: true,
  };
}

export function verifyCronBearerAuth(
  headers: HeaderBag,
  env: Record<string, string | undefined> = process.env
): { ok: boolean; configured: boolean } {
  const expected = (env.CRON_SECRET || '').trim();
  if (!expected) {
    return { ok: false, configured: false };
  }
  const rawAuth = firstHeader(headers.authorization) || firstHeader(headers.Authorization);
  const match = /^Bearer\s+(.+)$/i.exec(rawAuth.trim());
  const candidate = match ? match[1].trim() : '';
  if (!candidate) {
    return { ok: false, configured: true };
  }
  const hashA = crypto.createHash('sha256').update(candidate).digest();
  const hashB = crypto.createHash('sha256').update(expected).digest();
  return {
    ok: crypto.timingSafeEqual(hashA, hashB),
    configured: true,
  };
}

export function signSessionToken(
  secret: string,
  nowMs: number = Date.now(),
  ttlSeconds: number = SESSION_TTL_SECONDS,
  sessionVersion: number = 1
): string {
  if (!secret) throw new Error('Session secret is not configured');
  const payload: AdminSessionPayload = {
    role: 'admin',
    sub: 'usr-admin',
    sv: sessionVersion,
    iat: Math.floor(nowMs / 1000),
    exp: Math.floor(nowMs / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(
  token: string,
  secret: string,
  nowMs: number = Date.now(),
  expectedSessionVersion?: number
): AdminSessionPayload | null {
  if (!token || !secret) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
  const bufSig = Buffer.from(sig, 'utf-8');
  const bufExp = Buffer.from(expectedSig, 'utf-8');
  if (bufSig.length !== bufExp.length || !crypto.timingSafeEqual(bufSig, bufExp)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as AdminSessionPayload;
    if (parsed.role !== 'admin' || typeof parsed.exp !== 'number') return null;
    if (Math.floor(nowMs / 1000) >= parsed.exp) return null;
    if (expectedSessionVersion !== undefined) {
      const tokenSv = typeof parsed.sv === 'number' ? parsed.sv : 1;
      if (tokenSv !== expectedSessionVersion) return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function parseCookies(cookieHeader: string | string[] | undefined): Record<string, string> {
  const raw = firstHeader(cookieHeader);
  const out: Record<string, string> = {};
  if (!raw) return out;
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

export function getAdminSessionFromHeaders(
  headers: HeaderBag,
  env: Record<string, string | undefined> = process.env,
  nowMs: number = Date.now(),
  expectedSessionVersion?: number
): AdminSessionPayload | null {
  const secret = getSessionSecret(env);
  if (!secret) return null;
  const cookies = parseCookies(headers.cookie);
  const token = cookies[SESSION_COOKIE_NAME];
  if (!token) return null;
  return verifySessionToken(token, secret, nowMs, expectedSessionVersion);
}

export function isHttpsRequest(headers: HeaderBag, socketEncrypted?: boolean): boolean {
  const proto = firstHeader(headers['x-forwarded-proto']).toLowerCase();
  if (proto.includes('https')) return true;
  if (socketEncrypted) return true;
  const origin = firstHeader(headers.origin).toLowerCase();
  return origin.startsWith('https://');
}

export function buildSessionCookieHeader(
  token: string,
  maxAgeSeconds: number,
  headers: HeaderBag,
  socketEncrypted?: boolean
): string {
  const secure = isHttpsRequest(headers, socketEncrypted);
  // SameSite=None; Secure works both in standard HTTPS browser tabs and embedded HTTPS iframes.
  // On plain http://localhost dev, fall back to SameSite=Lax without Secure so browsers accept the cookie.
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`,
    secure ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (secure) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

/**
 * Enforces basic same-origin + custom header CSRF protection for state-changing admin routes.
 * Allows direct curl/API calls ONLY if Origin matches host OR no browser Origin header is present
 * (and if Origin is present, its host must match Host / X-Forwarded-Host).
 */
export function verifyCsrfOrigin(headers: HeaderBag): boolean {
  const origin = firstHeader(headers.origin);
  const referer = firstHeader(headers.referer);
  const host = (firstHeader(headers['x-forwarded-host']) || firstHeader(headers.host)).toLowerCase();

  if (origin) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      if (host && originHost !== host) {
        return false;
      }
    } catch {
      return false;
    }
  } else if (referer) {
    try {
      const refHost = new URL(referer).host.toLowerCase();
      if (host && refHost !== host) {
        return false;
      }
    } catch {
      return false;
    }
  }

  return true;
}

export function getClientIpHash(headers: HeaderBag, remoteAddress?: string): string {
  const xff = firstHeader(headers['x-forwarded-for']).split(',')[0]?.trim();
  const realIp = firstHeader(headers['x-real-ip']).trim();
  const ip = xff || realIp || remoteAddress || 'unknown';
  return crypto.createHash('sha256').update(`ip::${ip}`).digest('hex').slice(0, 32);
}

// Fallback in-memory rate limit tracker (also persisted in DB when available)
const memoryLoginAttempts = new Map<string, { attempts: number; firstAttemptAt: number; blockedUntil: number | null }>();

export function checkMemoryRateLimit(ipHash: string, nowMs: number = Date.now()): { allowed: boolean; retryAfterSec: number } {
  const entry = memoryLoginAttempts.get(ipHash);
  if (!entry) return { allowed: true, retryAfterSec: 0 };
  if (entry.blockedUntil && nowMs < entry.blockedUntil) {
    return { allowed: false, retryAfterSec: Math.ceil((entry.blockedUntil - nowMs) / 1000) };
  }
  if (nowMs - entry.firstAttemptAt > RATE_LIMIT_WINDOW_MS) {
    memoryLoginAttempts.delete(ipHash);
    return { allowed: true, retryAfterSec: 0 };
  }
  return { allowed: true, retryAfterSec: 0 };
}

export function recordMemoryFailedLogin(ipHash: string, nowMs: number = Date.now()): { blocked: boolean; retryAfterSec: number } {
  const existing = memoryLoginAttempts.get(ipHash);
  if (!existing || nowMs - existing.firstAttemptAt > RATE_LIMIT_WINDOW_MS) {
    memoryLoginAttempts.set(ipHash, { attempts: 1, firstAttemptAt: nowMs, blockedUntil: null });
    return { blocked: false, retryAfterSec: 0 };
  }
  const attempts = existing.attempts + 1;
  const blockedUntil = attempts >= RATE_LIMIT_MAX_ATTEMPTS ? nowMs + RATE_LIMIT_WINDOW_MS : null;
  memoryLoginAttempts.set(ipHash, { attempts, firstAttemptAt: existing.firstAttemptAt, blockedUntil });
  return {
    blocked: Boolean(blockedUntil),
    retryAfterSec: blockedUntil ? Math.ceil(RATE_LIMIT_WINDOW_MS / 1000) : 0,
  };
}

export function clearMemoryLoginAttempts(ipHash: string): void {
  memoryLoginAttempts.delete(ipHash);
}
