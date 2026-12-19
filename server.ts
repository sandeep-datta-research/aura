import crypto from 'node:crypto';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import cookieParser from 'cookie-parser';
import { isInnerTubeXConfigured, registerInnerTubeXRoutes } from './server/innertubexProxy.ts';
import { createServer as createViteServer } from 'vite';
import {
  SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
  clearProviderToken,
  consumeOAuthState,
  createOAuthState,
  getProviderToken,
  getRedirectUri,
  isAllowedRequestOrigin,
  renderOAuthCallbackHtml,
  saveProviderToken,
  type OAuthProviderKey,
} from './server/oauth.ts';

dotenv.config();

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

// Apply conservative browser security headers to API and application responses.
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  next();
});
app.use(express.json({ limit: '64kb' }));
app.use(cookieParser());
registerInnerTubeXRoutes(app);

// Liveness endpoint for hosting platforms and uptime monitors.
app.get('/healthz', (_req, res) => {
  res.status(200).json({ status: 'ok' });
});

const BASE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'lax' as const,
  path: '/',
};

const STATE_COOKIE_BASE = {
  httpOnly: true,
  secure: true,
  sameSite: 'lax' as const,
  path: '/auth/callback',
};

function isSpotifyConfigured(): boolean {
  return Boolean(process.env['SPOTIFY_CLIENT_ID'] && process.env['SPOTIFY_CLIENT_SECRET']);
}

function isSoundCloudConfigured(): boolean {
  return Boolean(process.env['SOUNDCLOUD_CLIENT_ID'] && process.env['SOUNDCLOUD_CLIENT_SECRET']);
}

function isAppleMusicConfigured(): boolean {
  return Boolean(process.env['APPLE_MUSIC_DEVELOPER_TOKEN']);
}

function isJamendoConfigured(): boolean {
  return Boolean(process.env['JAMENDO_CLIENT_ID']);
}

function isJioSaavnConfigured(): boolean {
  const raw = process.env['JIOSAAVN_API_URL'];
  if (!raw) return false;
  try {
    return new URL(raw).protocol === 'https:';
  } catch {
    return false;
  }
}

app.get('/api/providers/config', (_req, res) => {
  res.json({
    redirectUri: getRedirectUri('/auth/callback'),
    spotifyConfigured: isSpotifyConfigured(),
    soundcloudConfigured: isSoundCloudConfigured(),
    appleMusicConfigured: isAppleMusicConfigured(),
    jamendoConfigured: isJamendoConfigured(),
    jiosaavnConfigured: isJioSaavnConfigured(),
    youtubeMusicConfigured: isInnerTubeXConfigured(),
  });
});

app.get('/api/providers/status', (req, res) => {
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const spotifyToken = getProviderToken(sid, 'spotify');
  const soundcloudToken = getProviderToken(sid, 'soundcloud');

  res.json({
    audius: {
      configured: true,
      connected: true,
      displayHandle: 'Public Network',
    },
    internet_archive: {
      configured: true,
      connected: true,
      displayHandle: 'Public Domain Audio',
    },
    jamendo: {
      configured: isJamendoConfigured(),
      connected: isJamendoConfigured(),
      displayHandle: isJamendoConfigured() ? 'Licensed CC Catalogue' : undefined,
    },
    local: {
      configured: true,
      connected: true,
      displayHandle: 'Browser Storage',
    },
    spotify: {
      configured: isSpotifyConfigured(),
      connected: Boolean(spotifyToken),
      displayHandle: spotifyToken?.displayHandle,
      product: spotifyToken?.product,
    },
    apple_music: {
      configured: isAppleMusicConfigured(),
      connected: false,
    },
    soundcloud: {
      configured: isSoundCloudConfigured(),
      connected: Boolean(soundcloudToken),
      displayHandle: soundcloudToken?.displayHandle,
    },
    jiosaavn: {
      configured: isJioSaavnConfigured(),
      connected: isJioSaavnConfigured(),
      displayHandle: isJioSaavnConfigured() ? 'Authorized Partner API' : undefined,
    },
    youtube_music: {
      configured: isInnerTubeXConfigured(),
      connected: isInnerTubeXConfigured(),
      displayHandle: isInnerTubeXConfigured() ? 'InnerTubeX service' : undefined,
    },
  });
});

