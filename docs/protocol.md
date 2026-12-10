# Portable profile card protocol, version 2 (draft)

Status: draft for review. This is a proposed contract, not a deployed issuer or verifier. No interoperability with an external badge wallet has been verified. Version 1 ([portable-profiles.md](portable-profiles.md)) is the live format. Test vectors are in [`tests/vectors/profile-card-v2.json`](../tests/vectors/profile-card-v2.json) (see [Test vectors](#test-vectors)).

A member's profile card should belong to the member, not to the site that holds it. Any community can sign what it knows about a member: their profile, how long they have been a member, and what they attended, spoke at, shipped or organised. The member downloads a card file and carries it to any other community. That community checks each signature against the issuing site's public key and shows the member's history with where it came from.

The protocol is a file format plus public keys on each site. It needs no central server, shared database, account federation or OpenForum code. A site on Supabase, Convex with Clerk, Cloudflare or anything else can issue and verify cards. That is how Malaysian.AI (Convex and Clerk) and AISEA (Cloudflare) take part without running OpenForum.

## Terms

- **Issuer**: a community site that signs credentials. It is identified by its domain, written as a `did:web` identifier.
- **Member**: the person a credential is about. Members carry the card. They have no keys and need no wallet.
- **Verifier**: a community site that receives a card. It checks the card on its server and decides what to import.
- **Credential**: one signed statement from one issuer. It is either a profile credential or a badge.
- **Card**: the JSON file a member downloads. It holds credentials from one or more issuers.

The words MUST, SHOULD and MAY have their RFC 2119 meanings.

## Design choices

| Choice                   | Decision                                                           | Reason                                                                                                                                                                                                                             |
| ------------------------ | ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Signed credential format | Open Badges 3.0 credentials, secured as VC-JWT (compact JWS)       | Badge wallets and other platforms already read this. A JWS needs only a signature check, with no JSON-LD processing or canonicalisation. This settles the open "Open Badges 3.0 or plain JWS" question in `todo.md` by doing both. |
| Signature                | Ed25519                                                            | Built into WebCrypto, Node, Deno, Cloudflare Workers, Go and Python. Small keys and signatures.                                                                                                                                    |
| Issuer identity          | `did:web`, the site's own domain                                   | Trust follows the domain the community already controls. No registry is needed.                                                                                                                                                    |
| Picking fields           | The issuer signs only the fields the member picked, at export time | Members choose what to share without selective-disclosure cryptography such as SD-JWT.                                                                                                                                             |
| Member identity          | No global member ID. An optional salted email hash                 | Credentials from different sites cannot be linked by an identifier unless the member includes the same email on each.                                                                                                              |
| Revocation               | Optional, using the W3C Bitstring Status List                      | This is the standard Open Badges 3.0 wallets check. Sites that never revoke can leave it out.                                                                                                                                      |
| Transport                | A file, as in version 1                                            | No live fetch of member data and no share links. Version 3 can add links.                                                                                                                                                          |

## 1. Issuer keys

An issuer at `https://builders.example` has the identifier `did:web:builders.example`. It MUST serve its DID document at `https://builders.example/.well-known/did.json`. A site served under a path uses the `did:web` path form. For example, `did:web:example.org:penang` resolves to `https://example.org/penang/did.json`.

```json
{
  "@context": ["https://www.w3.org/ns/did/v1"],
  "id": "did:web:builders.example",
  "verificationMethod": [
    {
      "id": "did:web:builders.example#Zx3bW5k0yN0v1pH0gQe7lF3dGxJqXr9oT2uS8cA1bKs",
      "type": "JsonWebKey",
      "controller": "did:web:builders.example",
      "publicKeyJwk": {
        "kty": "OKP",
        "crv": "Ed25519",
        "x": "<base64url public key>"
      }
    }
  ],
  "assertionMethod": [
    "did:web:builders.example#Zx3bW5k0yN0v1pH0gQe7lF3dGxJqXr9oT2uS8cA1bKs"
  ]
}
```

- The key ID fragment MUST be the key's RFC 7638 JWK thumbprint.
- Each key MUST be an Ed25519 public key with `kty: "OKP"`. The document MUST NOT contain private key material.
- Verifiers find a key by its `id` and read `publicKeyJwk`. They MUST NOT rely on `type`, because older documents use `JsonWebKey2020`.
- **Rotation:** add the new key, sign with it, and keep old keys in `assertionMethod` so older credentials still verify.
- **Compromise:** remove the key from `assertionMethod`. Every credential it signed then fails, and the issuer re-issues the credentials that matter.
- The private key is a server secret, such as an Edge Function secret or a Convex environment variable. It MUST NOT reach the browser.

## 2. Credentials

Every credential is a compact JWS: `header.payload.signature`, encoded in base64url.

**Header**

```json
{
  "alg": "EdDSA",
  "typ": "JWT",
  "kid": "did:web:builders.example#Zx3bW5k0yN0v1pH0gQe7lF3dGxJqXr9oT2uS8cA1bKs"
}
```

- Issuers MUST use `alg: "EdDSA"`, because existing Open Badges tools expect it.
- Verifiers MUST also accept `alg: "Ed25519"`, the RFC 9864 name, and MUST reject every other value. The algorithm comes from this rule, never from the token.

**Payload claims**

| Claim | Rule                                                                                                                                    |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `iss` | The issuer's `did:web` identifier. It MUST equal `vc.issuer.id` and the DID part of `kid`.                                              |
| `jti` | It MUST equal `vc.id`. For profile credentials and badges this is `urn:uuid:` plus a random UUID. For a status list it is the list URL. |
| `nbf` | Issue time in Unix seconds. It MUST match `vc.validFrom`.                                                                               |
| `exp` | Optional. It MUST match `vc.validUntil` when present.                                                                                   |
| `vc`  | The credential object, described below.                                                                                                 |

There is no `sub`. Members have no DID.

### 2.1 Profile credential

A profile credential is signed when the member exports. It holds only the fields the member picked in that export. It says: "On this date, this member's profile on our site said this." It does not say the content is true.

```json
{
  "iss": "did:web:builders.example",
  "jti": "urn:uuid:3f1c3a9e-5d2b-4f0e-9a61-1c2d3e4f5a6b",
  "nbf": 1796256000,
  "vc": {
    "@context": ["https://www.w3.org/ns/credentials/v2"],
    "id": "urn:uuid:3f1c3a9e-5d2b-4f0e-9a61-1c2d3e4f5a6b",
    "type": ["VerifiableCredential", "CommunityProfileCredential"],
    "issuer": {
      "id": "did:web:builders.example",
      "type": ["Profile"],
      "name": "Penang Builders",
      "url": "https://builders.example"
    },
    "validFrom": "2026-12-03T00:00:00Z",
    "credentialSubject": {
      "displayName": "Example builder",
      "bio": "I build tools with my community.",
      "website": "https://example.test",
      "github": "https://github.com/example",
      "answers": [
        {
          "question": "What are you working on?",
          "value": "A Malay speech model"
        }
      ],
      "memberSince": "2025-03-14"
    }
  }
}
```

- `credentialSubject` fields and their limits are the same as in version 1:
  - `displayName` up to 80 characters
  - `bio` up to 2,000 characters
  - `website` and `github`: HTTPS links up to 500 characters
  - up to 12 `answers`
- `memberSince` (date only) is the one new field. Every field is optional, but there MUST be at least one. Unknown fields MUST be rejected.
- The VC 2.0 context defines unknown terms as issuer-dependent, so no custom JSON-LD context is needed. OpenForum may publish one later.

### 2.2 Badge

A badge is an Open Badges 3.0 `OpenBadgeCredential`. It is signed once, when it is earned, and stored by the issuer. The member chooses which badges go into each card.

```json
{
  "iss": "did:web:builders.example",
  "jti": "urn:uuid:9a8b7c6d-1e2f-4a3b-8c4d-5e6f7a8b9c0d",
  "nbf": 1793664000,
  "vc": {
    "@context": [
      "https://www.w3.org/ns/credentials/v2",
      "https://purl.imsglobal.org/spec/ob/v3p0/context-3.0.3.json"
    ],
    "id": "urn:uuid:9a8b7c6d-1e2f-4a3b-8c4d-5e6f7a8b9c0d",
    "type": ["VerifiableCredential", "OpenBadgeCredential"],
    "issuer": {
      "id": "did:web:builders.example",
      "type": ["Profile"],
      "name": "Penang Builders",
      "url": "https://builders.example"
    },
    "validFrom": "2026-11-03T00:00:00Z",
    "credentialSubject": {
      "type": ["AchievementSubject"],
      "achievement": {
        "id": "https://builders.example/badges/spoke",
        "type": ["Achievement"],
        "achievementType": "Achievement",
        "name": "Spoke at Demo Night #12",
        "criteria": { "narrative": "Gave a talk at a Penang Builders event." }
      }
    },
    "credentialStatus": {
      "id": "https://builders.example/status/1#4213",
      "type": "BitstringStatusListEntry",
      "statusPurpose": "revocation",
      "statusListIndex": "4213",
      "statusListCredential": "https://builders.example/status/1"
    }
  }
}
```

The base badge kinds are `member`, `attended`, `spoke`, `shipped` and `organised`. Each one's `achievement.id` is `https://<site>/badges/<kind>`. Modules declare their badge kinds in their manifest's `badgeTypes`. A verifier shows a badge's `name` and its issuer. It MUST NOT give the badge any local rights or roles.

### 2.3 Optional email match

A member MAY add a salted hash of a verified email to a credential. The receiving site can then show "matches your account email", which stops a card being used by someone it was not issued to.

```json
"identifier": [{
  "type": "IdentityObject",
  "identityType": "emailAddress",
  "hashed": true,
  "salt": "<16 random bytes, base64url>",
  "identityHash": "sha256$<hex of sha256(email + salt)>"
}]
```

This goes in `credentialSubject`.

- Before hashing, trim and lowercase the email. Append the salt string exactly as written in the credential, then hash the UTF-8 bytes.
- Issuers MUST use a fresh salt for each credential, so hashes cannot be linked across credentials.
- It is off unless the member turns it on.
- Without it, a card is a bearer document: whoever uploads it can claim it. Verifiers MUST say so in the interface.

## 3. Card file

```json
{
  "format": "community-member-profile",
  "version": 2,
  "cardId": "0d6c1f0a-2b7e-4c55-9f1e-3a2b1c0d9e8f",
  "exportedAt": "2026-12-06T02:00:00.000Z",
  "credentials": ["eyJhbGciOiJFZERTQSIs...", "eyJhbGciOiJFZERTQSIs..."],
  "profile": { "displayName": "Example builder" }
}
```

| Field               | Rule                                                                                                                                 |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `format`, `version` | `"community-member-profile"` and `2`.                                                                                                |
| `cardId`            | A random UUID.                                                                                                                       |
| `exportedAt`        | UTC timestamp, with the same rules as version 1.                                                                                     |
| `credentials`       | 0 to 32 compact JWS strings, each up to 8 KB. They MAY come from different issuers.                                                  |
| `profile`           | Optional. The member's own unsigned fields, in the version 1 shape and with version 1 limits. It is always shown as "self-reported". |

- The file MUST be at most 64 KB. Unknown top-level fields MUST be rejected.
- The card itself is not signed. It is an envelope the member puts together.
- A site that imported credentials keeps the original JWS strings and MAY put them in the cards it exports later. Badges from Malaysian.AI therefore stay verifiable after passing through AISEA and then a third community. This is what avoids lock-in: no site has to keep running for its earlier badges to stay valid, as long as its domain still serves its DID document.

## 4. Verifying

Verification MUST run on the receiving site's server, never only in the browser. For each credential:

1. Split the JWS into three parts and decode the header.
   - Reject it unless `alg` is `EdDSA` or `Ed25519`.
   - Reject it unless `kid` is a `did:web` URL with a fragment.
2. Check the payload claims against section 2: `iss`, `jti`, `nbf` and `exp` must match `vc`. Check the `vc` shape for its type, then the size limits. Reject unknown subject fields in profile credentials.
3. Resolve the issuer's DID document from `iss`:
   - HTTPS only, with no redirects.
   - Refuse private, loopback and link-local addresses (see [Security](#security)).
   - At most 5 seconds and 100 KB.
   - Cache it for at most 1 hour.
   - The document `id` MUST equal `iss`.
4. Find the `kid` in `verificationMethod`, and check that it is listed in `assertionMethod`. Verify the Ed25519 signature over the exact ASCII bytes of `header.payload`.
5. Reject the credential if `exp` is present and at or before now, or if `nbf` is after now.
6. If `credentialStatus` is present, fetch the status list credential under the same fetch rules. Verify its own signature: it MUST come from the same issuer. Read the bit at `statusListIndex`.
7. Look up `iss` in the site's trust list.

Each credential ends in exactly one state:

| State            | Meaning                                                        | What the member sees                                                                               |
| ---------------- | -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `trusted`        | Signature is valid and the issuer is on this site's trust list | "Verified by Malaysian.AI (malaysian.ai)"                                                          |
| `unknown-issuer` | Signature is valid, but this site does not list the issuer     | "Signed by builders.example, a site this community doesn't list". Can be imported, with that label |
| `revoked`        | Signature is valid, but the status bit is set                  | Shown, cannot be imported                                                                          |
| `failed`         | Any other check failed                                         | Shown with the reason, cannot be imported                                                          |

A `failed` credential carries one of these reasons:

| Reason                     | Cause                                                                                                   |
| -------------------------- | ------------------------------------------------------------------------------------------------------- |
| `malformed`                | The token is not a compact JWS, a part does not decode, or `kid` is not a `did:web` URL with a fragment |
| `bad-alg`                  | `alg` is not `EdDSA` or `Ed25519`                                                                       |
| `claims-mismatch`          | `iss`, `jti`, `nbf` or `exp` disagree with `vc` or `kid`                                                |
| `invalid-credential`       | Wrong `type`, or unknown or missing subject fields                                                      |
| `issuer-unreachable`       | The DID document could not be fetched                                                                   |
| `bad-did-document`         | The DID document `id` is not `iss`                                                                      |
| `unknown-key`              | `kid` is not in `verificationMethod`, or the key is not an Ed25519 public key                           |
| `key-not-authorized`       | `kid` is not in `assertionMethod`                                                                       |
| `bad-signature`            | The signature does not verify                                                                           |
| `expired`, `not-yet-valid` | Outside the validity window                                                                             |
| `status-unavailable`       | The status list could not be fetched or did not verify                                                  |

Checks run in the order of the steps above, and the first failure decides the reason.

- Show the issuer's domain, not only `issuer.name`. Anyone can sign "Malaysian.AI" from their own domain.
- If the issuer's site cannot be reached, the result is `failed` with reason `issuer-unreachable`. The member can retry later.

## 5. Importing

The version 1 rules still apply:

- Every selector starts off.
- The member reviews before importing.
- Importing grants no membership, role, event credit or subscription.
- The profile is set back to private.
- A revision check catches stale previews, and the request ID makes the import idempotent.

New in version 2:

- Profile fields can come from a profile credential or from the unsigned `profile` section. Each imported field records which credential it came from, or "self-reported".
- Badges are stored as the original JWS with their verification state and the time of the check. They are shown on the member's profile only if the member makes them public.
- The import receipt records credential IDs (`jti`), issuers and states. It does not store a second copy of the file.

## 6. Issuing

An issuer MUST:

- issue profile credentials only to the signed-in member, with only the fields they picked
- issue badges only from records it holds, such as attendance check-ins or speaker lists, and never from a member's own claim
- exclude email addresses, phone numbers, provider account IDs (Clerk, Supabase, Telegram and others), roles, application answers the member did not pick, and private event records
- rate-limit exports

## 7. Adding support to another platform

None of these steps needs OpenForum code.

1. Generate an Ed25519 key pair once. Store the private key as a server secret.
2. Serve `/.well-known/did.json` with the public key (section 1).
3. Add a server-side export function, such as a Convex action, a Worker route or an Edge Function. It checks the signed-in member and builds the payload from section 2. It signs `base64url(header) + "." + base64url(payload)` with Ed25519, which WebCrypto `crypto.subtle.sign("Ed25519", …)` or Node `crypto.sign(null, …)` can do, and returns a card.
4. Optional: sign badges when they are earned, and host a status list if you need to revoke.
5. Optional: verify incoming cards with section 4, and keep a trust list.

The existing version 1 exporters on Malaysian.AI and AISEA already have steps 3's member check and field picker. Moving them to version 2 means adding the key, the DID document and the signing step.

## 8. Compatibility

- Verifiers SHOULD keep accepting version 1 files. Their fields import as "self-reported", with the source label kept as unverified text.
- Version 2 drops the closed `source.type` list (`community-platform | aisea | malaysian-ai`). An issuer is any `did:web`.
- A version 2 badge is a standard Open Badges 3.0 VC-JWT. Members can also put it in any Open Badges 3.0 wallet.

## Security

- **SSRF.** Steps 3 and 6 make the verifier fetch URLs taken from a file someone uploaded. Resolve the host name, refuse private, loopback, link-local and metadata ranges, pin the resolved address for the connection, refuse redirects, and cap size and time.
- **Algorithm confusion.** The algorithm list is fixed (section 4). `none`, HMAC and RSA are always rejected.
- **Look-alike issuers.** Trust is decided by the exact `did:web` value on the trust list. The display name is never used.
- **Replay.** Credentials are bearer documents unless they carry the email match (section 2.3). Say so in the interface. Nothing in a card grants access.
- **Key custody.** One signing key per site, kept as a server secret, never in a `VITE_` variable or the browser.
- **Lost domain.** Credentials from a site whose domain lapses become `failed`. Someone who takes over the domain could publish new keys. Verifiers that saw the old key MAY pin it in their trust list.

## Test vectors

[`tests/vectors/profile-card-v2.json`](../tests/vectors/profile-card-v2.json) holds synthetic data only:

- `keys`: seven Ed25519 test keys, private parts included on purpose so signers can be tested too. Never trust them anywhere.
- `documents`: what each URL would return. `did.json` entries are DID documents, and the status list is a JWS. A URL that is not listed is unreachable.
- `now` and `trustList`: the clock and the trust list to verify with.
- `cases`: 19 credentials, each with its expected state and reason. They cover:
  - a profile with an email match, a badge with a clear status bit, a rotated key and the `Ed25519` algorithm name, all `trusted`
  - a revoked badge and an issuer that is not on the trust list
  - every `failed` reason
- `cards`: one valid card and two that must be rejected.
- `emailMatch`: an address that matches the profile credential's hash, and one that does not.

Passing these fixtures shows agreement with these examples. It does not prove standards conformance or production safety. The fixture-only verifier omits a real resolver, full credential-shape validation, and network resource controls. Do not copy it into a production import path. A fixture verifier passes when it returns the expected state and reason for every case. [`tests/profile-card-vectors.test.ts`](../tests/profile-card-vectors.test.ts) is a short reference verifier written from this spec, and it runs in `npm test`.

Regenerate with `node scripts/profile-card-vectors.ts`. Keys, IDs and dates are fixed and Ed25519 signatures are deterministic, so the output is byte-identical. Signers in other languages will serialise JSON differently and produce different bytes. That is fine: the signature covers the bytes that were sent.

## Open questions

1. **Holder binding.** Email hashes are a weak binding. Passkey-bound credentials would be stronger, but members would have to manage a key.
2. **Link-based exchange (version 3).** A member shares a link and the verifier fetches the card. This adds a live endpoint and consent rules.
3. **Engagement data.** Should "working on" updates ever be portable? This draft leaves them out: they are short-lived and inferred updates are private.
