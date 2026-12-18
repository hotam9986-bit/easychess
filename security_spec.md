# EASYCHESS Firestore Security Specification

## Core Data Invariants
1. **PII Isolation**: User email, role, and suspension status live strictly under `/users/{uid}/private/info` and are readable only by `request.auth.uid == uid` or `isAdmin()`. Public `/profiles/{uid}` never stores email or credentials.
2. **Verified Writes**: Standard user mutations require `request.auth != null && request.auth.token.email_verified == true`.
3. **No Self-Assigned Roles**: On `/users/{uid}/private/info`, users may only create with `role == 'user'` and `status == 'active'`, and `affectedKeys()` blocks users from modifying `role` or `status`.
4. **Immutable Completed Games**: `/games/{gameId}` documents are created only in `status == 'finished'` by a participant (`ownerUid == request.auth.uid`) and cannot be updated or deleted by non-admins.
5. **Strict Timestamps**: `createdAt`, `updatedAt`, `joinedAt`, and `unlockedAt` must equal `request.time`.
6. **Username Uniqueness**: `/usernames/{usernameLower}` cannot be overwritten by another UID and cannot be listed.
7. **Scoped List Queries**: Every `allow list` rule evaluates `resource.data` against `request.auth.uid` or an explicit public flag (`isPublic == true`, `isActive == true`, `isPrivate == false`).
8. **Admin Isolation**: `isAdmin()` checks verified email `hotam9986@gmail.com` or `exists(/databases/$(database)/documents/admins/$(request.auth.uid))`. `/announcements` and `/adminAuditLogs` writes are admin-only.

## Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Self-admin privilege escalation**: `POST /users/u1/private/info` as `u1` with `{ role: "admin", status: "active", ... }`.
2. **Email spoof admin bypass**: `GET /adminAuditLogs` with `{ email: "hotam9986@gmail.com", email_verified: false }`.
3. **Cross-user PII read**: `GET /users/u2/private/info` as `u1`.
4. **Shadow ghost field injection**: `UPDATE /profiles/u1` as `u1` adding `{ isVerified: true }`.
5. **Backdated timestamp**: `CREATE /games/g1` with `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`.
6. **Tampering finished game outcome**: `UPDATE /games/g1` as `u1` changing `winner` from `"black"` to `"white"`.
7. **Identity spoofing in friend request**: `CREATE /friendRequests/r1` as `u1` with `fromUid: "u2"`.
8. **Username hijacking**: `UPDATE /usernames/magnus` owned by `u2` as `u1`.
9. **Resource poisoning / oversized bio**: `UPDATE /profiles/u1` with `bio` of 5,000 characters.
10. **ID poisoning**: `CREATE /profiles/../../admin` with invalid path characters.
11. **Stats inflation**: `UPDATE /stats/platform` increasing `registeredPlayers` by `+500` in one write.
12. **Reading another user's notifications**: `LIST /notifications` as `u1` without `where('userUid', '==', 'u1')`.
