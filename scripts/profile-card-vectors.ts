// Writes tests/vectors/profile-card-v2.json, the test vectors for docs/protocol.md.
// Every key, ID and date is fixed, and Ed25519 signatures are deterministic, so a
// rerun rewrites the same file. Run: node scripts/profile-card-vectors.ts
import { createHash, createPrivateKey, createPublicKey, sign, type KeyObject } from "node:crypto";
import { writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

const b64 = (v: string | Buffer) => Buffer.from(v).toString("base64url");
const sha = (v: string) => createHash("sha256").update(v).digest();
const secs = (iso: string) => Date.parse(iso) / 1000;

type Key = { name: string; did: string; kid: string; key: KeyObject; jwk: object };
function key(name: string, did: string): Key {
  // Synthetic test keys from published seeds. Never use them for anything real.
  const seed = sha(`openforum profile card v2 test key: ${name}`);
  const der = Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), seed]);
  const k = createPrivateKey({ key: der, format: "der", type: "pkcs8" });
  const { x } = createPublicKey(k).export({ format: "jwk" }) as { x: string };
  const thumb = b64(sha(JSON.stringify({ crv: "Ed25519", kty: "OKP", x })));
  return { name, did, kid: `${did}#${thumb}`, key: k, jwk: k.export({ format: "jwk" }) };
}
const builders = "did:web:builders.example";
const keys = {
  current: key("builders-2026", builders),
  rotated: key("builders-2025", builders),
  retired: key("builders-compromised", builders),
  other: key("other-2026", "did:web:other.example"),
  gone: key("gone-2026", "did:web:gone.example"),
  stranger: key("not-published", builders),
  mirror: key("mirror-2026", "did:web:mirror.example"),
};
const issuer = (id: string, name: string) => ({
  id,
  type: ["Profile"],
  name,
  url: `https://${id.slice(8)}`,
});

function jws(header: object, payload: object, k: Key) {
  const input = `${b64(JSON.stringify(header))}.${b64(JSON.stringify(payload))}`;
  return `${input}.${b64(sign(null, Buffer.from(input), k.key))}`;
}
function credential(
  k: Key,
  vc: Record<string, unknown>,
  opts: { alg?: string; iss?: string; exp?: string } = {},
) {
  const payload: Record<string, unknown> = {
    iss: opts.iss ?? k.did,
    jti: vc.id,
    nbf: secs(vc.validFrom as string),
  };
  if (opts.exp) {
    payload.exp = secs(opts.exp);
    vc.validUntil = opts.exp;
  }
  payload.vc = vc;
  return jws({ alg: opts.alg ?? "EdDSA", typ: "JWT", kid: k.kid }, payload, k);
}
const ob = ["https://www.w3.org/ns/credentials/v2", "https://purl.imsglobal.org/spec/ob/v3p0/context-3.0.3.json"];
function badge(n: number, k: Key, kind: string, name: string, validFrom: string, status?: number, list = 1) {
  return {
    "@context": ob,
    id: `urn:uuid:00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    type: ["VerifiableCredential", "OpenBadgeCredential"],
    issuer: issuer(k.did, k.did === builders ? "Penang Builders" : "Other Community"),
    validFrom,
    credentialSubject: {
      type: ["AchievementSubject"],
      achievement: {
        id: `https://${k.did.slice(8)}/badges/${kind}`,
        type: ["Achievement"],
        achievementType: "Achievement",
        name,
        criteria: { narrative: `Synthetic ${kind} badge for test vectors.` },
      },
    },
    ...(status === undefined
      ? {}
      : {
          credentialStatus: {
            id: `https://builders.example/status/${list}#${status}`,
            type: "BitstringStatusListEntry",
            statusPurpose: "revocation",
            statusListIndex: String(status),
            statusListCredential: `https://builders.example/status/${list}`,
          },
        }),
  };
}

