import type { Express } from 'express';
import { once } from 'node:events';

function getServiceConfig() {
  const rawUrl = process.env['INNERTUBEX_SERVICE_URL']?.trim();
  const token = process.env['INNERTUBEX_SERVICE_TOKEN']?.trim();
  if (!rawUrl || !token) return null;
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== 'https:' && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') {
      return null;
    }
    return { baseUrl: url.toString().replace(/\/$/, ''), token };
  } catch {
    return null;
  }
}

function serviceHeaders(token: string): HeadersInit {
  return { 'X-InnerTubeX-Service-Token': token, Accept: 'application/json' };
}

let cachedIdentityToken: { audience: string; token: string; expiresAt: number } | null = null;

async function serviceRequestHeaders(token: string, audience: string): Promise<HeadersInit> {
  const headers = new Headers(serviceHeaders(token));
  // Cloud Run adds IAM authentication in addition to the shared token. Other
  // hosts should use the token over HTTPS without querying Google's metadata
  // server. Keep this opt-in so non-GCP production deployments work safely.
  if (process.env['INNERTUBEX_REQUIRE_CLOUD_RUN_IAM'] !== 'true') return headers;

  if (!cachedIdentityToken || cachedIdentityToken.audience !== audience || cachedIdentityToken.expiresAt <= Date.now()) {
    const metadataUrl = new URL('http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity');
    metadataUrl.searchParams.set('audience', audience);
    const response = await fetch(metadataUrl, {
      headers: { 'Metadata-Flavor': 'Google' },
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) throw new Error('Cloud Run identity token request failed');
    const identityToken = (await response.text()).trim();
    if (!identityToken) throw new Error('Cloud Run returned an empty identity token');
    cachedIdentityToken = { audience, token: identityToken, expiresAt: Date.now() + 50 * 60 * 1000 };
  }
  headers.set('Authorization', `Bearer ${cachedIdentityToken.token}`);
  return headers;
}

export function isInnerTubeXConfigured(): boolean {
  return getServiceConfig() !== null;
}

export function registerInnerTubeXRoutes(app: Express): void {
  // This deployment runs one web instance. Bound per-address requests and
  // concurrent streams. Expired address entries are pruned on the next request.
  const windows = new Map<string, { count: number; expiresAt: number }>();
  let activeStreams = 0;
  let nextPrune = 0;
  app.use('/api/providers/youtube_music', (req, res, next) => {
    const now = Date.now();
    if (now >= nextPrune) {
      for (const [key, entry] of windows) if (entry.expiresAt <= now) windows.delete(key);
      nextPrune = now + 60_000;
    }
    const key = req.ip || req.socket.remoteAddress || 'unknown';
    let window = windows.get(key);
    if (!window || window.expiresAt <= now) {
      if (windows.size >= 4096) windows.delete(windows.keys().next().value!);
      window = { count: 0, expiresAt: now + 60_000 };
      windows.set(key, window);
    }
    if (++window.count > 120) {
      res.setHeader('Retry-After', String(Math.max(1, Math.ceil((window.expiresAt - now) / 1000))));
      res.status(429).json({ error: 'Too many requests. Try again shortly.' });
      return;
    }
    next();
  });
  app.get('/api/providers/youtube_music/search', async (req, res) => {
    const config = getServiceConfig();
    if (!config) {
      res.status(503).json({ error: 'YouTube Music provider is not configured on this deployment.' });
      return;
    }
    const query = typeof req.query['q'] === 'string' ? req.query['q'].trim().slice(0, 120) : '';
    if (!query) {
      res.status(400).json({ error: 'Query is required' });
      return;
    }
    try {
      const target = new URL('/v1/search', config.baseUrl);
      target.searchParams.set('q', query);
      const upstream = await fetch(target, {
        headers: await serviceRequestHeaders(config.token, config.baseUrl),
        signal: AbortSignal.timeout(15_000),
      });
      const payload = await upstream.json().catch(() => ({ error: 'Invalid provider response' }));
      res.status(upstream.status).json(payload);
    } catch (error) {
      console.error('YouTube Music search proxy failed:', error);
      res.status(502).json({ error: 'YouTube Music search is temporarily unavailable.' });
    }
  });

  app.get('/api/providers/youtube_music/lyrics/:videoId', async (req, res) => {
    const config = getServiceConfig();
    const videoId = req.params['videoId'] || '';
    if (!config) {
      res.status(503).json({ error: 'YouTube Music provider is not configured.' });
      return;
    }
    if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) {
      res.status(400).json({ error: 'Invalid video ID' });
      return;
    }
    try {
      const upstream = await fetch(new URL(`/v1/lyrics/${videoId}`, config.baseUrl), {
        headers: await serviceRequestHeaders(config.token, config.baseUrl),
        signal: AbortSignal.timeout(12_000),
      });
      const payload = await upstream.json().catch(() => ({ error: 'Invalid provider response' }));
      res.status(upstream.status).json(payload);
    } catch (error) {
      console.error('YouTube Music lyrics proxy failed:', error);
      res.status(502).json({ error: 'YouTube Music lyrics are temporarily unavailable.' });
    }
  });

  app.get('/api/providers/youtube_music/stream/:videoId', async (req, res) => {
    const config = getServiceConfig();
    const videoId = req.params['videoId'] || '';
    if (!config) {
      res.status(503).json({ error: 'YouTube Music provider is not configured.' });
      return;
    }
    if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) {
      res.status(400).json({ error: 'Invalid video ID' });
      return;
    }

    if (activeStreams >= 16) {
      res.setHeader('Retry-After', '5');
      res.status(503).json({ error: 'Audio service is busy. Try again shortly.' });
      return;
    }
    activeStreams++;
    let released = false;
    const release = () => { if (!released) { released = true; activeStreams--; } };
    res.once('close', release);
    res.once('finish', release);

    const controller = new AbortController();
    let timedOut = false;
    const timeout = setTimeout(() => { timedOut = true; controller.abort(); }, 60_000);
    res.on('close', () => { if (!res.writableEnded) controller.abort(); });
    try {
      if (req.headers.range && (req.headers.range.length > 80 || !/^bytes=(?:[0-9]+-[0-9]*|-[0-9]+)$/.test(req.headers.range))) {
        res.status(400).json({ error: 'Invalid byte range.' });
        return;
      }
      const headers = new Headers(await serviceRequestHeaders(config.token, config.baseUrl));
      if (req.headers.range) headers.set('range', req.headers.range);
      // The resolver also fetches the media, keeping signed URLs on its network.
      const mediaResponse = await fetch(new URL(`/v1/stream/${videoId}`, config.baseUrl), {
        headers, signal: controller.signal, redirect: 'error',
      });
      clearTimeout(timeout);
      if (!mediaResponse.ok && mediaResponse.status !== 206) {
        res.status(mediaResponse.status).json({ error: 'YouTube media host rejected the stream request.' });
        return;
      }

      res.status(mediaResponse.status);
      for (const header of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
        const value = mediaResponse.headers.get(header);
        if (value) res.setHeader(header, value);
      }
      res.setHeader('Cache-Control', 'no-store');
      if (!mediaResponse.body) {
        res.end();
        return;
      }
      const reader = mediaResponse.body.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!res.write(Buffer.from(value))) {
          await once(res, 'drain', { signal: controller.signal });
        }
      }
      res.end();
    } catch (error) {
      if (timedOut && !res.headersSent) { res.status(504).json({ error: 'Audio resolution timed out.' }); return; }
      if (controller.signal.aborted) return;
      console.error('YouTube Music stream proxy failed:', error);
      if (!res.headersSent) res.status(502).json({ error: 'YouTube Music stream is temporarily unavailable.' });
      else res.end();
    } finally { clearTimeout(timeout); }
  });
}
