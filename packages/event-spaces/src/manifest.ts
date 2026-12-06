import { defineModule } from "@openforum/core";

export const projectsModule = defineModule({
  id: "projects",
  title: "Projects",
  description: "Keep projects, demos, and requests for help with events.",
  dependsOn: ["profiles"],
  stage: "Event projects, demo links, and repository links",
});

export const readingsModule = defineModule({
  id: "readings",
  title: "Readings and shared notes",
  description:
    "Keep papers, exercises, links, and discussion questions with an event.",
  dependsOn: ["events"],
  stage: "Organizer-curated event resources",
});

export const feedbackModule = defineModule({
  id: "feedback",
  title: "Event feedback",
  description:
    "Keep feedback private, send it to organizers, or share it by choice.",
  dependsOn: ["events"],
  stage: "Member-controlled feedback audiences",
});
