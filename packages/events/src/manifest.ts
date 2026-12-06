import { defineModule } from "@openforum/core";
import { eventTemplateIds } from "./event-templates.ts";

export const eventsModule = defineModule({
  id: "events",
  title: "Events and participation",
  description: "Sessions, check-in, and confirmed contributions.",
  dependsOn: [],
  stage: "Event publishing, attendance, and Luma imports",
  settings: {
    keys: ["eventTemplates"],
    defaults: () => ({ eventTemplates: [...eventTemplateIds] }),
    validate(c) {
      const t = c.eventTemplates;
      if (t === undefined) return {};
      if (
        !Array.isArray(t) ||
        t.length > eventTemplateIds.length ||
        t.some((id) => !eventTemplateIds.includes(id)) ||
        new Set(t).size !== t.length
      )
        throw new Error("Choose supported event templates without duplicates.");
      return { eventTemplates: [...t] };
    },
  },
});

export const sessionsModule = defineModule({
  id: "sessions",
  title: "Linked sessions",
  description: "Connect preparation, build, demo, and follow-up sessions.",
  dependsOn: ["events"],
  stage: "Related sessions with separate access rules",
});
