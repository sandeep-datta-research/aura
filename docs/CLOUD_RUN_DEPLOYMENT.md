# Google Cloud Run deployment

This repository includes a container build and a Cloud Run service template. It does not create Google Cloud resources or deploy automatically.

## Prerequisites

- A Google Cloud project with billing enabled.
- Cloud Run, Artifact Registry, Cloud Build, Firestore, Secret Manager and IAM APIs enabled.
- A Firestore database in Native mode.
- A domain mapped to the Cloud Run service and HTTPS enabled.
- Spotify/SoundCloud developer applications with exact OAuth callback URLs registered.

## Build and deploy

1. Replace placeholders in `deploy/cloudrun-service.yaml`: `PROJECT_NUMBER`, `PROJECT_ID`, `REGION`, and `APP_DOMAIN`.
2. Create an Artifact Registry Docker repository named `aura`.
3. Build and push the image:
   ```sh
   gcloud builds submit --tag REGION-docker.pkg.dev/PROJECT_ID/aura/aura:latest
   ```
4. Configure required secrets in Secret Manager. Grant the Cloud Run runtime service account access only to the secrets it needs.
5. Deploy the service template:
   ```sh
   gcloud run services replace deploy/cloudrun-service.yaml --region REGION
   ```
6. Configure the custom domain and set `APP_URL` to its HTTPS origin.
7. Configure the provider callback URLs as `https://APP_DOMAIN/auth/callback`.

## Important: do not launch yet

The current OAuth implementation in `server/oauth.ts` stores state and provider tokens in process-local Maps. The Cloud Run template sets `SESSION_STORE=firestore` only as a future configuration marker; the application does not yet implement Firestore-backed sessions. Cloud Run may restart or scale to multiple instances, so OAuth connections can be lost or become inconsistent.

Before production traffic:
- Implement Firestore-backed, TTL-expiring OAuth state and sessions.
- Verify Firebase ID tokens server-side with Firebase Admin and bind each provider connection to the verified Firebase UID.
- Encrypt provider tokens at rest using Cloud KMS or envelope encryption with Secret Manager-managed key material.
- Never expose provider refresh tokens or access tokens to browser JavaScript.
- Add distributed rate limiting, CSRF protection, Firestore emulator tests, and multi-instance OAuth integration tests.
- Add readiness checks for Firestore and required secrets, separate from liveness.
- Set IAM least privilege and restrict service ingress if appropriate.

## Cost control

Cloud Run can scale to zero, but Artifact Registry storage, Firestore usage, logs, networking, and any minimum instances may incur charges. Review the Google Cloud pricing calculator and budgets before enabling production traffic. Do not configure a minimum instance unless cold-start requirements justify its cost.