app.get('/api/auth/spotify/url', (_req, res) => {
  const clientId = process.env['SPOTIFY_CLIENT_ID'];
  if (!clientId || !process.env['SPOTIFY_CLIENT_SECRET']) {
    res.status(400).json({
      error: 'Spotify credentials are not configured in Settings > Secrets.',
    });
    return;
  }

  const { state, nonce, codeChallenge } = createOAuthState('spotify');
  res.cookie(STATE_COOKIE_NAME, nonce, {
    ...STATE_COOKIE_BASE,
    maxAge: 10 * 60 * 1000,
  });

  const params = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    redirect_uri: getRedirectUri('/auth/callback'),
    scope: [
      'user-read-private',
      'user-read-email',
      'streaming',
      'user-read-playback-state',
      'user-modify-playback-state',
      'user-library-read',
      'playlist-read-private',
    ].join(' '),
    state,
    code_challenge_method: 'S256',
    code_challenge: codeChallenge,
  });

  res.json({ url: `https://accounts.spotify.com/authorize?${params.toString()}` });
});

app.get('/api/auth/soundcloud/url', (_req, res) => {
  const clientId = process.env['SOUNDCLOUD_CLIENT_ID'];
  if (!clientId || !process.env['SOUNDCLOUD_CLIENT_SECRET']) {
    res.status(400).json({
      error: 'SoundCloud credentials are not configured in Settings > Secrets.',
    });
    return;
  }

  const { state, nonce, codeChallenge } = createOAuthState('soundcloud');
  res.cookie(STATE_COOKIE_NAME, nonce, {
    ...STATE_COOKIE_BASE,
    maxAge: 10 * 60 * 1000,
  });

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: getRedirectUri('/auth/callback'),
    response_type: 'code',
    state,
    code_challenge_method: 'S256',
    code_challenge: codeChallenge,
  });

  res.json({ url: `https://secure.soundcloud.com/authorize?${params.toString()}` });
});

