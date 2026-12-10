// Discord interactions endpoint for /link and /working-on. Register the commands with
// `node scripts/discord-commands.ts`. Replies are ephemeral (only the member sees them).
import { createClient } from "npm:@supabase/supabase-js@2.120.0";
import { parseChatCommand } from "@openforum/engagement";
import { readBody, RequestError, providerFetch } from "../_shared/webhook.ts";
declare const EdgeRuntime: { waitUntil(work: Promise<unknown>): void };

const db = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  {
    global: { fetch: providerFetch },
    auth: { persistSession: false, autoRefreshToken: false },
  },
);
const hex = (s: string) =>
  new Uint8Array((s.match(/.{2}/g) ?? []).map((b) => parseInt(b, 16)));
const publicKey = crypto.subtle
  .importKey(
    "raw",
    hex(Deno.env.get("DISCORD_PUBLIC_KEY") ?? ""),
    { name: "Ed25519" },
    false,
    ["verify"],
  )
  .catch(() => null);
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
const say = (content: string) =>
  json({ type: 4, data: { content, flags: 64 } });

Deno.serve(async (request: Request) => {
  const signature = request.headers.get("x-signature-ed25519") ?? "";
  const timestamp = request.headers.get("x-signature-timestamp") ?? "";
  let body: string;
  try {
    body = await readBody(request);
  } catch (e) {
    return json(
      { error: "Request too large." },
      e instanceof RequestError ? e.status : 400,
    );
  }
  const key = await publicKey;
  if (!key) return json({ error: "Discord is not configured." }, 503);
  const valid =
    request.method === "POST" &&
    /^[0-9a-f]{128}$/i.test(signature) &&
    /^\d+$/.test(timestamp) &&
    Math.abs(Date.now() / 1000 - Number(timestamp)) <= 300 &&
    (await crypto.subtle
      .verify(
        "Ed25519",
        key,
        hex(signature),
        new TextEncoder().encode(timestamp + body),
      )
      .catch(() => false));
  if (!valid) return json({ error: "Invalid request signature." }, 401);
  let interaction: Record<string, any>;
  try {
    interaction = JSON.parse(body);
  } catch {
    return json({ error: "Invalid JSON." }, 400);
  }
  if (!interaction || typeof interaction !== "object")
    return json({ error: "Invalid interaction." }, 400);
  if (interaction.type === 1) return json({ type: 1 });
  if (interaction.type !== 2) return say("Unsupported interaction.");
  const user = interaction.member?.user ?? interaction.user;
  const option = String(interaction.data?.options?.[0]?.value ?? "");
  if (
    !user ||
    !/^\d{5,25}$/.test(user.id) ||
    !/^\d{5,25}$/.test(interaction.application_id) ||
    !interaction.token
  )
    return json({ error: "Invalid interaction." }, 400);
  async function execute(): Promise<string> {
    try {
      if (interaction.data?.name === "link") {
        const command = parseChatCommand(`/link ${option}`);
        if (command.type !== "link") return "That code does not look right.";
        const { data, error } = await db.rpc("community_chat_link", {
          p_source: "discord",
          p_code: command.code,
          p_external_id: String(user.id),
          p_external_name: user.global_name ?? user.username ?? String(user.id),
        });
        if (error) throw error;
        return data.linked
          ? `Linked to ${data.memberName}. Unlink any time from the community website.`
          : "That code is wrong or expired. Get a new one on the community website.";
      }
      if (interaction.data?.name === "working-on") {
        const { data, error } = await db.rpc("community_chat_ingest", {
          p_source: "discord",
          p_external_id: String(user.id),
          p_ref: String(interaction.id),
          p_body: option,
          p_self_report: true,
        });
        if (error) throw error;
        return data.status === "recorded"
          ? "Noted. Members can see it on the community website."
          : "Link your account first: get a code on the community website, then run /link.";
      }
      return "Unknown command.";
    } catch (e) {
      console.error("Discord processing failed.");
      return "Something went wrong. Try again later.";
    }
  }
  const complete = execute()
    .then(async (content) => {
      const result = await providerFetch(
        `https://discord.com/api/v10/webhooks/${interaction.application_id}/${encodeURIComponent(interaction.token)}/messages/@original`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ content }),
        },
      );
      if (!result.ok) console.error("Discord response update failed.");
    })
    .catch(() => console.error("Discord response update failed."));
  EdgeRuntime.waitUntil(complete);
  // Acknowledge before doing database work; Discord requires a response within 3 seconds.
  return json({ type: 5, data: { flags: 64 } });
});