const email = "member@example.test";
const salt = b64(sha("salt for case profile-trusted").subarray(0, 16));
const profile = (n: number, subject: object) => ({
  "@context": ["https://www.w3.org/ns/credentials/v2"],
  id: `urn:uuid:00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
  type: ["VerifiableCredential", "CommunityProfileCredential"],
  issuer: issuer(builders, "Penang Builders"),
  validFrom: "2026-12-03T00:00:00Z",
  credentialSubject: subject,
});

// Revocation list: 131,072 bits (the spec's privacy minimum), index 7 set. Bit 0 is the
// most significant bit of the first byte.
const bits = Buffer.alloc(131_072 / 8);
bits[0] |= 0x80 >> 7;
const statusList = credential(keys.current, {
  "@context": ["https://www.w3.org/ns/credentials/v2"],
  id: "https://builders.example/status/1",
  type: ["VerifiableCredential", "BitstringStatusListCredential"],
  issuer: issuer(builders, "Penang Builders"),
  validFrom: "2026-12-01T00:00:00Z",
  credentialSubject: {
    id: "https://builders.example/status/1#list",
    type: "BitstringStatusList",
    statusPurpose: "revocation",
    encodedList: `u${b64(gzipSync(bits))}`,
  },
});

const valid = badge(2, keys.current, "spoke", "Spoke at Demo Night #12", "2026-11-03T00:00:00Z", 4213);
const tampered = credential(keys.current, badge(7, keys.current, "member", "Member", "2026-01-10T00:00:00Z"));
const [th, tp, ts] = tampered.split(".");
const tamperedPayload = JSON.parse(Buffer.from(tp, "base64url").toString());
tamperedPayload.vc.credentialSubject.achievement.name = "Organised Demo Night #12";
const unsigned = (alg: string) =>
  `${b64(JSON.stringify({ alg, typ: "JWT", kid: keys.current.kid }))}.${b64(
    JSON.stringify({ iss: builders, jti: valid.id, nbf: secs(valid.validFrom), vc: valid }),
  )}.`;

const cases: { name: string; note: string; jws: string; expected: { state: string; reason?: string } }[] = [
  {
    name: "profile-trusted",
    note: `Profile credential with an email match for ${email}.`,
    jws: credential(
      keys.current,
      profile(1, {
        displayName: "Example builder",
        bio: "I build tools with my community.",
        website: "https://example.test",
        github: "https://github.com/example",
        answers: [{ question: "What are you working on?", value: "A Malay speech model" }],
        memberSince: "2025-03-14",
        identifier: [
          {
            type: "IdentityObject",
            identityType: "emailAddress",
            hashed: true,
            salt,
            identityHash: `sha256$${createHash("sha256").update(email + salt).digest("hex")}`,
          },
        ],
      }),
    ),
    expected: { state: "trusted" },
  },
  { name: "badge-status-clear", note: "Status index 4213 is 0.", jws: credential(keys.current, valid), expected: { state: "trusted" } },
  {
    name: "badge-revoked",
    note: "Status index 7 is 1.",
    jws: credential(keys.current, badge(3, keys.current, "attended", "Attended Demo Night #11", "2026-10-06T00:00:00Z", 7)),
    expected: { state: "revoked" },
  },
  {
    name: "badge-rotated-key",
    note: "Signed by an older key that is still in assertionMethod.",
    jws: credential(keys.rotated, badge(4, keys.rotated, "member", "Member", "2025-03-14T00:00:00Z")),
    expected: { state: "trusted" },
  },
  {
    name: "badge-alg-ed25519",
    note: "Uses the RFC 9864 algorithm name. Verifiers must accept it.",
    jws: credential(keys.current, badge(5, keys.current, "shipped", "Shipped a project", "2026-09-01T00:00:00Z"), { alg: "Ed25519" }),
    expected: { state: "trusted" },
  },
  {
    name: "badge-unknown-issuer",
    note: "Valid signature from an issuer that is not on the trust list.",
    jws: credential(keys.other, badge(6, keys.other, "attended", "Attended a meetup", "2026-08-01T00:00:00Z")),
    expected: { state: "unknown-issuer" },
  },
  {
    name: "tampered-payload",
    note: "Badge name changed after signing.",
    jws: `${th}.${b64(JSON.stringify(tamperedPayload))}.${ts}`,
    expected: { state: "failed", reason: "bad-signature" },
  },
  { name: "alg-none", note: "Unsigned token.", jws: unsigned("none"), expected: { state: "failed", reason: "bad-alg" } },
  {
    name: "alg-hs256",
    note: "HMAC algorithm. Rejected before any key lookup.",
    jws: unsigned("HS256"),
    expected: { state: "failed", reason: "bad-alg" },
  },
  {
    name: "key-not-authorized",
    note: "Key is in verificationMethod but was removed from assertionMethod.",
    jws: credential(keys.retired, badge(8, keys.retired, "organised", "Organised a meetup", "2026-05-01T00:00:00Z")),
    expected: { state: "failed", reason: "key-not-authorized" },
  },
  {
    name: "unknown-key",
    note: "kid is not in the DID document.",
    jws: credential(keys.stranger, badge(9, keys.stranger, "organised", "Organised a meetup", "2026-05-01T00:00:00Z")),
    expected: { state: "failed", reason: "unknown-key" },
  },
  {
    name: "expired",
    note: "exp is before the vectors' now.",
    jws: credential(keys.current, badge(10, keys.current, "member", "Member 2026", "2026-01-01T00:00:00Z"), {
      exp: "2026-06-30T00:00:00Z",
    }),
    expected: { state: "failed", reason: "expired" },
  },
  {
    name: "not-yet-valid",
    note: "nbf is after the vectors' now.",
    jws: credential(keys.current, badge(11, keys.current, "member", "Member 2027", "2027-01-01T00:00:00Z")),
    expected: { state: "failed", reason: "not-yet-valid" },
  },
  {
    name: "claims-mismatch",
    note: "iss names another issuer than vc.issuer.id and kid.",
    jws: credential(keys.current, badge(12, keys.current, "member", "Member", "2026-01-10T00:00:00Z"), {
      iss: "did:web:malaysian-ai.example",
    }),
    expected: { state: "failed", reason: "claims-mismatch" },
  },
  {
    name: "issuer-unreachable",
    note: "No DID document is served for this issuer.",
    jws: credential(keys.gone, badge(13, keys.gone, "member", "Member", "2026-01-10T00:00:00Z")),
    expected: { state: "failed", reason: "issuer-unreachable" },
  },
  {
    name: "profile-unknown-field",
    note: "Profile credentials must not carry fields outside the spec, such as email.",
    jws: credential(keys.current, profile(14, { displayName: "Example builder", email })),
    expected: { state: "failed", reason: "invalid-credential" },
  },
  {
    name: "bad-did-document",
    note: "The DID document served for mirror.example claims to be builders.example.",
    jws: credential(keys.mirror, badge(15, keys.mirror, "member", "Member", "2026-01-10T00:00:00Z")),
    expected: { state: "failed", reason: "bad-did-document" },
  },
  {
    name: "status-unavailable",
    note: "The badge points at a status list that is not served.",
    jws: credential(keys.current, badge(16, keys.current, "attended", "Attended Demo Night #10", "2026-09-08T00:00:00Z", 12, 2)),
    expected: { state: "failed", reason: "status-unavailable" },
  },
  { name: "malformed", note: "Not a compact JWS.", jws: "not-a-jws", expected: { state: "failed", reason: "malformed" } },
];

const didDocument = (did: string, published: Key[], authorized: Key[]) => ({
  "@context": ["https://www.w3.org/ns/did/v1"],
  id: did,
  verificationMethod: published.map((k) => ({
    id: k.kid,
    type: "JsonWebKey",
    controller: did,
    publicKeyJwk: (({ d: _, ...pub }) => pub)(k.jwk as { d: string }),
  })),
  assertionMethod: authorized.map((k) => k.kid),
});
const card = (extra: object = {}) => ({
  format: "community-member-profile",
  version: 2,
  cardId: "00000000-0000-4000-8000-0000000000c0",
  exportedAt: "2026-12-05T02:00:00.000Z",
  credentials: cases.map((c) => c.jws),
  profile: { displayName: "Example builder" },
  ...extra,
});

const vectors = {
  description:
    "Test vectors for docs/protocol.md (profile card v2). Synthetic data only. The private keys are published on purpose: never trust them anywhere.",
  generatedBy: "node scripts/profile-card-vectors.ts",
  now: "2026-12-06T00:00:00Z",
  trustList: [builders],
  keys: Object.values(keys).map(({ name, did, kid, jwk }) => ({ name, did, kid, privateJwk: jwk })),
  documents: {
    "https://builders.example/.well-known/did.json": didDocument(
      builders,
      [keys.current, keys.rotated, keys.retired],
      [keys.current, keys.rotated],
    ),
    "https://other.example/.well-known/did.json": didDocument(keys.other.did, [keys.other], [keys.other]),
    "https://mirror.example/.well-known/did.json": didDocument(builders, [keys.mirror], [keys.mirror]),
    "https://builders.example/status/1": statusList,
  },
  emailMatch: { case: "profile-trusted", email, expected: true, otherEmail: "someone@example.test", otherExpected: false },
  cases,
  cards: [
    { name: "card-valid", card: card(), expected: { valid: true } },
    { name: "card-unknown-field", card: card({ owner: "x" }), expected: { valid: false } },
    { name: "card-version-1", card: card({ version: 1 }), expected: { valid: false } },
  ],
};
writeFileSync(
  new URL("../tests/vectors/profile-card-v2.json", import.meta.url),
  `${JSON.stringify(vectors, null, 2)}\n`,
);
console.log(`Wrote ${cases.length} credential cases and ${vectors.cards.length} card cases.`);