app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
  const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
  const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
  const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
  const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

  res.clearCookie(STATE_COOKIE_NAME, STATE_COOKIE_BASE);

  const verified = consumeOAuthState(state, stateNonce);
  if (error || !code || !verified) {
    res
      .status(400)
      .type('html')
      .send(renderOAuthCallbackHtml(false, undefined, error || 'Invalid OAuth state'));
    return;
  }

  const { provider, codeVerifier } = verified;

  try {
    let tokenRecord: {
      accessToken: string;
      refreshToken?: string;
      expiresAt: number;
      displayHandle?: string;
      product?: string;
    };

    if (provider === 'spotify') {
      const clientId = process.env['SPOTIFY_CLIENT_ID'] || '';
      const clientSecret = process.env['SPOTIFY_CLIENT_SECRET'] || '';
      const basicAuth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');

      const tokenResp = await fetch('https://accounts.spotify.com/api/token', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${basicAuth}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code,
          redirect_uri: getRedirectUri('/auth/callback'),
          code_verifier: codeVerifier,
        }),
      });

      const tokenData = (await tokenResp.json()) as {
        access_token?: string;
        refresh_token?: string;
        expires_in?: number;
        error?: string;
      };

      if (!tokenResp.ok || !tokenData.access_token) {
        throw new Error(tokenData.error || 'Spotify token exchange failed');
      }

      let displayHandle: string | undefined;
      let product: string | undefined;
      try {
        const meResp = await fetch('https://api.spotify.com/v1/me', {
          headers: { Authorization: `Bearer ${tokenData.access_token}` },
        });
        if (meResp.ok) {
          const meData = (await meResp.json()) as {
            display_name?: string;
            id?: string;
            product?: string;
          };
          displayHandle = meData.display_name || meData.id;
          product = meData.product;
        }
      } catch {
        // Profile lookup is optional
      }

      tokenRecord = {
        accessToken: tokenData.access_token,
        refreshToken: tokenData.refresh_token,
        expiresAt: Date.now() + (tokenData.expires_in ?? 3600) * 1000,
        displayHandle,
        product,
      };
    } else {
      const clientId = process.env['SOUNDCLOUD_CLIENT_ID'] || '';
      const clientSecret = process.env['SOUNDCLOUD_CLIENT_SECRET'] || '';

      const tokenResp = await fetch('https://secure.soundcloud.com/oauth/token', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: getRedirectUri('/auth/callback'),
          code,
          code_verifier: codeVerifier,
        }),
      });

      const tokenData = (await tokenResp.json()) as {
        access_token?: string;
        refresh_token?: string;
        expires_in?: number;
        error?: string;
      };

      if (!tokenResp.ok || !tokenData.access_token) {
        throw new Error(tokenData.error || 'SoundCloud token exchange failed');
      }

      let displayHandle: string | undefined;
      try {
        const meResp = await fetch('https://api.soundcloud.com/me', {
          headers: { Authorization: `OAuth ${tokenData.access_token}` },
        });
        if (meResp.ok) {
          const meData = (await meResp.json()) as { username?: string };
          displayHandle = meData.username;
        }
      } catch {
        // Profile lookup is optional
      }

      tokenRecord = {
        accessToken: tokenData.access_token,
        refreshToken: tokenData.refresh_token,
        expiresAt: Date.now() + (tokenData.expires_in ?? 3600) * 1000,
        displayHandle,
      };
    }

    // Always rotate the session identifier after OAuth authentication. Never
    // adopt a caller-supplied cookie value (session-fixation protection).
    const sessionId = crypto.randomBytes(32).toString('hex');
    saveProviderToken(sessionId, provider, tokenRecord);

    res.cookie(SESSION_COOKIE_NAME, sessionId, {
      ...BASE_COOKIE_OPTIONS,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    res.type('html').send(renderOAuthCallbackHtml(true, provider));
  } catch (err) {
    console.error('OAuth callback error:', err);
    res
      .status(500)
      .type('html')
      .send(renderOAuthCallbackHtml(false, provider, 'Token exchange failed'));
  }
});

app.post('/api/providers/:provider/disconnect', (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const providerParam = req.params['provider'];
  if (providerParam !== 'spotify' && providerParam !== 'soundcloud') {
    res.status(400).json({ error: 'Invalid provider' });
    return;
  }
  const provider: OAuthProviderKey = providerParam;
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  clearProviderToken(sid, provider);
  res.json({ ok: true });
});

app.get('/api/providers/spotify/token', async (req, res) => {
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const token = getProviderToken(sid, 'spotify');
  if (!token) {
    res.status(401).json({ error: 'Spotify not connected' });
    return;
  }
  res.json({
    accessToken: token.accessToken,
    product: token.product ?? 'free',
  });
});

app.get('/api/providers/spotify/search', async (req, res) => {
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const token = getProviderToken(sid, 'spotify');
  if (!token) {
    res.status(401).json({ error: 'Spotify not connected' });
    return;
  }
  const q = typeof req.query['q'] === 'string' ? req.query['q'].trim() : '';
  if (!q) {
    res.status(400).json({ error: 'Query is required' });
    return;
  }

  try {
    const params = new URLSearchParams({
      q,
      type: 'track,artist,album,playlist',
      limit: '15',
    });
    const resp = await fetch(`https://api.spotify.com/v1/search?${params.toString()}`, {
      headers: { Authorization: `Bearer ${token.accessToken}` },
    });
    if (!resp.ok) {
      res.status(resp.status).json({ error: 'Spotify search failed' });
      return;
    }
    const data = await resp.json();
    res.json({
      ...data,
      product: token.product ?? 'free',
    });
  } catch (err) {
    console.error('Spotify search error:', err);
    res.status(500).json({ error: 'Spotify request failed' });
  }
});

