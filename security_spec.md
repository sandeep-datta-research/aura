# AURA Security Rules Specification

## Data Invariants
1. Every document under `/users/{userId}` belongs strictly to the authenticated verified user matching `userId`.
2. Users cannot create, read, update, or delete another user's profile, preferences, provider statuses, library items, playlists, playlist items, or listening history.
3. Playlist items under `/users/{userId}/playlists/{playlistId}/items/{itemId}` require the parent playlist document to exist and belong to `userId`.
4. All timestamps (`createdAt`, `updatedAt`, `savedAt`, `addedAt`, `playedAt`) must equal `request.time`.
5. All string fields enforce explicit `.size()` bounds and IDs match `^[a-zA-Z0-9_\-]+$`.
6. Equalizer `eqBands` must contain exactly 5 numeric gain values between -12 and 12 dB.

## Dirty Dozen Attack Payloads (Must Return PERMISSION_DENIED)
1. Unauthenticated read on `/users/userA`.
2. Unverified email write on `/users/userA` (`email_verified == false`).
3. Cross-user read on `/users/userB/library/item1` by `userA`.
4. Shadow field injection on profile create (`{ uid: "userA", displayName: "A", isAdmin: true, createdAt: serverTime, updatedAt: serverTime }`).
5. Identity spoofing on library create (`userId: "userB"` while signed in as `userA`).
6. Oversized document ID (`1500` chars) on `/users/userA/playlists/{hugeId}`.
7. Client-forged timestamp (`createdAt: new Date(0)`) instead of `request.time`.
8. Immutable `createdAt` or `uid` mutation on profile update.
9. Orphaned playlist item write where `/users/userA/playlists/nonexistent` does not exist.
10. Invalid provider enum (`provider: "pirate_stream"`) on library item create.
11. Unbounded `eqBands` array (200 elements) on preferences update.
12. Blanket collection group or user-list scraping (`list /users`).
