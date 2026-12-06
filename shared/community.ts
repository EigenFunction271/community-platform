import { eventTemplateIds, type EventTemplateId } from "./event-templates.ts";
import { appearanceIds, type AppearanceId } from "./appearance.ts";
export const presets = ["supabase", "convex-clerk"] as const;
export type Preset = (typeof presets)[number];
export const moduleIds = [
  "profiles",
  "events",
  "projects",
  "email",
  "profile-exchange",
  "sessions",
  "readings",
  "feedback",
] as const;
export type ModuleId = (typeof moduleIds)[number];
export type CommunityConfig = {
  version: 1;
  appearance?: AppearanceId;
  eventTemplates?: EventTemplateId[];
  preset: Preset;
  template: "meetup-show-and-tell" | "build-group";
  name: string;
  description: string;
  language: string;
  timezone: string;
  accent: string;
  membership: "open" | "approval" | "invite";
  profileQuestions: string[];
  modules: ModuleId[];
};
export const modules: Record<
  ModuleId,
  { title: string; description: string; dependsOn: ModuleId[]; stage: string }
> = {
  profiles: {
    title: "Member profiles",
    description: "Community questions and member-controlled public pages.",
    dependsOn: [],
    stage: "Private drafts and selected public fields",
  },
  events: {
    title: "Events and participation",
    description: "Sessions, check-in, and confirmed contributions.",
    dependsOn: [],
    stage: "Event publishing, attendance, and Luma imports",
  },
  projects: {
    title: "Projects",
    description: "Keep projects, demos, and requests for help with events.",
    dependsOn: ["profiles"],
    stage: "Event projects, demo links, and repository links",
  },
  email: {
    title: "Community email",
    description: "Reviewed invitations and list preferences.",
    dependsOn: [],
    stage: "Delivery is not connected",
  },
  sessions: {
    title: "Linked sessions",
    description: "Connect preparation, build, demo, and follow-up sessions.",
    dependsOn: ["events"],
    stage: "Related sessions with separate access rules",
  },
  readings: {
    title: "Readings and shared notes",
    description:
      "Keep papers, exercises, links, and discussion questions with an event.",
    dependsOn: ["events"],
    stage: "Organizer-curated event resources",
  },
  feedback: {
    title: "Event feedback",
    description:
      "Keep feedback private, send it to organizers, or share it by choice.",
    dependsOn: ["events"],
    stage: "Member-controlled feedback audiences",
  },
  "profile-exchange": {
    title: "Profile exchange",
    description: "Member-selected profile snapshots between communities.",
    dependsOn: ["profiles"],
    stage: "Selected-field JSON export and private snapshot import",
  },
};
export const templates: Record<
  CommunityConfig["template"],
  {
    title: string;
    description: string;
    modules: ModuleId[];
    questions: string[];
  }