app.get('/api/providers/soundcloud/search', async (req, res) => {
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const token = getProviderToken(sid, 'soundcloud');
  if (!token) {
    res.status(401).json({ error: 'SoundCloud not connected' });
    return;
  }
  const q = typeof req.query['q'] === 'string' ? req.query['q'].trim() : '';
  if (!q) {
    res.status(400).json({ error: 'Query is required' });
    return;
  }

  try {
    const params = new URLSearchParams({
      q,
      limit: '15',
      access: 'playable,preview',
    });
    const resp = await fetch(`https://api.soundcloud.com/tracks?${params.toString()}`, {
      headers: {
        Authorization: `OAuth ${token.accessToken}`,
        Accept: 'application/json; charset=utf-8',
      },
    });
    if (!resp.ok) {
      res.status(resp.status).json({ error: 'SoundCloud search failed' });
      return;
    }
    const data = await resp.json();
    res.json(data);
  } catch (err) {
    console.error('SoundCloud search error:', err);
    res.status(500).json({ error: 'SoundCloud request failed' });
  }
});

app.get('/api/providers/apple-music/developer-token', (_req, res) => {
  const token = process.env['APPLE_MUSIC_DEVELOPER_TOKEN'];
  if (!token) {
    res.status(404).json({ error: 'Apple Music developer token not configured on server' });
    return;
  }
  res.json({ developerToken: token });
});

interface ArchiveMetadataFile {
  name?: string;
  format?: string;
  length?: string | number;
  title?: string;
  artist?: string;
  creator?: string;
  album?: string;
  genre?: string;
  track?: string;
}

interface ArchiveMetadataResponse {
  metadata?: {
    identifier?: string;
    title?: string | string[];
    creator?: string | string[];
    date?: string | string[];
    licenseurl?: string | string[];
    subject?: string | string[];
  };
  files?: ArchiveMetadataFile[];
}

interface NormalizedArchiveTrackServer {
  identifier: string;
  fileName: string;
  title: string;
  artist: string;
  album?: string;
  durationSeconds: number;
  streamUrl: string;
  artworkUrl?: string;
  externalUrl: string;
  genre?: string;
  releaseDate?: string;
  licenseUrl?: string;
  downloads?: number;
}

const serverArchiveMetaCache = new Map<
  string,
  { tracks: NormalizedArchiveTrackServer[]; albumTitle: string; artist: string; releaseDate?: string; expiresAt: number }
>();

function parseArchiveLength(val: string | number | undefined): number {
  if (typeof val === 'number') return Number.isFinite(val) ? Math.round(val) : 0;
  if (typeof val !== 'string') return 0;
  const trimmed = val.trim();
  if (!trimmed) return 0;
  if (trimmed.includes(':')) {
    const parts = trimmed.split(':').map(Number);
    if (parts.some((p) => Number.isNaN(p))) return 0;
    return parts.reduce((acc, part) => acc * 60 + part, 0);
  }
  const n = Number(trimmed);
  return Number.isFinite(n) ? Math.round(n) : 0;
}

function pickFirstString(val: string | string[] | undefined): string | undefined {
  if (typeof val === 'string') return val;
  if (Array.isArray(val) && typeof val[0] === 'string') return val[0];
  return undefined;
}

