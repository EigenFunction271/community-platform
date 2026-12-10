// Checks tests/vectors/profile-card-v2.json against docs/protocol.md with a small
// verifier written from the spec, separately from the generator script.
// ponytail: reference verifier for the vectors only; Phase 3 moves a real one into core.
import { createHash, createPublicKey, verify } from "node:crypto";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";

const vectors = JSON.parse(readFileSync(new URL("vectors/profile-card-v2.json", import.meta.url), "utf8"));
const now = Date.parse(vectors.now) / 1000;
const profileFields = ["displayName", "bio", "website", "github", "answers", "memberSince", "identifier"];
type Result = { state: string; reason?: string };
type Vc = Record<string, any>;

class Fail extends Error {}
const fail = (reason: string): never => {
  throw new Fail(reason);
};
const json = (part: string) => {
  try {
    return JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
  } catch {
    return fail("malformed");
  }
};
const didUrl = (did: string) => {
  const [host, ...path] = did.slice("did:web:".length).split(":").map(decodeURIComponent);
  return path.length ? `https://${host}/${path.join("/")}/did.json` : `https://${host}/.well-known/did.json`;
};
// Stands in for the HTTPS fetch in section 4. A missing URL is an unreachable issuer.
const fetchDoc = (url: string) => vectors.documents[url];

// Sections 4.1 to 4.5. Returns the verified payload.
function check(token: string, types: string[]) {
  const parts = token.split(".");
  if (parts.length !== 3) fail("malformed");
  const header = json(parts[0]);
  if (header.alg !== "EdDSA" && header.alg !== "Ed25519") fail("bad-alg");
  if (typeof header.kid !== "string" || !/^did:web:[^#]+#.+$/.test(header.kid)) fail("malformed");
  const p = json(parts[1]);
  const vc: Vc = p.vc ?? fail("malformed");
  if (
    p.iss !== vc.issuer?.id ||
    p.iss !== header.kid.split("#")[0] ||
    p.jti !== vc.id ||
    p.nbf !== Date.parse(vc.validFrom) / 1000 ||
    (p.exp ?? null) !== (vc.validUntil ? Date.parse(vc.validUntil) / 1000 : null)
  )
    fail("claims-mismatch");
  if (!vc.type?.includes("VerifiableCredential") || !types.some((t) => vc.type.includes(t))) fail("invalid-credential");
  if (vc.type.includes("CommunityProfileCredential")) {
    const keys = Object.keys(vc.credentialSubject ?? {});
    if (!keys.length || keys.some((k) => !profileFields.includes(k))) fail("invalid-credential");
  }
  const doc = fetchDoc(didUrl(p.iss)) ?? fail("issuer-unreachable");
  if (doc.id !== p.iss) fail("bad-did-document");
  const method = doc.verificationMethod?.find((m: Vc) => m.id === header.kid) ?? fail("unknown-key");
  if (!doc.assertionMethod?.includes(header.kid)) fail("key-not-authorized");
  const jwk = method.publicKeyJwk;
  if (jwk?.kty !== "OKP" || jwk.crv !== "Ed25519" || "d" in jwk) fail("unknown-key");
  const signed = Buffer.from(`${parts[0]}.${parts[1]}`, "ascii");
  if (!verify(null, signed, createPublicKey({ key: jwk, format: "jwk" }), Buffer.from(parts[2], "base64url")))
    fail("bad-signature");
  if (p.exp !== undefined && p.exp <= now) fail("expired");
  if (p.nbf > now) fail("not-yet-valid");
  return p;
}

function verifyCredential(token: string): Result {
  try {
    const p = check(token, ["CommunityProfileCredential", "OpenBadgeCredential"]);
    const status = p.vc.credentialStatus;
    if (status) {
      let list;
      try {
        const listToken = fetchDoc(status.statusListCredential);
        list = check(listToken, ["BitstringStatusListCredential"]);
        if (list.iss !== p.iss) throw new Error();
      } catch {
        return { state: "failed", reason: "status-unavailable" };
      }
      const bits = gunzipSync(Buffer.from(list.vc.credentialSubject.encodedList.slice(1), "base64url"));
      const i = Number(status.statusListIndex);
      if (bits[i >> 3] & (0x80 >> (i & 7))) return { state: "revoked" };
    }
    return { state: vectors.trustList.includes(p.iss) ? "trusted" : "unknown-issuer" };
  } catch (e) {
    if (e instanceof Fail) return { state: "failed", reason: e.message };
    throw e;
  }
}

function validCard(card: Vc) {
  const allowed = ["format", "version", "cardId", "exportedAt", "credentials", "profile"];
  return (
    Object.keys(card).every((k) => allowed.includes(k)) &&
    card.format === "community-member-profile" &&
    card.version === 2 &&
    Array.isArray(card.credentials) &&
    card.credentials.length <= 32 &&
    card.credentials.every((c: unknown) => typeof c === "string" && c.length <= 8192) &&
    Buffer.byteLength(JSON.stringify(card)) <= 64_000
  );
}

describe("profile card v2 test vectors", () => {
  for (const c of vectors.cases)
    it(`${c.name}: ${c.expected.state}${c.expected.reason ? ` (${c.expected.reason})` : ""}`, () => {
      expect(verifyCredential(c.jws)).toEqual(c.expected);
    });

  for (const c of vectors.cards)
    it(`${c.name}: ${c.expected.valid ? "valid" : "rejected"}`, () => {
      expect(validCard(c.card)).toBe(c.expected.valid);
    });

  it("matches the email hash only for the right address", () => {
    const m = vectors.emailMatch;
    const token = vectors.cases.find((c: Vc) => c.name === m.case).jws;
    const [id] = json(token.split(".")[1]).vc.credentialSubject.identifier;
    const hash = (email: string) =>
      `sha256$${createHash("sha256").update(email.trim().toLowerCase() + id.salt).digest("hex")}`;
    expect(hash(m.email) === id.identityHash).toBe(m.expected);
    expect(hash(m.otherEmail) === id.identityHash).toBe(m.otherExpected);
  });

  it("publishes no private key in a DID document", () => {
    for (const doc of Object.values(vectors.documents))
      if (typeof doc === "object")
        for (const m of (doc as Vc).verificationMethod) expect(m.publicKeyJwk).not.toHaveProperty("d");
  });
});
