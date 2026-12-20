# AURA InnerTubeX service

This is an isolated JVM service that wraps the GPL-3.0 InnerTubeX library. It is deliberately separate from AURA's TypeScript application: InnerTubeX is a Kotlin/JVM library and cannot be imported into the Vite browser bundle or Node.js server.

## Runtime

- Java 21
- Kotlin/JVM 2.5.0
- InnerTubeX v0.14.0 (pinned)
- Ktor 3.6.2
- Python 3.12 with `innertube==2.1.19` and `httpx==0.23.3`

## Environment

- `PORT` (default 8080)
- `INNERTUBEX_SERVICE_TOKEN` (required; at least 32 UTF-8 bytes). The process exits at startup if it is missing or too short.

## Endpoints

All `/v1/*` endpoints require the `X-InnerTubeX-Service-Token` header. On Cloud Run, the service also requires IAM authentication: AURA obtains a short-lived identity token from the Cloud Run metadata server, while the service checks the shared token with a constant-time comparison. `/healthz` is an unauthenticated liveness probe and does not report provider readiness.

- `GET /healthz`
- `GET /v1/search?q=...` — song search and normalized metadata
- `GET /v1/lyrics/:videoId` — plain YouTube Music lyrics
- `GET /v1/extract/:videoId` — short-lived audio URL and required upstream headers
- `GET /v1/stream/:videoId` — streams audio through the resolver service, with single-byte-range support

The web server uses `/v1/stream` so extraction and media requests originate from the same service. InnerTubeX is the primary resolver. A limited fallback accepts only public, directly playable audio formats from the InnerTube player response. Restricted, ciphered, and alternate-protocol responses are left to the primary resolver or the visible YouTube player in the web app. Browser autoplay and embedding restrictions may still apply.

The Python [Innertube client](https://github.com/tombulled/innertube) supplies YouTube Music search results and is tried for public direct audio after a resolver failure. Search falls back to the JVM client when Python returns no results. The bridge runs in the resolver container with bounded process concurrency and lifetime. Its player endpoint can return no playable formats as YouTube changes its responses.

The Mochy Music reference runs its catalog module on Android and offers a separate classic resolver. Its Vercel configuration disables automatic Git deployments, and its GitHub Pages workflow publishes documentation. AURA adapts the resolver fallback to its existing Render services. The reference does not provide a deployable web streaming service in this repository.

The AURA web server validates video IDs and proxies audio with Range support. Its public provider routes have per-address request limits and a concurrent stream limit. These limits are local to each web instance. The shared token authenticates the web server to the resolver and must remain on the server. Extracted URLs are cached briefly in memory and must never be logged or persisted.

On Render, keep both services on the existing free plans and set `INNERTUBEX_SERVICE_URL` and the same `INNERTUBEX_SERVICE_TOKEN` on the web service. Set the token on the resolver as well. The web player offers the visible YouTube player when direct playback fails or when the listener selects it. Provider restrictions and browser autoplay rules can still prevent playback.

Run `node scripts/smoke-youtube.mjs` from the repository root with `AURA_SMOKE_BASE_URL` set to the web deployment URL. The check reports search, byte-range audio delivery, and YouTube oEmbed metadata separately. It exits with a failure if no searched track returns audio bytes. oEmbed metadata alone does not verify browser playback.

## Build

```sh
gradle installDist
python -m pip install -r requirements.txt
python -m unittest discover -s tests
```

The Docker image includes Java, Python and the bridge. For local JVM development, the bridge expects `/app/innertube_bridge.py` and `python3` on the executable path. Without them, the JVM resolver remains available.

## Deployment

Build and deploy this directory as a separate container service. Store `INNERTUBEX_SERVICE_TOKEN` in Secret Manager and grant access only to the runtime identities for AURA and this service. Configure the same secret reference in both services and set the InnerTubeX HTTPS URL in AURA as `INNERTUBEX_SERVICE_URL`.

From the repository root, `deploy/install-innertubex.ps1` can build and deploy the service, create a 48-byte random token in Secret Manager when the secret does not exist, and attach the same secret to an existing AURA Cloud Run service. It does not print or write the token value to a file. The script requires authenticated Google Cloud CLI access and applicable project permissions.

## Licensing and service terms

InnerTubeX is GPL-3.0. Keep this service isolated and publish corresponding source and required notices when distributing the service binary/container or other covered derivative work. Review the GPL-3.0 obligations with counsel before distributing AURA with this component. InnerTubeX uses unofficial YouTube InnerTube interfaces; YouTube can change them, and operators must comply with applicable terms and law.