async function fetchArchiveItemTracks(
  identifier: string,
  downloads?: number,
): Promise<{
  tracks: NormalizedArchiveTrackServer[];
  albumTitle: string;
  artist: string;
  releaseDate?: string;
}> {
  if (!/^[a-zA-Z0-9._-]{1,120}$/.test(identifier)) {
    throw new Error('Invalid Internet Archive identifier');
  }

  const cached = serverArchiveMetaCache.get(identifier);
  if (cached && cached.expiresAt > Date.now()) {
    return cached;
  }

  const resp = await fetch(`https://archive.org/metadata/${encodeURIComponent(identifier)}`, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(9000),
  });
  if (!resp.ok) {
    throw new Error(`Internet Archive metadata failed (${resp.status})`);
  }
  const data = (await resp.json()) as ArchiveMetadataResponse;
  const meta = data.metadata || {};
  const albumTitle = pickFirstString(meta.title) || identifier;
  const itemCreator = pickFirstString(meta.creator) || 'Internet Archive Contributor';
  const releaseDate = pickFirstString(meta.date);
  const licenseUrl = pickFirstString(meta.licenseurl);
  const subject = pickFirstString(meta.subject);
  const artworkUrl = `https://archive.org/services/img/${encodeURIComponent(identifier)}`;
  const externalUrl = `https://archive.org/details/${encodeURIComponent(identifier)}`;

  const files = Array.isArray(data.files) ? data.files : [];
  const mp3Files = files.filter((f) => {
    const fmt = (f.format || '').toLowerCase();
    const name = (f.name || '').toLowerCase();
    return (
      Boolean(f.name) &&
      (name.endsWith('.mp3') || fmt.includes('mp3')) &&
      !name.includes('_64kb.mp3') &&
      !name.includes('.afpk')
    );
  });

  const chosenFiles =
    mp3Files.length > 0
      ? mp3Files
      : files.filter((f) => Boolean(f.name) && (f.name || '').toLowerCase().endsWith('.ogg'));

  const tracks: NormalizedArchiveTrackServer[] = chosenFiles.slice(0, 12).map((f) => {
    const fileName = f.name!;
    const cleanFileTitle = fileName
      .replace(/\.[^/.]+$/, '')
      .replace(/^\d+[-_.\s]+/, '')
      .replace(/[_]+/g, ' ')
      .trim();
    const artist = f.artist || f.creator || itemCreator;
    const title = f.title?.trim() || cleanFileTitle || albumTitle;
    const streamUrl = `https://archive.org/download/${encodeURIComponent(identifier)}/${fileName
      .split('/')
      .map((seg) => encodeURIComponent(seg))
      .join('/')}`;
    return {
      identifier,
      fileName,
      title,
      artist,
      album: f.album || albumTitle,
      durationSeconds: parseArchiveLength(f.length),
      streamUrl,
      artworkUrl,
      externalUrl,
      genre: f.genre || subject,
      releaseDate,
      licenseUrl,
      downloads,
    };
  });

  const entry = {
    tracks,
    albumTitle,
    artist: itemCreator,
    releaseDate,
    expiresAt: Date.now() + 10 * 60 * 1000,
  };
  if (serverArchiveMetaCache.size >= 200) {
    const first = serverArchiveMetaCache.keys().next().value;
    if (first) serverArchiveMetaCache.delete(first);
  }
  serverArchiveMetaCache.set(identifier, entry);
  return entry;
}

