import type { Express } from 'express';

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

    const controller = new AbortController();
    res.on('close', () => { if (!res.writableEnded) controller.abort(); });
    try {
      const extractResponse = await fetch(new URL(`/v1/extract/${videoId}`, config.baseUrl), {
        headers: await serviceRequestHeaders(config.token, config.baseUrl),
        signal: AbortSignal.timeout(35_000),
      });
      const extraction = await extractResponse.json() as {
        audioUrl?: string;
        headers?: Record<string, string>;
      };
      if (!extractResponse.ok || !extraction.audioUrl) {
        res.status(extractResponse.status || 502).json({ error: 'Unable to resolve this YouTube Music stream.' });
        return;
      }

      const mediaUrl = new URL(extraction.audioUrl);
      if (mediaUrl.protocol !== 'https:' || !mediaUrl.hostname.endsWith('.googlevideo.com')) {
        res.status(502).json({ error: 'Provider returned an unexpected media host.' });
        return;
      }

      const allowedHeaders = new Set(['user-agent', 'referer', 'origin', 'accept', 'accept-language']);
      const mediaHeaders = new Headers();
      for (const [key, value] of Object.entries(extraction.headers || {})) {
        if (allowedHeaders.has(key.toLowerCase()) && typeof value === 'string') {
          mediaHeaders.set(key, value);
        }
      }
      if (req.headers.range) mediaHeaders.set('range', req.headers.range);

      const mediaResponse = await fetch(mediaUrl, {
        headers: mediaHeaders,
        signal: controller.signal,
      });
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
          await new Promise<void>((resolve) => res.once('drain', resolve));
        }
      }
      res.end();
    } catch (error) {
      if (controller.signal.aborted) return;
      console.error('YouTube Music stream proxy failed:', error);
      if (!res.headersSent) res.status(502).json({ error: 'YouTube Music stream is temporarily unavailable.' });
      else res.end();
    }
  });
}
