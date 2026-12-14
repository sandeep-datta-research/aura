import crypto from 'node:crypto';

const STATE_TTL_MS = 10 * 60 * 1000;
const MAX_PENDING_STATES = 1000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_SESSIONS = 5000;

export type OAuthProviderKey = 'spotify' | 'soundcloud';

interface PendingStateEntry {
  provider: OAuthProviderKey;
  nonceHash: string;
  codeVerifier: string;
  expiresAt: number;
}

export interface ProviderTokenRecord {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
  displayHandle?: string;
  product?: string;
}

interface SessionVault {
  providers: Partial<Record<OAuthProviderKey, ProviderTokenRecord>>;
  expiresAt: number;
}

const globalStore = globalThis as typeof globalThis & {
  __auraOAuthPendingStates?: Map<string, PendingStateEntry>;
  __auraOAuthSessions?: Map<string, SessionVault>;
};

const pendingStates = (globalStore.__auraOAuthPendingStates ??= new Map());
const sessions = (globalStore.__auraOAuthSessions ??= new Map());

export const STATE_COOKIE_NAME = 'aura_oauth_state_nonce';
export const SESSION_COOKIE_NAME = 'aura_oauth_session';

export function getAppUrl(): string {
  const raw = process.env['APP_URL'] || 'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

export function getExpectedOrigin(): string {
  return new URL(getAppUrl()).origin;
}

export function isAllowedRequestOrigin(originHeader: string | undefined): boolean {
  return Boolean(originHeader && originHeader === getExpectedOrigin());
}

export function getRedirectUri(callbackPath = '/auth/callback'): string {
  return `${getAppUrl()}${callbackPath}`;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function createPkceChallenge(verifier: string): string {
  return crypto
    .createHash('sha256')
    .update(verifier, 'utf8')
    .digest('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export function createOAuthState(provider: OAuthProviderKey): {
  state: string;
  nonce: string;
  codeVerifier: string;
  codeChallenge: string;
} {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }

  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  const codeVerifier = crypto.randomBytes(48).toString('base64url');
  const codeChallenge = createPkceChallenge(codeVerifier);

  pendingStates.set(state, {
    provider,
    nonceHash: sha256Hex(nonce),
    codeVerifier,
    expiresAt: now + STATE_TTL_MS,
  });

  return { state, nonce, codeVerifier, codeChallenge };
}

export function consumeOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined,
): { provider: OAuthProviderKey; codeVerifier: string } | null {
  if (!incomingState || !cookieNonce) return null;
  const entry = pendingStates.get(incomingState);
  if (!entry) return null;
  pendingStates.delete(incomingState);
  if (entry.expiresAt <= Date.now()) return null;

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  if (
    expectedBuf.length !== actualBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, actualBuf)
  ) {
    return null;
  }

  return { provider: entry.provider, codeVerifier: entry.codeVerifier };
}

function pruneSessions(): void {
  const now = Date.now();
  for (const [key, entry] of sessions.entries()) {
    if (entry.expiresAt <= now) sessions.delete(key);
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldestKey = sessions.keys().next().value;
    if (!oldestKey) break;
    sessions.delete(oldestKey);
  }
}

export function saveProviderToken(
  sessionId: string,
  provider: OAuthProviderKey,
  token: ProviderTokenRecord,
): void {
  pruneSessions();
  const existing = sessions.get(sessionId);
  const vault: SessionVault = existing ?? {
    providers: {},
    expiresAt: Date.now() + SESSION_TTL_MS,
  };
  vault.providers[provider] = token;
  vault.expiresAt = Date.now() + SESSION_TTL_MS;
  sessions.set(sessionId, vault);
}

export function getProviderToken(
  sessionId: string | undefined,
  provider: OAuthProviderKey,
): ProviderTokenRecord | null {
  if (!sessionId) return null;
  const vault = sessions.get(sessionId);
  if (!vault) return null;
  if (vault.expiresAt <= Date.now()) {
    sessions.delete(sessionId);
    return null;
  }
  const token = vault.providers[provider];
  if (!token) return null;
  return token;
}

export function clearProviderToken(
  sessionId: string | undefined,
  provider: OAuthProviderKey,
): void {
  if (!sessionId) return;
  const vault = sessions.get(sessionId);
  if (!vault) return;
  delete vault.providers[provider];
}

export function renderOAuthCallbackHtml(
  success: boolean,
  provider?: OAuthProviderKey,
  errorMessage?: string,
): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS', provider }
    : { type: 'OAUTH_AUTH_ERROR', provider, error: errorMessage || 'Authentication failed' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? 'Authentication successful. This window will close automatically.'
    : 'Authentication failed. You can close this window and try again.';

  return `<!doctype html>
<html>
  <head><meta charset="utf-8" /><title>AURA Authentication</title></head>
  <body style="background:#070709;color:#f4f4f6;font-family:sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;text-align:center;">
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
    <p>${statusText}</p>
  </body>
</html>`;
}
