import type { EventInput } from "./features.ts";
export const eventTemplateIds = [
  "build-demo",
  "paper-club",
  "creative-jam",
  "workshop",
  "hackathon",
  "social",
] as const;
export type EventTemplateId = (typeof eventTemplateIds)[number];
export const eventToolIds = ["projects", "readings", "feedback"] as const;
export type EventTool = (typeof eventToolIds)[number];
export type EventPlan = {
  template: EventTemplateId | "custom";
  topic: string;
  audience: string;
  prerequisites: string;
  participation: string;
  host: string;
  cohosts: string[];
  tools: EventTool[];
  relatedEventIds: string[];
};
export const eventTemplates: Record<
  EventTemplateId,
  {
    title: string;
    description: string;
    audience: string;
    prerequisites: string;
    participation: string;
    tools: EventTool[];
  }
> = {
  "build-demo": {
    title: "Build and demo",
    description: "Build alongside others, ask for help, and share progress.",
    audience: "Builders with a project or problem to explore.",
    prerequisites: "Bring a laptop and any setup your project needs.",
    participation:
      "Build together, help others, then give a short optional demo.",
    tools: ["projects", "feedback"],
  },
  "paper-club": {
    title: "Discussion and paper club",
    description: "Read, question, and discuss ideas together.",
    audience:
      "People interested in the selected topic. State the technical depth below.",
    prerequisites: "Read or skim the linked material before the session.",
    participation:
      "A short introduction, questions, discussion, and shared notes.",
    tools: ["readings", "feedback"],
  },
  "creative-jam": {
    title: "Creative jam",
    description: "Experiment with creative workflows and share what works.",
    audience:
      "Designers, writers, artists, musicians, filmmakers, and curious builders.",
    prerequisites: "Bring a work in progress or tools you want to try.",
    participation:
      "Work together, exchange techniques, and share optional demos.",
    tools: ["projects", "readings", "feedback"],
  },
  workshop: {
    title: "Hands-on workshop",
    description: "Follow guided exercises and leave with something useful.",
    audience: "State the intended background and experience for this workshop.",
    prerequisites: "List required tools, accounts, and preparation.",
    participation:
      "Guided exercises, time to practice, questions, and a useful output.",
    tools: ["readings", "projects", "feedback"],
  },
  hackathon: {
    title: "Hackathon and build programme",
    description: "Work on a problem through preparation, building, and demos.",
    audience: "Builders and domain experts interested in the stated problem.",
    prerequisites:
      "State application requirements, team arrangements, and required tools.",
    participation:
      "Preparation, mentor check-ins, working projects, and final demos.",
    tools: ["projects", "readings", "feedback"],
  },
  social: {
    title: "Social gathering and roundtable",
    description: "Meet people, exchange questions, and continue relationships.",
    audience: "Community members and guests interested in meeting each other.",
    prerequisites: "No project submission is required.",
    participation: "Conversation and introductions. Sharing work is optional.",
    tools: ["feedback"],
  },
};
export function emptyEventPlan(): EventPlan {
  return {
    template: "custom",
    topic: "",
    audience: "",
    prerequisites: "",
    participation: "",
    host: "",
    cohosts: [],
    tools: [],
    relatedEventIds: [],
  };
}
export function validateEventPlan(value: unknown): EventPlan {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Invalid event plan.");
  const p = value as Record<string, unknown>;
  const allowed = [
    "template",
    "topic",
    "audience",
    "prerequisites",
    "participation",
    "host",
    "cohosts",
    "tools",
    "relatedEventIds",
  ];
  if (Object.keys(p).some((k) => !allowed.includes(k)))
    throw new Error("Unknown event plan field.");
  if (
    p.template !== "custom" &&
    !eventTemplateIds.includes(p.template as EventTemplateId)
  )
    throw new Error("Choose a supported event template.");
  function text(key: string, max: number) {
    const value = p[key];
    if (typeof value !== "string" || value.length > max)
      throw new Error("An event plan field is missing or too long.");
    return value.trim();
  }
  function list(key: string, maxItems: number, maxLength: number) {
    const values = p[key];
    if (
      !Array.isArray(values) ||
      values.length > maxItems ||
      values.some(
        (v) => typeof v !== "string" || !v.trim() || v.length > maxLength,
      )
    )
      throw new Error(`Invalid ${key}.`);
    const result = (values as string[]).map((v) => v.trim());
    if (new Set(result).size !== result.length)
      throw new Error(`Duplicate ${key}.`);
    return result;
  }
  const tools = list("tools", 3, 20);
  if (tools.some((t) => !eventToolIds.includes(t as EventTool)))
    throw new Error("Unsupported event tool.");
  return {
    template: p.template as EventPlan["template"],
    topic: text("topic", 160),
    audience: text("audience", 500),
    prerequisites: text("prerequisites", 1000),
    participation: text("participation", 1000),
    host: text("host", 160),
    cohosts: list("cohosts", 8, 160),
    tools: tools as EventTool[],
    relatedEventIds: list("relatedEventIds", 12, 100),
  };
}
export function applyEventTemplate(
  event: EventInput,
  id: EventTemplateId,
  enabledModules: readonly string[],
): EventInput {
  const old = event.plan ?? emptyEventPlan(),
    template = eventTemplates[id];
  return {
    ...event,
    plan: {
      ...old,
      template: id,
      audience: old.audience || template.audience,
      prerequisites: old.prerequisites || template.prerequisites,
      participation: old.participation || template.participation,
      tools: template.tools.filter((tool) => enabledModules.includes(tool)),
    },
  };
}
export function checkEventPlanAccess(
  plan: EventPlan | undefined,
  previous: EventPlan | undefined,
  modules: readonly string[],
  enabledTemplates: readonly EventTemplateId[] = eventTemplateIds,
) {
  if (!plan) return;
  if (
    plan.template !== "custom" &&
    !enabledTemplates.includes(plan.template) &&
    plan.template !== previous?.template
  )
    throw new Error("That event template is disabled in community setup.");
  for (const tool of plan.tools)
    if (!modules.includes(tool) && !previous?.tools.includes(tool))
      throw new Error("Enable this event tool in community setup first.");
  if (
    plan.relatedEventIds.some(
      (id) => !previous?.relatedEventIds.includes(id),
    ) &&
    !modules.includes("sessions")
  )
    throw new Error("Enable linked sessions in community setup first.");
}
