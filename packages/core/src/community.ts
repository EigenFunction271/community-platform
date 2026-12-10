import type { ModuleRegistry } from "./modules.ts";
export const presets = ["supabase"] as const;
export type Preset = (typeof presets)[number];
export type CommunityConfig = {
  version: 1;
  // ponytail: owned and validated by the @openforum/events manifest; typed
  // here until community config is split per module.
  eventTemplates?: string[];
  preset: Preset;
  template: "meetup-show-and-tell" | "build-group";
  name: string;
  description: string;
  language: string;
  timezone: string;
  accent: string;
  membership: "open" | "approval" | "invite";
  profileQuestions: string[];
  modules: string[];
};
/** Config fields owned by core. Module manifests may add more. */
export const configFields = [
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
] as const;
export const templates: Record<
  CommunityConfig["template"],
  {
    title: string;
    description: string;
    modules: string[];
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
export function defaultConfig(registry: ModuleRegistry): CommunityConfig {
  return {
    ...Object.assign(
      {},
      ...registry.manifests.map((m) => m.settings?.defaults?.() ?? {}),
    ),
    version: 1,
    preset: "supabase",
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
  registry: ModuleRegistry,
): CommunityConfig {
  // ponytail: the landing page and its cover styles were removed; settings saved
  // before then still carry `appearance`, so drop it instead of rejecting them.
  const { appearance: _, ...c } = object(value);
  const keys: string[] = [
    ...configFields,
    ...registry.manifests.flatMap((m) => m.settings?.keys ?? []),
  ];
  if (Object.keys(c).some((key) => !keys.includes(key)))
    throw new Error("Unknown settings field.");
  if (c.version !== 1 || !presets.includes(c.preset as Preset))
    throw new Error("The backend preset does not match this installation.");
  if (!Object.hasOwn(templates, c.template as string))
    throw new Error("Choose a supported template.");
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
  const { ids, modules } = registry;
  if (
    !Array.isArray(c.modules) ||
    c.modules.length > ids.length ||
    c.modules.some((id) => !ids.includes(id)) ||
    new Set(c.modules).size !== c.modules.length
  )
    throw new Error("Choose valid modules without duplicates.");
  const settings = registry.manifests.map(
    (m) => m.settings?.validate?.(c) ?? {},
  );
  for (const id of c.modules as string[])
    for (const dependency of modules[id].dependsOn) {
      if (!c.modules.includes(dependency))
        throw new Error(
          `${modules[id].title} needs ${modules[dependency].title}.`,
        );
    }
  return Object.assign(
    {
      ...c,
      name: (c.name as string).trim(),
      description: (c.description as string).trim(),
      profileQuestions: c.profileQuestions.map((q) => (q as string).trim()),
      modules: [...c.modules],
    },
    ...settings,
  ) as CommunityConfig;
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
  id: string,
  enabled: boolean,
  { ids, modules }: ModuleRegistry,
): CommunityConfig {
  if (!modules[id]) throw new Error("Choose a supported module.");
  const next = new Set(c.modules);
  if (enabled) {
    const add = (module: string) => {
      if (next.has(module)) return;
      next.add(module);
      for (const dependency of modules[module].dependsOn) add(dependency);
    };
    // Walk dependencies even when this module was already enabled.
    next.delete(id);
    add(id);
  } else {
    next.delete(id);
    let changed = true;
    while (changed) {
      changed = false;
      for (const child of ids)
        if (
          next.has(child) &&
          modules[child].dependsOn.some((dep) => !next.has(dep))
        ) {
          next.delete(child);
          changed = true;
        }
    }
  }
  return { ...c, modules: ids.filter((id) => next.has(id)) };
}
export function requireModule(c: CommunityConfig, id: string) {
  if (!c.modules.includes(id)) throw new Error("This module is disabled.");
}