app.get('/api/providers/archive/search', async (req, res) => {
  const q = typeof req.query['q'] === 'string' ? req.query['q'].trim().slice(0, 120) : '';
  if (!q) {
    res.status(400).json({ error: 'Query is required' });
    return;
  }

  try {
    const safeTerm = q.replace(/[()"{}\[\]:\\]/g, ' ').trim();
    const searchQuery = `mediatype:audio AND (collection:(netlabels OR freemusicarchive OR opensource_audio OR audio_music) OR subject:music) AND format:(VBR MP3 OR MP3) AND (${safeTerm})`;
    const params = new URLSearchParams({
      q: searchQuery,
      'fl[]': 'identifier,title,creator,downloads,date',
      'sort[]': 'downloads desc',
      rows: '7',
      output: 'json',
    });

    const resp = await fetch(`https://archive.org/advancedsearch.php?${params.toString()}`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(10000),
    });
    if (!resp.ok) {
      res.status(resp.status).json({ error: 'Internet Archive search failed' });
      return;
    }

    const json = (await resp.json()) as {
      response?: {
        docs?: {
          identifier: string;
          title?: string;
          creator?: string;
          downloads?: number;
          date?: string;
        }[];
      };
    };

    const docs = json.response?.docs || [];
    const settled = await Promise.allSettled(
      docs.slice(0, 5).map((d) => fetchArchiveItemTracks(d.identifier, d.downloads)),
    );

    const tracks: NormalizedArchiveTrackServer[] = [];
    const albums: {
      identifier: string;
      title: string;
      artist: string;
      artworkUrl: string;
      releaseDate?: string;
      externalUrl: string;
      trackCount: number;
    }[] = [];
    const artistMap = new Map<string, { id: string; name: string; artworkUrl?: string; externalUrl?: string }>();

    settled.forEach((result, idx) => {
      if (result.status !== 'fulfilled') return;
      const item = result.value;
      const docMeta = docs[idx];
      if (!docMeta || item.tracks.length === 0) return;

      tracks.push(...item.tracks.slice(0, 3));
      albums.push({
        identifier: docMeta.identifier,
        title: item.albumTitle,
        artist: item.artist,
        artworkUrl: `https://archive.org/services/img/${encodeURIComponent(docMeta.identifier)}`,
        releaseDate: item.releaseDate,
        externalUrl: `https://archive.org/details/${encodeURIComponent(docMeta.identifier)}`,
        trackCount: item.tracks.length,
      });

      const artistKey = item.artist.toLowerCase();
      if (!artistMap.has(artistKey)) {
        artistMap.set(artistKey, {
          id: encodeURIComponent(artistKey),
          name: item.artist,
          artworkUrl: `https://archive.org/services/img/${encodeURIComponent(docMeta.identifier)}`,
          externalUrl: `https://archive.org/search?query=creator:${encodeURIComponent(`"${item.artist}"`)}`,
        });
      }
    });

    res.json({
      tracks: tracks.slice(0, 15),
      albums: albums.slice(0, 8),
      artists: Array.from(artistMap.values()).slice(0, 8),
    });
  } catch (err) {
    console.error('Internet Archive search error:', err);
    res.status(502).json({ error: 'Internet Archive request failed' });
  }
});

app.get('/api/providers/archive/trending', async (req, res) => {
  const genre = typeof req.query['genre'] === 'string' ? req.query['genre'].trim().slice(0, 50) : '';
  const limit = Math.max(1, Math.min(20, Number(req.query['limit']) || 12));

  try {
    const cleanGenre = genre && genre !== 'All' ? genre.replace(/[()"{}\[\]:\\]/g, ' ').trim() : '';
    const genreClause = cleanGenre ? ` AND (${cleanGenre})` : '';
    const searchQuery = `mediatype:audio AND collection:(netlabels OR freemusicarchive OR opensource_audio) AND format:(VBR MP3 OR MP3)${genreClause}`;

    const params = new URLSearchParams({
      q: searchQuery,
      'fl[]': 'identifier,title,creator,downloads,date',
      'sort[]': 'downloads desc',
      rows: '6',
      output: 'json',
    });

    const resp = await fetch(`https://archive.org/advancedsearch.php?${params.toString()}`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(10000),
    });
    if (!resp.ok) {
      res.status(resp.status).json({ error: 'Internet Archive trending request failed' });
      return;
    }

    const json = (await resp.json()) as {
      response?: { docs?: { identifier: string; downloads?: number }[] };
    };
    const docs = json.response?.docs || [];
    const settled = await Promise.allSettled(
      docs.slice(0, 5).map((d) => fetchArchiveItemTracks(d.identifier, d.downloads)),
    );

    const tracks: NormalizedArchiveTrackServer[] = [];
    for (const r of settled) {
      if (r.status === 'fulfilled' && r.value.tracks.length > 0) {
        tracks.push(...r.value.tracks.slice(0, 3));
      }
    }

    res.json({ tracks: tracks.slice(0, limit) });
  } catch (err) {
    console.error('Internet Archive trending error:', err);
    res.status(502).json({ error: 'Internet Archive request failed' });
  }
});

app.get('/api/providers/archive/metadata/:identifier', async (req, res) => {
  const identifier = req.params['identifier'] || '';
  if (!/^[a-zA-Z0-9._-]{1,120}$/.test(identifier)) {
    res.status(400).json({ error: 'Invalid archive identifier' });
    return;
  }
  try {
    const item = await fetchArchiveItemTracks(identifier);
    res.json({ tracks: item.tracks, albumTitle: item.albumTitle, artist: item.artist });
  } catch (err) {
    console.error('Internet Archive metadata error:', err);
    res.status(502).json({ error: 'Unable to load archive album metadata' });
  }
});

app.get('/api/providers/jamendo/search', async (req, res) => {
  const clientId = process.env['JAMENDO_CLIENT_ID'];
  if (!clientId) {
    res.status(503).json({ error: 'JAMENDO_CLIENT_ID is not configured in Settings > Secrets.' });
    return;
  }
  const q = typeof req.query['q'] === 'string' ? req.query['q'].trim().slice(0, 120) : '';
  if (!q) {
    res.status(400).json({ error: 'Query is required' });
    return;
  }

  try {
    const trackParams = new URLSearchParams({
      client_id: clientId,
      format: 'json',
      limit: '15',
      search: q,
      include: 'musicinfo',
      audioformat: 'mp32',
    });
    const artistParams = new URLSearchParams({
      client_id: clientId,
      format: 'json',
      limit: '8',
      namesearch: q,
    });
    const albumParams = new URLSearchParams({
      client_id: clientId,
      format: 'json',
      limit: '8',
      namesearch: q,
    });

    const [tRes, arRes, alRes] = await Promise.allSettled([
      fetch(`https://api.jamendo.com/v3.0/tracks/?${trackParams.toString()}`, {
        signal: AbortSignal.timeout(9000),
      }),
      fetch(`https://api.jamendo.com/v3.0/artists/?${artistParams.toString()}`, {
        signal: AbortSignal.timeout(9000),
      }),
      fetch(`https://api.jamendo.com/v3.0/albums/?${albumParams.toString()}`, {
        signal: AbortSignal.timeout(9000),
      }),
    ]);

    const tracks =
      tRes.status === 'fulfilled' && tRes.value.ok
        ? ((await tRes.value.json()) as { results?: unknown[] }).results || []
        : [];
    const artists =
      arRes.status === 'fulfilled' && arRes.value.ok
        ? ((await arRes.value.json()) as { results?: unknown[] }).results || []
        : [];
    const albums =
      alRes.status === 'fulfilled' && alRes.value.ok
        ? ((await alRes.value.json()) as { results?: unknown[] }).results || []
        : [];

    res.json({ tracks, artists, albums });
  } catch (err) {
    console.error('Jamendo search error:', err);
    res.status(502).json({ error: 'Jamendo search failed' });
  }
});

app.get('/api/providers/jamendo/trending', async (req, res) => {
  const clientId = process.env['JAMENDO_CLIENT_ID'];
  if (!clientId) {
    res.status(503).json({ error: 'JAMENDO_CLIENT_ID is not configured in Settings > Secrets.' });
    return;
  }
  const genre = typeof req.query['genre'] === 'string' ? req.query['genre'].trim().slice(0, 50) : '';
  const limit = Math.max(1, Math.min(25, Number(req.query['limit']) || 12));

  try {
    const params = new URLSearchParams({
      client_id: clientId,
      format: 'json',
      limit: String(limit),
      order: 'popularity_week',
      include: 'musicinfo',
      audioformat: 'mp32',
    });
    if (genre && genre !== 'All') {
      params.set('tags', genre.toLowerCase());
    }
    const resp = await fetch(`https://api.jamendo.com/v3.0/tracks/?${params.toString()}`, {
      signal: AbortSignal.timeout(9000),
    });
    if (!resp.ok) {
      res.status(resp.status).json({ error: 'Jamendo trending failed' });
      return;
    }
    const data = (await resp.json()) as { results?: unknown[] };
    res.json({ tracks: data.results || [] });
  } catch (err) {
    console.error('Jamendo trending error:', err);
    res.status(502).json({ error: 'Jamendo request failed' });
  }
});

app.get('/api/providers/jiosaavn/search', async (req, res) => {
  const apiUrl = process.env['JIOSAAVN_API_URL'];
  if (!isJioSaavnConfigured() || !apiUrl) {
    res.status(503).json({
      error: 'JioSaavn requires an authorized integration endpoint configured via JIOSAAVN_API_URL.',
    });
    return;
  }
  const q = typeof req.query['q'] === 'string' ? req.query['q'].trim().slice(0, 120) : '';
  if (!q) {
    res.status(400).json({ error: 'Query is required' });
    return;
  }

  try {
    const target = new URL(apiUrl);
    target.searchParams.set('q', q);
    const headers: Record<string, string> = { Accept: 'application/json' };
    const apiKey = process.env['JIOSAAVN_API_KEY'];
    if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`;

    const resp = await fetch(target.toString(), {
      headers,
      signal: AbortSignal.timeout(9000),
    });
    if (!resp.ok) {
      res.status(resp.status).json({ error: 'Authorized JioSaavn partner request failed' });
      return;
    }
    const data = await resp.json();
    res.json(data);
  } catch (err) {
    console.error('JioSaavn search error:', err);
    res.status(502).json({ error: 'JioSaavn request failed' });
  }
});

app.get('/api/lyrics/get', async (req, res) => {
  const trackName = typeof req.query['track_name'] === 'string' ? req.query['track_name'].trim().slice(0, 200) : '';
  const artistName = typeof req.query['artist_name'] === 'string' ? req.query['artist_name'].trim().slice(0, 200) : '';
  const albumName = typeof req.query['album_name'] === 'string' ? req.query['album_name'].trim().slice(0, 200) : '';
  const duration = Number(req.query['duration']);

  if (!trackName || !artistName) {
    res.status(400).json({ error: 'track_name and artist_name are required' });
    return;
  }

  try {
    const params = new URLSearchParams({
      track_name: trackName,
      artist_name: artistName,
    });
    if (albumName) params.set('album_name', albumName);
    if (Number.isFinite(duration) && duration > 0) {
      params.set('duration', String(Math.round(duration)));
    }

    const resp = await fetch(`https://lrclib.net/api/get?${params.toString()}`, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'AURA/1.0 (Unified Music Platform)',
      },
      signal: AbortSignal.timeout(8000),
    });
    if (resp.status === 404) {
      res.status(404).json({ error: 'Lyrics not found' });
      return;
    }
    if (!resp.ok) {
      res.status(resp.status).json({ error: 'LRCLIB lookup failed' });
      return;
    }
    const data = await resp.json();
    res.json(data);
  } catch (err) {
    console.error('LRCLIB get error:', err);
    res.status(502).json({ error: 'Unable to reach LRCLIB service' });
  }
});