> = {
  "meetup-show-and-tell": {
    title: "Meetup and Show & Tell",
    description:
      "Meet regularly. Share what you made. Keep a record of the work.",
    modules: ["profiles", "events", "projects"],
    questions: [
      "What are you working on?",
      "What can you help with?",
      "What help do you need?",
    ],
  },
  "build-group": {
    title: "Build group",
    description:
      "Work on projects together. Find collaborators and share progress.",
    modules: ["profiles", "events", "projects"],
    questions: [
      "What is your current project?",
      "How would you like to contribute?",
      "What help do you need?",
    ],
  },
};
export function defaultConfig(preset: Preset = "supabase"): CommunityConfig {
  return {
    version: 1,
    appearance: "highlands",
    eventTemplates: [...eventTemplateIds],
    preset,
    template: "meetup-show-and-tell",
    name: "Our builder community",
    description:
      "A local place to make useful things, share work, and help each other.",
    language: "en",
    timezone: "Asia/Kuala_Lumpur",
    accent: "#17614a",
    membership: "open",
    profileQuestions: [...templates["meetup-show-and-tell"].questions],
    modules: [...templates["meetup-show-and-tell"].modules],
  };
}
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Expected a settings object.");
  return value as Record<string, unknown>;
}
export function validateConfig(
  value: unknown,
  preset?: Preset,
): CommunityConfig {
  const c = object(value);
  const keys = [
    "version",
    "preset",
    "template",
    "name",
    "description",
    "language",
    "timezone",
    "accent",
    "membership",
    "profileQuestions",
    "modules",
    "eventTemplates",
    "appearance",
  ];
  if (Object.keys(c).some((key) => !keys.includes(key)))
    throw new Error("Unknown settings field.");
  if (
    c.version !== 1 ||
    !presets.includes(c.preset as Preset) ||
    (preset && c.preset !== preset)
  )
    throw new Error("The backend preset does not match this installation.");
  if (!Object.hasOwn(templates, c.template as string))
    throw new Error("Choose a supported template.");
  if (
    c.appearance !== undefined &&
    !appearanceIds.includes(c.appearance as AppearanceId)
  )
    throw new Error("Choose a supported visual style.");
  for (const [key, max] of [
    ["name", 80],
    ["description", 1000],
    ["language", 35],
    ["timezone", 80],
  ] as const) {
    if (typeof c[key] !== "string" || !c[key].trim() || c[key].length > max)
      throw new Error(`Provide a valid ${key}.`);
  }
  try {
    new Intl.DateTimeFormat(c.language as string, {
      timeZone: c.timezone as string,
    }).format(0);
  } catch {
    throw new Error("Choose a valid language and time zone.");
  }
  if (typeof c.accent !== "string" || !/^#[0-9a-f]{6}$/i.test(c.accent))
    throw new Error("Choose a six-digit colour.");
  if (!["open", "approval", "invite"].includes(c.membership as string))
    throw new Error("Choose a membership rule.");
  if (
    !Array.isArray(c.profileQuestions) ||
    c.profileQuestions.length > 12 ||
    c.profileQuestions.some(
      (q) => typeof q !== "string" || !q.trim() || q.length > 160,
    )
  )
    throw new Error("Use up to 12 profile questions of 160 characters each.");
  if (
    !Array.isArray(c.modules) ||
    c.modules.length > moduleIds.length ||
    c.modules.some((id) => !moduleIds.includes(id)) ||
    new Set(c.modules).size !== c.modules.length
  )
    throw new Error("Choose valid modules without duplicates.");
  if (
    c.eventTemplates !== undefined &&
    (!Array.isArray(c.eventTemplates) ||
      c.eventTemplates.length > eventTemplateIds.length ||
      c.eventTemplates.some((id) => !eventTemplateIds.includes(id)) ||
      new Set(c.eventTemplates).size !== c.eventTemplates.length)
  )
    throw new Error("Choose supported event templates without duplicates.");
  for (const id of c.modules as ModuleId[])
    for (const dependency of modules[id].dependsOn) {
      if (!c.modules.includes(dependency))
        throw new Error(
          `${modules[id].title} needs ${modules[dependency].title}.`,
        );
    }
  return {
    ...c,
    name: (c.name as string).trim(),
    description: (c.description as string).trim(),
    profileQuestions: c.profileQuestions.map((q) => (q as string).trim()),
    modules: [...c.modules],
    ...(c.eventTemplates !== undefined
      ? { eventTemplates: [...(c.eventTemplates as EventTemplateId[])] }
      : {}),
  } as CommunityConfig;
}
export function selectTemplate(
  c: CommunityConfig,
  id: CommunityConfig["template"],
): CommunityConfig {
  return {
    ...c,
    template: id,
    modules: [...templates[id].modules],
    profileQuestions: [...templates[id].questions],
  };
}
export function toggleModule(
  c: CommunityConfig,
  id: ModuleId,
  enabled: boolean,
): CommunityConfig {
  const next = new Set(c.modules);
  if (enabled) {
    next.add(id);
    for (const dep of modules[id].dependsOn) next.add(dep);
  } else {
    next.delete(id);
    for (const child of moduleIds)
      if (modules[child].dependsOn.includes(id)) next.delete(child);
  }
  return { ...c, modules: moduleIds.filter((id) => next.has(id)) };
}
export function requireModule(c: CommunityConfig, id: ModuleId) {
  if (!c.modules.includes(id)) throw new Error("This module is disabled.");
}
