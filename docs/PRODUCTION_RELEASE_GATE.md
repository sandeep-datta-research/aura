# AURA production release gate

This document is an operational checklist, not a claim that the service is production-ready.

## Current release status

- [x] Production client/server build script exists.
- [x] GitHub Actions runs type-checking, unit tests, and the production build.
- [x] Express disables its framework-identifying header, limits JSON request bodies, and emits baseline security headers.
- [x] OAuth state is nonce-bound, one-time-use, and PKCE uses S256.
- [x] OAuth session identifiers are rotated after successful provider authorization.
- [x] OAuth cookies use Secure, HttpOnly, SameSite=Lax settings.
- [ ] OAuth pending state and provider tokens are persisted in a shared store.
- [ ] Provider tokens are encrypted at rest and bound to a verified Firebase user identity.
- [ ] Server endpoints verify Firebase ID tokens before accessing user-specific provider data.
- [ ] Distributed rate limiting and abuse controls are enabled.
- [ ] Firestore rules pass emulator tests, including query/list behavior.
- [ ] Provider integrations pass live tests with approved credentials and current provider policies.
- [ ] Production deployment, domain, TLS, secrets, monitoring, backups, and restore procedures are verified.
- [ ] End-to-end smoke tests pass against the deployed release.

## Required backend security work

The current OAuth vault and pending OAuth state are process-local Maps. They are not durable, do not work correctly across multiple instances, and are not sufficient as a production session store. Do not scale this server horizontally or rely on provider connections surviving restarts until this is replaced.

The current provider OAuth session is also not bound to the Firebase Auth user. A production implementation must:
1. Require a Firebase ID token on OAuth initiation and verify it on the server using Firebase Admin credentials.
2. Bind the one-time OAuth state to the verified Firebase UID and browser session.
3. Persist OAuth state and encrypted provider tokens in a shared database with TTL/expiry.
4. Use an authenticated, HttpOnly session cookie; rotate it after authentication and revoke it on sign-out/disconnect.
5. Never return refresh tokens to the browser. Return only the minimum provider data required by the client.
6. Add integration tests for cross-user isolation, replay, expiry, token refresh, revocation, and multi-instance behavior.

Do not deploy a placeholder or in-memory fallback when the durable session store is unavailable. Fail closed.

## Deployment configuration

Set these values in the deployment platform's secret/configuration manager, not in source control:

- `NODE_ENV=production`
- `APP_URL=https://<your-production-domain>`
- `PORT` to the port supplied by the hosting platform
- Spotify client ID/secret and SoundCloud client ID/secret only if those integrations are enabled
- Jamendo client ID only if that integration is enabled
- JioSaavn endpoint/key only for a contractually authorized integration
- Firebase Admin service identity through the hosting platform's workload identity or secret manager (never commit a service-account JSON key)
- A high-entropy encryption key for provider token encryption, stored and rotated through a secret manager
- Credentials for the chosen shared session store

The Firebase web configuration in `firebase-applet-config.json` is client configuration, not an Admin credential. Restrict its API key to the required APIs and authorized web origins in Google Cloud. Security must be enforced by Firebase Auth and Firestore rules, not by hiding the web API key.

## Launch procedure

1. Complete the server-side identity/session redesign above.
2. Run the GitHub Actions CI workflow and resolve every failure.
3. Run Firestore emulator tests and provider integration tests.
4. Deploy to a staging environment with production-equivalent configuration.
5. Verify OAuth login, account isolation, disconnect/reconnect, expiry, restart recovery, and two-instance behavior.
6. Verify health/readiness probes, logs, alerts, backups, and restore.
7. Run a security review and provider-policy/licensing review.
8. Promote the exact tested commit to production and monitor the release.

A green build is necessary but is not a production approval.
