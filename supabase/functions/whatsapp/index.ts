// WhatsApp Cloud API webhook. Linked members' text replies (usually to the weekly
// check-in template) become self-reported updates. "LINK CODE" links a number.
import { createClient } from "npm:@supabase/supabase-js@2.120.0";
import { parseChatCommand } from "@openforum/engagement";
import { readBody, RequestError, providerFetch } from "../_shared/webhook.ts";

const db = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  {
    global: { fetch: providerFetch },
    auth: { persistSession: false, autoRefreshToken: false },
  },
);
const env = (k: string) => Deno.env.get(k) ?? "";
const graph = `https://graph.facebook.com/${env("WHATSAPP_GRAPH_VERSION") || "v27.0"}/${env("WHATSAPP_PHONE_NUMBER_ID")}/messages`;
const appKey = crypto.subtle
  .importKey(
    "raw",
    new TextEncoder().encode(env("WHATSAPP_APP_SECRET")),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  )
  .catch(() => null);
const hex = (s: string) =>
  new Uint8Array((s.match(/.{2}/g) ?? []).map((b) => parseInt(b, 16)));
const reply = (to: string, body: string) =>
  providerFetch(graph, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env("WHATSAPP_ACCESS_TOKEN")}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to,
      type: "text",
      text: { body },
    }),
  });

Deno.serve(async (request: Request) => {
  const url = new URL(request.url);
  if (request.method === "GET") {
    const ok =
      env("WHATSAPP_VERIFY_TOKEN") &&
      url.searchParams.get("hub.mode") === "subscribe" &&
      url.searchParams.get("hub.verify_token") === env("WHATSAPP_VERIFY_TOKEN");
    return ok
      ? new Response(url.searchParams.get("hub.challenge") ?? "")
      : new Response("Forbidden", { status: 403 });
  }
  const signature = /^sha256=([0-9a-f]{64})$/i.exec(
    request.headers.get("x-hub-signature-256") ?? "",
  );
  let body: string;
  try {
    body = await readBody(request, 1_048_576);
  } catch (e) {
    return new Response("Request too large", {
      status: e instanceof RequestError ? e.status : 400,
    });
  }
  const key = await appKey;
  if (
    !key ||
    request.method !== "POST" ||
    !env("WHATSAPP_APP_SECRET") ||
    !signature ||
    !(await crypto.subtle.verify(
      "HMAC",
      key,
      hex(signature[1]),
      new TextEncoder().encode(body),
    ))
  )
    return new Response("Forbidden", { status: 403 });
  try {
    for (const entry of JSON.parse(body).entry ?? [])
      for (const change of entry.changes ?? []) {
        const value = change.value ?? {};
        if (value.metadata?.phone_number_id !== env("WHATSAPP_PHONE_NUMBER_ID"))
          continue;
        for (const m of value.messages ?? []) {
          if (m.type !== "text" || typeof m.text?.body !== "string") continue;
          if (
            typeof m.from !== "string" ||
            !/^\d{5,20}$/.test(m.from) ||
            typeof m.id !== "string" ||
            !m.id ||
            m.id.length > 200
          )
            return new Response("Invalid message", { status: 400 });
          const from = m.from;
          const command = parseChatCommand(m.text.body);
          if (command.type === "link") {
            const name =
              value.contacts?.find((c: { wa_id: string }) => c.wa_id === from)
                ?.profile?.name ?? from;
            const { data, error } = await db.rpc("community_chat_link", {
              p_source: "whatsapp",
              p_code: command.code,
              p_external_id: from,
              p_external_name: name,
            });
            if (error) throw error;
            await reply(
              from,
              data.linked
                ? `Linked to ${data.memberName}. You'll get a weekly check-in. Unlink any time on the community website.`
                : "That code is wrong or expired. Get a new one on the community website.",
            );
            continue;
          }
          const { data, error } = await db.rpc("community_chat_ingest", {
            p_source: "whatsapp",
            p_external_id: from,
            p_ref: String(m.id),
            p_body: command.text,
            p_self_report: true,
          });
          if (error) throw error;
          if (data.status === "recorded") await reply(from, "Thanks, noted.");
          else if (data.status === "dropped")
            await reply(
              from,
              "Link this number first: get a code on the community website, then send LINK CODE here.",
            );
        }
      }
  } catch (e) {
    if (e instanceof SyntaxError)
      return new Response("Invalid JSON", { status: 400 });
    console.error("WhatsApp processing failed.");
    return new Response("Retry later", { status: 503 });
  }
  return new Response("ok");
});
