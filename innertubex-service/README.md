# AURA InnerTubeX service

This is an isolated JVM service that wraps the GPL-3.0 InnerTubeX library. It is deliberately separate from AURA's TypeScript application: InnerTubeX is a Kotlin/JVM library and cannot be imported into the Vite browser bundle or Node.js server.

## Runtime

- Java 21
- Kotlin/JVM 2.5.0
- InnerTubeX v0.14.0 (pinned)
- Ktor 3.6.2

## Environment

- `PORT` (default 8080)
- `INNERTUBEX_SERVICE_TOKEN` (required; use a long random secret)

## Endpoints

All `/v1/*` endpoints require `Authorization: Bearer <INNERTUBEX_SERVICE_TOKEN>`.

- `GET /healthz`
- `GET /v1/search?q=...` — song search and normalized metadata
- `GET /v1/lyrics/:videoId` — plain YouTube Music lyrics
- `GET /v1/extract/:videoId` — short-lived audio URL and required upstream headers

The AURA Node server is responsible for authenticating browser requests, validating YouTube video IDs, and proxying audio bytes with Range support. Never log or persist extracted URLs or their headers; they expire and may contain signed query parameters.

## Build

```sh
gradle installDist
```

## Deployment

Build and deploy this directory as a separate container service. Configure `INNERTUBEX_SERVICE_TOKEN` in the service's secret manager. Set the same token and the service's private HTTPS URL as `INNERTUBEX_SERVICE_TOKEN` and `INNERTUBEX_SERVICE_URL` in AURA.

## Licensing and service terms

InnerTubeX is GPL-3.0. Keep this service isolated and publish corresponding source and required notices when distributing the service binary/container or other covered derivative work. Review the GPL-3.0 obligations with counsel before distributing AURA with this component. InnerTubeX uses unofficial YouTube InnerTube interfaces; YouTube can change them, and operators must comply with applicable terms and law.
