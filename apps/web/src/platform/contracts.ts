import type {
  EventSpace,
  EventNoteInput,
  EventNote,
  EventNotePage,
  EventNoteQuery,
} from "@openforum/event-spaces";
import type {
  CommunityConfig,
  ProfileImportRequest,
  ProfileImportReceipt,
} from "@openforum/core";
import type {
  ImportPreview,
  ImportReceipt,
} from "@openforum/events/adapters/luma";
import type {
  EngagementCommand,
  EngagementState,
} from "@openforum/engagement";
import type {
  FeatureQuery,
  FeatureState,
  FeatureCommand,
  FeatureResult,
} from "./features.ts";

export type SiteState = {
  config: CommunityConfig;
  revision: number;
  published: boolean;
};
export type Access = {
  signedIn: boolean;
  owner: boolean;
  initialized: boolean;
  authError?: string;
};
export type Platform = {
  mode: "preview" | "connected";
  access(): Promise<Access>;
  load(): Promise<SiteState | null>;
  bootstrap(secret: string): Promise<void>;
  signIn(email?: string): Promise<string | void>;
  signOut(): Promise<void>;
  onAuthChange?(listener: () => void): () => void;
  features(query: FeatureQuery): Promise<FeatureState>;
  command(command: FeatureCommand): Promise<FeatureResult>;
  previewCsv(
    eventId: string,
    sourceEventId: string,
    csv: string,
    complete: boolean,
  ): Promise<ImportPreview>;
  previewLumaApi(
    eventId: string | null,
    sourceEventId: string,
  ): Promise<ImportPreview>;
  applyImport(id: string): Promise<ImportReceipt>;
  importProfile(request: ProfileImportRequest): Promise<ProfileImportReceipt>;
  profileImports(): Promise<ProfileImportReceipt[]>;
  eventSpace(eventId: string): Promise<EventSpace>;
  eventNotes(query: EventNoteQuery): Promise<EventNotePage>;
  saveEventNote(note: EventNoteInput): Promise<EventNote>;
  moderateEventNote(
    id: string,
    revision: number,
    hidden: boolean,
  ): Promise<void>;
  removeEventNote(id: string, revision: number): Promise<void>;
  engagement(): Promise<EngagementState>;
  engagementCommand(
    command: EngagementCommand,
  ): Promise<{ code?: string; stored?: number; dropped?: number }>;
  /** Owner actions that call providers: an LLM, or the WhatsApp Cloud API. */
  engagementAdmin(action: "summarize" | "send-checkin"): Promise<{ message: string }>;
};
