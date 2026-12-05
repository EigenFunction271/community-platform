import { useMemo, type ReactNode } from "react";
import { ClerkProvider, useAuth, useClerk } from "@clerk/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { ConvexReactClient, useConvex } from "convex/react";
import { api } from "../../convex/_generated/api";
import { validateConfig } from "../../shared/community.ts";
import type { Platform } from "./contracts.ts";
import { mergeFeaturePages } from "../../shared/features.ts";
import type { FunctionArgs } from "convex/server";
import type { Id } from "../../convex/_generated/dataModel";

export function ConvexRoot({
  url,
  publishableKey,
  children,
}: {
  url: string;
  publishableKey: string;
  children: ReactNode;
}) {
  const client = useMemo(() => new ConvexReactClient(url), [url]);
  return (
    <ClerkProvider publishableKey={publishableKey}>
      <ConvexProviderWithClerk client={client} useAuth={useAuth}>
        {children}
      </ConvexProviderWithClerk>
    </ClerkProvider>
  );
}
export function useConvexPlatform(): Platform {
  const client = useConvex();
  const clerk = useClerk();
  return useMemo(
    () =>
      ({
        preset: "convex-clerk",
        mode: "connected",
        access: () => client.query(api.community.access, {}),
        load: () => client.query(api.community.load, {}),
        save: (config, revision, publish) =>
          client.mutation(api.community.save, {
            config: {
              ...validateConfig(config, "convex-clerk"),
              preset: "convex-clerk",
            },
            revision,
            publish,
          }),
        bootstrap: async (secret) => {
          await client.action(api.bootstrap.owner, { secret });
        },
        signIn: async () => {
          await clerk.openSignIn();
        },
        signOut: async () => {
          await clerk.signOut();
        },
        features: async (query) =>
          mergeFeaturePages(
            await Promise.all(
              (
                [
                  "self",
                  "members",
                  "profiles",
                  "events",
                  "registrations",
                ] as const
              ).map((section) =>
                client.query(api.features.read, {
                  query: query as FunctionArgs<
                    typeof api.features.read
                  >["query"],
                  section,
                }),
              ),
            ),
          ),
        command: (command) =>
          client.mutation(api.features.command, {
            command: command as FunctionArgs<
              typeof api.features.command
            >["command"],
          }),
        previewCsv: (eventId, sourceEventId, csv, complete) =>
          client.mutation(api.luma.csv, {
            eventId: eventId as Id<"events">,
            sourceEventId,
            csv,
            complete,
          }),
        previewLumaApi: (eventId, sourceEventId) =>
          client.action(api.lumaApi.previewEvent, {
            eventId: eventId as Id<"events"> | null,
            sourceEventId,
          }),
        importProfile: (request) =>
          client.mutation(api.portable.importProfile, { request }),
        profileImports: () => client.query(api.portable.ownImports, {}),
        eventSpace: (eventId) =>
          client.query(api.eventSpace.context, {
            eventId: eventId as Id<"events">,
          }),
        eventNotes: (query) =>
          client.query(api.eventSpace.list, {
            query: query as FunctionArgs<typeof api.eventSpace.list>["query"],
          }),
        saveEventNote: (note) =>
          client.mutation(api.eventSpace.save, {
            note: note as FunctionArgs<typeof api.eventSpace.save>["note"],
          }),
        moderateEventNote: async (id, revision, hidden) => {
          await client.mutation(api.eventSpace.moderate, {
            id: id as Id<"eventNotes">,
            revision,
            hidden,
          });
        },
        removeEventNote: async (id, revision) => {
          await client.mutation(api.eventSpace.remove, {
            id: id as Id<"eventNotes">,
            revision,
          });
        },
        applyImport: (id) =>
          client.mutation(api.luma.apply, { id: id as Id<"lumaBatches"> }),
      }) satisfies Platform,
    [client, clerk],
  );
}
