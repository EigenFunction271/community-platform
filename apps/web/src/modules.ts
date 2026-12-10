import * as core from "@openforum/core";
import {
  createRegistry,
  emailModule,
  profileExchangeModule,
  profilesModule,
  type CommunityConfig,
} from "@openforum/core";
import { eventsModule, sessionsModule } from "@openforum/events";
import {
  feedbackModule,
  projectsModule,
  readingsModule,
} from "@openforum/event-spaces";
import {
  discordModule,
  engagementModule,
  telegramModule,
  whatsappCheckinModule,
  whatsappExportModule,
} from "@openforum/engagement";

// Order is the display and storage order of module IDs.
export const registry = createRegistry([
  profilesModule,
  eventsModule,
  projectsModule,
  emailModule,
  profileExchangeModule,
  sessionsModule,
  readingsModule,
  feedbackModule,
  engagementModule,
  telegramModule,
  discordModule,
  whatsappCheckinModule,
  whatsappExportModule,
]);
export const { ids: moduleIds, modules } = registry;
export const defaultConfig = () => core.defaultConfig(registry);
export const validateConfig = (value: unknown) =>
  core.validateConfig(value, registry);
export const toggleModule = (
  config: CommunityConfig,
  id: string,
  enabled: boolean,
) => core.toggleModule(config, id, enabled, registry);
