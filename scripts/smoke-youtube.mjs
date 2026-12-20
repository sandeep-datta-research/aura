// Run against a deployed AURA instance with AURA_SMOKE_BASE_URL set.
// This checks HTTP delivery and embed metadata, not audible browser playback.
const base = new URL(process.env.AURA_SMOKE_BASE_URL || 'http://localhost:3000');
if (base.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(base.hostname)) {
  throw new Error('Use HTTPS for a remote deployment');
}
const request = (url, options = {}) => fetch(url, { ...options, signal: AbortSignal.timeout(90_000) });
const report = { health: 0, search: 0, tracks: [], baseline: null };
try {
  report.health = (await request(new URL('/healthz', base))).status;
  const search = await request(new URL('/api/providers/youtube_music/search?q=lofi', base));
  report.search = search.status;
  const data = await search.json();
  const ids = (Array.isArray(data.tracks) ? data.tracks : []).map((track) => track.id)
    .filter((id) => typeof id === 'string' && /^[A-Za-z0-9_-]{11}$/.test(id)).slice(0, 3);
  async function check(id) {
    const result = { id, streamStatus: 0, audioBytes: 0, embedMetadataStatus: 0 };
    await Promise.all([
      (async () => {
        try {
          const response = await request(new URL(`/api/providers/youtube_music/stream/${id}`, base), { headers: { range: 'bytes=0-1023' } });
          result.streamStatus = response.status;
          const reader = response.body?.getReader();
          if (reader) {
            const chunk = await reader.read();
            if (response.headers.get('content-type')?.startsWith('audio/')) result.audioBytes = chunk.value?.byteLength || 0;
            await reader.cancel();
          }
        } catch { /* Report the missing response as zero. */ }
      })(),
      (async () => {
        try {
          const url = new URL('https://www.youtube.com/oembed');
          url.searchParams.set('url', `https://www.youtube.com/watch?v=${id}`);
          url.searchParams.set('format', 'json');
          result.embedMetadataStatus = (await request(url)).status;
        } catch { /* Metadata availability is independent of stream delivery. */ }
      })(),
    ]);
    return result;
  }
  for (const id of ids) report.tracks.push(await check(id));
  report.baseline = await check('dQw4w9WgXcQ');
} catch (error) {
  report.error = error instanceof Error ? error.name : 'Request failed';
}
console.log(JSON.stringify(report, null, 2));
// A successful baseline cannot hide a failure across the search results.
if (report.health !== 200 || report.search !== 200 || !report.tracks.length ||
    !report.tracks.some((track) => track.streamStatus === 206 && track.audioBytes > 0)) process.exitCode = 1;
