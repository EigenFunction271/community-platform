import { defineModule } from "@openforum/core";

export const engagementModule = defineModule({
  id: "engagement",
  title: "Engagement",
  description:
    "Members say what they are working on and find people working on similar things.",
  dependsOn: ["profiles"],
  stage: "Activity log with source and consent, plus a weekly digest page",
  activityTypes: ["engagement.working_on", "engagement.inferred"],
});

export const telegramModule = defineModule({
  id: "telegram",
  title: "Telegram",
  description:
    "A group bot reads messages from linked members and takes /working_on updates.",
  dependsOn: ["engagement"],
  stage: "Needs a bot token and a webhook",
});

export const discordModule = defineModule({
  id: "discord",
  title: "Discord",
  description: "Members post updates with the /working-on slash command.",
  dependsOn: ["engagement"],
  stage: "Needs a Discord application",
});

export const whatsappCheckinModule = defineModule({
  id: "whatsapp-checkin",
  title: "WhatsApp check-in",
  description:
    "Send linked members a weekly “what are you working on?” message. Replies become updates.",
  dependsOn: ["engagement"],
  stage: "Needs a WhatsApp Cloud API number and an approved template",
});

export const whatsappExportModule = defineModule({
  id: "whatsapp-export",
  title: "WhatsApp export import",
  description:
    "Import a group chat export. Only members who claimed their name are kept.",
  dependsOn: ["engagement"],
  stage: "Upload a .txt export from WhatsApp",
});

/** Chat sources a member links with a one-time code, and the module each needs. */
export const linkSources = {
  telegram: "telegram",
  discord: "discord",
  whatsapp: "whatsapp-checkin",
} as const;
export type LinkSource = keyof typeof linkSources;
