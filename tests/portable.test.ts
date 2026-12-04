import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import { emptyProfile } from "../shared/features.ts";
import {
  mergeSnapshot,
  parseSnapshot,
  selectSnapshot,
  validateSnapshot,
  type ProfileSnapshot,
} from "../shared/portable.ts";
const snapshot: ProfileSnapshot = {
  format: "community-member-profile",
  version: 1,
  snapshotId: "7b97ba40-13a4-48d9-b97e-c8bb0bfeb061",
  exportedAt: "2026-12-05T02:00:00.000Z",
  source: {
    type: "community-platform",
    name: "Penang Builders",
    url: "https://builders.example.test",
  },
  profile: {
    displayName: "Example builder",
    bio: "A selected biography",
    website: "https://example.test",
    github: "",
    answers: [
      { question: "What are you building?", value: "A private project" },
    ],
  },
};
describe("portable profile v1", () => {
  it("accepts actual source-helper exports from AISEA and Malaysian.AI", () => {
    for (const name of ["aisea", "malaysian-ai"]) {
      const s = parseSnapshot(
        readFileSync(
          new URL(`./fixtures/${name}-profile-v1.json`, import.meta.url),
          "utf8",
        ),
      );
      expect(s.source.type).toBe(name);
      expect(Object.keys(s.profile).sort()).toEqual([
        "bio",
        "displayName",
        "github",
        "website",
      ]);
    }
  });
  it("sends only selected fields and individually selected private answers", () => {
    const s = selectSnapshot(snapshot, ["bio"], []);
    expect(s.profile).toEqual({ bio: "A selected biography" });
    expect(JSON.stringify(s)).not.toContain("private project");
    expect(() => selectSnapshot(snapshot, [], [])).toThrow("at least one");
    const answer = selectSnapshot(snapshot, [], ["What are you building?"]);
    expect(answer.profile).toEqual({ answers: snapshot.profile.answers });
  });
  it("merges into a private draft, preserves unselected values, and matches answers by question", () => {
    const current = {
      ...emptyProfile(),
      displayName: "Local name",
      bio: "Old bio",
      website: "https://local.example.test",
      published: true,
      publicFields: ["bio"] as ["bio"],
      revision: 4,
      answers: [
        { question: "Local question", value: "Local answer" },
        { question: "What are you building?", value: "Old answer" },
      ],
    };
    const result = mergeSnapshot(
      current,
      selectSnapshot(snapshot, ["bio", "github"], ["What are you building?"]),
      4,
    );
    expect(result.displayName).toBe("Local name");
    expect(result.website).toBe(current.website);
    expect(result.bio).toBe(snapshot.profile.bio);
    expect(result.published).toBe(false);
    expect(result.publicFields).toEqual([]);
    expect(result.answers).toEqual([
      { question: "Local question", value: "Local answer" },
      snapshot.profile.answers![0],
    ]);
    expect(() => mergeSnapshot(current, snapshot, 3)).toThrow("changed");
  });
  it("rejects identities, authority, unsupported versions, links, dates, malformed JSON and excessive input", () => {
    for (const key of [
      "email",
      "id",
      "memberId",
      "role",
      "confirmedAttendance",
      "published",
    ])
      expect(() =>
        validateSnapshot({
          ...snapshot,
          profile: { ...snapshot.profile, [key]: "forged" },
        }),
      ).toThrow("unsupported");
    expect(() => validateSnapshot({ ...snapshot, version: 2 })).toThrow(
      "version 1",
    );
    expect(() =>
      validateSnapshot({
        ...snapshot,
        source: { ...snapshot.source, url: "http://127.0.0.1" },
      }),
    ).toThrow();
    expect(() =>
      validateSnapshot({
        ...snapshot,
        profile: { website: "javascript:alert(1)" },
      }),
    ).toThrow();
    expect(() =>
      validateSnapshot({ ...snapshot, exportedAt: "2026-02-30T01:00:00Z" }),
    ).toThrow();
    expect(() =>
      validateSnapshot({
        ...snapshot,
        profile: {
          answers: [
            { question: "Q", value: "one" },
            { question: " Q ", value: "two" },
          ],
        },
      }),
    ).toThrow("Duplicate");
    expect(() =>
      validateSnapshot({
        ...snapshot,
        profile: {
          answers: [{ question: "Q", value: "A", email: "extra@example.test" }],
        },
      }),
    ).toThrow("unsupported");
    expect(() => parseSnapshot("{")).toThrow("valid JSON");
    expect(() => parseSnapshot(" ".repeat(32001))).toThrow("32 KB");
  });
  it("requires a local or selected display name for a first import and respects answer limits", () => {
    expect(() =>
      mergeSnapshot(null, selectSnapshot(snapshot, ["bio"], []), 0),
    ).toThrow();
    const result = mergeSnapshot(
      null,
      selectSnapshot(snapshot, ["displayName", "bio"], []),
      0,
    );
    expect(result.displayName).toBe("Example builder");
    const current = {
      ...emptyProfile(),
      displayName: "Local",
      answers: Array.from({ length: 12 }, (_, i) => ({
        question: `Local ${i}`,
        value: "Local",
      })),
    };
    expect(() =>
      mergeSnapshot(
        current,
        selectSnapshot(snapshot, [], ["What are you building?"]),
        0,
      ),
    ).toThrow("12 answers");
  });
});
