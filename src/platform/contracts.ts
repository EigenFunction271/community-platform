import type {
  EventSpace,
  EventNoteInput,
  EventNote,
  EventNotePage,
  EventNoteQuery,
} from "../../shared/event-space.ts";
import type {
  ProfileImportRequest,
  ProfileImportReceipt,
} from "../../shared/portable.ts";
import type { CommunityConfig, Preset } from "../../shared/community.ts";
import type {
  FeatureQuery,
  FeatureState,
  FeatureCommand,
  FeatureResult,
  ImportPreview,
  ImportReceipt,
} from "../../shared/features.ts";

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
  preset: Preset;
  mode: "preview" | "connected";
  access(): Promise<Access>;
  load(): Promise<SiteState | null>;
  save(
    config: CommunityConfig,
    revision: number,
    publish: boolean,
  ): Promise<SiteState>;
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
};
