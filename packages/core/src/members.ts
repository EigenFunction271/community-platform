import { record, revision, text, validLink } from "./validation.ts";
export type Member = {
  id: string;
  displayName: string;
  status: "active" | "pending" | "declined";
};
export type MemberSummary = Member & { email: string };
export type ProfileInput = {
  displayName: string;
  bio: string;
  website: string;
  github: string;
  answers: { question: string; value: string }[];
  publicFields: ("bio" | "links" | "attendance")[];
  published: boolean;
  revision: number;
};
export type Profile = ProfileInput & { id: string };
export type PublicProfile = {
  id: string;
  displayName: string;
  bio: string;
  website: string;
  github: string;
  attendance: { eventId: string; title: string }[];
};
export function emptyProfile(): ProfileInput {
  return {
    displayName: "",
    bio: "",
    website: "",
    github: "",
    answers: [],
    publicFields: [],
    published: false,
    revision: 0,
  };
}
export function validateProfile(value: unknown): ProfileInput {
  const p = record(value);
  if (
    Object.keys(p).some(
      (k) =>
        ![
          "displayName",
          "bio",
          "website",
          "github",
          "answers",
          "publicFields",
          "published",
          "revision",
        ].includes(k),
    )
  )
    throw new Error("Unknown profile field.");
  if (!Array.isArray(p.answers) || p.answers.length > 12)
    throw new Error("Use up to 12 answers.");
  if (
    new Set(p.answers.map((a) => record(a).question)).size !== p.answers.length
  )
    throw new Error("Duplicate profile question.");
  if (
    !Array.isArray(p.publicFields) ||
    p.publicFields.length > 3 ||
    new Set(p.publicFields).size !== p.publicFields.length ||
    p.publicFields.some((f) => !["bio", "links", "attendance"].includes(f))
  )
    throw new Error("Invalid public profile fields.");
  if (typeof p.published !== "boolean")
    throw new Error("Choose profile visibility.");
  return {
    displayName: text(p.displayName, 80, true),
    bio: text(p.bio, 2000),
    website: validLink(p.website),
    github: validLink(p.github),
    answers: p.answers.map((a) => {
      const entry = record(a);
      return {
        question: text(entry.question, 160, true),
        value: text(entry.value, 1000),
      };
    }),
    publicFields: [...p.publicFields],
    published: p.published,
    revision: revision(p.revision),
  } as ProfileInput;
}
