# AURA production-readiness plan

This document separates repository hardening from deployment prerequisites. A successful frontend build is not evidence that provider playback, OAuth, Firebase rules, or production operations are ready.

## Changes in this branch

- Build the Vite client and bundle the Node server as a production artifact.
- Run TypeScript checks and the existing Node test suite through package scripts.
- Add CI for pushes to `main` and this hardening branch, and for pull requests to `main`.
- Disable Express' `X-Powered-By` header, set baseline browser security headers, cap JSON request bodies, and expose `/healthz`.
- Fail fast when production starts without an HTTPS `APP_URL` or with an invalid `PORT`.

## Release blockers — do not launch publicly until resolved

### 1. Durable, user-bound OAuth sessions

The current OAuth pending-state and provider-token vaults are process-local maps in `server/oauth.ts`. They are lost on restart and are not shared between instances. Replace them with a durable store (for example, Redis or a database-backed session store), encrypt provider refresh/access tokens at rest, rotate session identifiers after authentication, and bind each provider connection to the authenticated AURA user. Define revocation and expiry behavior. Do not deploy multiple instances while this remains in-memory.

### 2. Distributed abuse protection

Add a shared rate limiter for OAuth initiation/callback, provider search, lyrics, and other public API routes. Include per-IP and, where authenticated, per-user limits. The current process-local approach must not be treated as production protection.

### 3. Firebase rules verification

Run the Firestore emulator security test suite against the invariants in `security_spec.md`. Cover unauthenticated access, unverified users, cross-user reads/writes, schema injection, timestamps, oversized IDs, playlist ownership, and collection-group access. Confirm that all client list queries satisfy the rules' ownership predicates. Deploy rules only after emulator tests pass.

### 4. Provider contracts and compliance

Verify each provider's current API terms, OAuth scopes, playback restrictions, branding requirements, attribution, caching rules, and commercial-use permissions. Do not imply that a connected account grants AURA permission to re-stream protected catalog audio. Confirm that every playable source is licensed/authorized for the actual use case.

### 5. Operations and observability

Configure structured logs with secrets and personal data redacted, error monitoring, uptime monitoring, backups/restore drills for persistent data, deployment rollback, and an incident response process. Add readiness checks for required dependencies rather than relying only on liveness.

### 6. Release configuration

Set production secrets only in the hosting provider's secret manager. Configure Firebase authorized domains, OAuth redirect URLs, restrictive API-key restrictions, HTTPS, a custom domain, and appropriate security headers/CSP after validating the popup and media flows. Never commit real credentials.

## Required release gates

- CI type-check, unit tests, and production build all pass.
- OAuth survives process restarts and works across multiple instances.
- OAuth connections are tied to the signed-in user and tokens are encrypted at rest.
- Firestore emulator security tests pass, including cross-user denial cases.
- Provider playback and licensing have been verified against provider documentation and real test accounts.
- No critical/high unresolved security findings; dependency and secret scans are clean.
- A production smoke test covers sign-in, connect/disconnect providers, search, playback, library writes, and logout.
- Backups, monitoring, rollback, and operational ownership are in place.

## Current status

This branch implements the repository-level build, CI, and baseline Express hardening above. The release blockers remain open until their required infrastructure, tests, provider approvals, and deployment configuration are implemented and verified.