app.get('/api/lyrics/search', async (req, res) => {
  const q = typeof req.query['q'] === 'string' ? req.query['q'].trim().slice(0, 200) : '';
  const trackName = typeof req.query['track_name'] === 'string' ? req.query['track_name'].trim().slice(0, 200) : '';
  const artistName = typeof req.query['artist_name'] === 'string' ? req.query['artist_name'].trim().slice(0, 200) : '';

  if (!q && !trackName) {
    res.status(400).json({ error: 'q or track_name is required' });
    return;
  }

  try {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (trackName) params.set('track_name', trackName);
    if (artistName) params.set('artist_name', artistName);

    const resp = await fetch(`https://lrclib.net/api/search?${params.toString()}`, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'AURA/1.0 (Unified Music Platform)',
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!resp.ok) {
      res.status(resp.status).json({ error: 'LRCLIB search failed' });
      return;
    }
    const data = await resp.json();
    res.json(Array.isArray(data) ? data.slice(0, 12) : []);
  } catch (err) {
    console.error('LRCLIB search error:', err);
    res.status(502).json({ error: 'Unable to reach LRCLIB service' });
  }
});

async function startServer() {
  const port = Number(process.env['PORT'] || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be a valid TCP port');
  }
  if (process.env['NODE_ENV'] === 'production') {
    const appUrl = process.env['APP_URL'];
    if (!appUrl) throw new Error('APP_URL must be configured in production');
    const parsedAppUrl = new URL(appUrl);
    if (parsedAppUrl.protocol !== 'https:') {
      throw new Error('APP_URL must use HTTPS in production');
    }
  }
  if (process.env['NODE_ENV'] !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve('dist');
    app.use(express.static(distPath));
    app.get(/.*/, (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`AURA server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
