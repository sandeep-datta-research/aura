import assert from 'node:assert/strict';
import { test } from 'node:test';
import express from 'express';
import { registerInnerTubeXRoutes } from '../server/innertubexProxy';

test('audio proxy forwards ranges to the authenticated resolver and streams bytes', async () => {
  const originalFetch = globalThis.fetch;
  const originalUrl = process.env['INNERTUBEX_SERVICE_URL'];
  const originalToken = process.env['INNERTUBEX_SERVICE_TOKEN'];
  process.env['INNERTUBEX_SERVICE_URL'] = 'https://resolver.example';
  process.env['INNERTUBEX_SERVICE_TOKEN'] = 'test-token';
  let upstreamCalls = 0;
  globalThis.fetch = async (input, init) => {
    upstreamCalls++;
    assert.equal(String(input), 'https://resolver.example/v1/stream/40Ds15HK3Io');
    const headers = new Headers(init?.headers);
    assert.equal(headers.get('X-InnerTubeX-Service-Token'), 'test-token');
    assert.equal(headers.get('range'), 'bytes=0-3');
    return new Response(new Uint8Array([1, 2, 3, 4]), {
      status: 206,
      headers: { 'content-type': 'audio/webm', 'content-range': 'bytes 0-3/100', 'content-length': '4' },
    });
  };
  const app = express();
  registerInnerTubeXRoutes(app);
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  try {
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const base = `http://127.0.0.1:${address.port}/api/providers/youtube_music/stream`;
    const response = await originalFetch(`${base}/40Ds15HK3Io`, { headers: { range: 'bytes=0-3' } });
    assert.equal(response.status, 206);
    assert.equal(response.headers.get('content-range'), 'bytes 0-3/100');
    assert.deepEqual([...new Uint8Array(await response.arrayBuffer())], [1, 2, 3, 4]);
    assert.equal((await originalFetch(`${base}/40Ds15HK3Io`, { headers: { range: 'bytes=0-1,4-5' } })).status, 400);
    assert.equal(upstreamCalls, 1);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    globalThis.fetch = originalFetch;
    if (originalUrl === undefined) delete process.env['INNERTUBEX_SERVICE_URL']; else process.env['INNERTUBEX_SERVICE_URL'] = originalUrl;
    if (originalToken === undefined) delete process.env['INNERTUBEX_SERVICE_TOKEN']; else process.env['INNERTUBEX_SERVICE_TOKEN'] = originalToken;
  }
});

test('provider routes reject requests beyond the per-address budget', async () => {
  const app = express();
  registerInnerTubeXRoutes(app);
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  try {
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const url = `http://127.0.0.1:${address.port}/api/providers/youtube_music/lyrics/invalid`;
    for (let i = 0; i < 120; i++) {
      const response = await fetch(url);
      assert.notEqual(response.status, 429);
      await response.text();
    }
    const limited = await fetch(url);
    assert.equal(limited.status, 429);
    assert.ok(limited.headers.get('retry-after'));
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
