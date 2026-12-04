import { useMemo, type ReactNode } from "react";
import { ClerkProvider, useAuth, useClerk } from "@clerk/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { ConvexReactClient, useConvex } from "convex/react";
import { api } from "../../convex/_generated/api";
import { validateConfig } from "../../shared/community.ts";
import type { Platform } from "./contracts.ts";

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
      }) satisfies Platform,
    [client, clerk],
  );
}
