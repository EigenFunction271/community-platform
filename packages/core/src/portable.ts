import { emptyProfile, validateProfile, type ProfileInput } from "./members.ts";
import { record, revision, text, validLink } from "./validation.ts";

export const PORTABLE_FORMAT = "community-member-profile";
export const MAX_SNAPSHOT_BYTES = 32_000;
export const portableFields = [
  "displayName",
  "bio",
  "website",
  "github",
] as const;
export type PortableField = (typeof portableFields)[number];
export type PortableSource = {
  type: "community-platform" | "aisea" | "malaysian-ai";
  name: string;
  url?: string;
};
export type PortableProfile = Partial<
  Pick<ProfileInput, PortableField | "answers">
>;
export type ProfileSnapshot = {
  format: typeof PORTABLE_FORMAT;
  version: 1;
  snapshotId: string;
  exportedAt: string;
  source: PortableSource;
  profile: PortableProfile;
};
export type ProfileImportRequest = {
  requestId: string;
  snapshot: ProfileSnapshot;
  revision: number;
};
export type ProfileImportReceipt = {
  requestId: string;
  snapshotId: string;
  profileRevision: number;
  source: PortableSource;
  exportedAt: string;
  fields: string[];
  answerQuestions: string[];
  importedAt: string;
};
export function portableUuid(value: unknown): string {
  const id = text(value, 36, true);
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      id,
    )
  )
    throw new Error("Invalid snapshot or request ID.");
  return id.toLowerCase();
}
function keys(value: Record<string, unknown>, allowed: string[]) {
  if (Object.keys(value).some((k) => !allowed.includes(k)))
    throw new Error("Snapshot contains unsupported fields.");
}
function timestamp(value: unknown): string {
  const s = text(value, 40, true);
  if (
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/.test(s) ||
    !Number.isFinite(Date.parse(s))
  )
    throw new Error("Invalid snapshot date.");
  const iso = new Date(s).toISOString();
  if (
    iso.slice(0, 19) !== s.slice(0, 19) ||
    +s.slice(0, 4) < 2000 ||
    +s.slice(0, 4) > 2100
  )
    throw new Error("Invalid snapshot date.");
  return iso;
}
export function validateSnapshot(value: unknown): ProfileSnapshot {
  if (
    new TextEncoder().encode(JSON.stringify(value)).length > MAX_SNAPSHOT_BYTES
  )
    throw new Error("Snapshot exceeds 32 KB.");
  const s = record(value);
  keys(s, [
    "format",
    "version",
    "snapshotId",
    "exportedAt",
    "source",
    "profile",
  ]);
  if (s.format !== PORTABLE_FORMAT || s.version !== 1)
    throw new Error("Use a community member profile snapshot, version 1.");
  const source = record(s.source);
  keys(source, ["type", "name", "url"]);
  if (
    !["community-platform", "aisea", "malaysian-ai"].includes(
      source.type as string,
    )
  )
    throw new Error("Unsupported profile source.");
  const p = record(s.profile);
  keys(p, [...portableFields, "answers"]);
  if (!Object.keys(p).length)
    throw new Error("Choose at least one profile field.");
  const profile: PortableProfile = {};
  for (const field of portableFields)
    if (Object.hasOwn(p, field))
      profile[field] =
        field === "website" || field === "github"
          ? validLink(p[field])
          : text(
              p[field],
              field === "displayName" ? 80 : 2000,
              field === "displayName",
            );
  if (Object.hasOwn(p, "answers")) {
    if (Array.isArray(p.answers))
      for (const answer of p.answers)
        keys(record(answer), ["question", "value"]);
    profile.answers = validateProfile({
      ...emptyProfile(),
      displayName: "Validation",
      answers: p.answers,
    }).answers;
    if (
      new Set(profile.answers.map((a) => a.question)).size !==
      profile.answers.length
    )
      throw new Error("Duplicate profile question.");
    if (!profile.answers.length)
      throw new Error("Choose at least one answer, or omit answers.");
  }
  return {
    format: PORTABLE_FORMAT,
    version: 1,
    snapshotId: portableUuid(s.snapshotId),
    exportedAt: timestamp(s.exportedAt),
    source: {
      type: source.type as PortableSource["type"],
      name: text(source.name, 80, true),
      ...(source.url !== undefined
        ? {
            url: (() => {
              const url = validLink(source.url);
              if (!url) throw new Error("Source URL must use HTTPS.");
              return url;
            })(),
          }
        : {}),
    },
    profile,
  };
}
export function parseSnapshot(json: string): ProfileSnapshot {
  if (new TextEncoder().encode(json).length > MAX_SNAPSHOT_BYTES)
    throw new Error("Snapshot exceeds 32 KB.");
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    throw new Error("Provide a valid JSON snapshot.");
  }
  return validateSnapshot(value);
}
export function selectSnapshot(
  snapshot: ProfileSnapshot,
  fields: PortableField[],
  questions: string[],
): ProfileSnapshot {
  const profile: PortableProfile = {};
  for (const field of fields)
    if (Object.hasOwn(snapshot.profile, field))
      profile[field] = snapshot.profile[field];
  const answers = snapshot.profile.answers?.filter((a) =>
    questions.includes(a.question),
  );
  if (answers?.length) profile.answers = answers;
  return validateSnapshot({ ...snapshot, profile });
}
export function mergeSnapshot(
  current: ProfileInput | null,
  incoming: ProfileSnapshot,
  expectedRevision: number,
): ProfileInput {
  const snapshot = validateSnapshot(incoming),
    old = current ?? emptyProfile();
  if (old.revision !== revision(expectedRevision))
    throw new Error("Profile changed. Reload and review the import again.");
  if (!(snapshot.profile.displayName ?? old.displayName).trim())
    throw new Error(
      "Save a display name first, or select the snapshot's display name.",
    );
  const { answers, ...fields } = snapshot.profile;
  const mergedAnswers = [
    ...old.answers.filter(
      (a) => !answers?.some((n) => n.question === a.question),
    ),
    ...(answers ?? []),
  ];
  return validateProfile({
    ...old,
    ...fields,
    answers: mergedAnswers,
    published: false,
    publicFields: [],
  });
}
