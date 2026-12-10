// Telegram webhook. Set it with setWebhook and a secret_token; turn the bot's privacy mode off
// so it sees allowed community groups. Unlinked senders are dropped by the database.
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
const token = Deno.env.get("TELEGRAM_BOT_TOKEN") ?? "";
const secret = new TextEncoder().encode(
  Deno.env.get("TELEGRAM_WEBHOOK_SECRET") ?? "",
);

function sameSecret(header: string | null) {
  const given = new TextEncoder().encode(header ?? "");
  if (!secret.length || given.length !== secret.length) return false;
  let diff = 0;
  for (let i = 0; i < given.length; i++) diff |= given[i] ^ secret[i];
  return diff === 0;
}
const reply = (chat_id: number, text: string) =>
  providerFetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id, text }),
  });

Deno.serve(async (request: Request) => {
  if (
    request.method !== "POST" ||
    !sameSecret(request.headers.get("x-telegram-bot-api-secret-token"))
  )
    return new Response("Forbidden", { status: 403 });
  try {
    const m = JSON.parse(await readBody(request)).message;
    if (typeof m?.text !== "string" || !m.from || m.from.is_bot)
      return new Response("ok");
    if (
      !Number.isSafeInteger(m.from.id) ||
      !Number.isSafeInteger(m.chat?.id) ||
      !Number.isSafeInteger(m.message_id)
    )
      return new Response("Invalid message", { status: 400 });
    const direct = m.chat.type === "private";
    const allowedChats = (Deno.env.get("TELEGRAM_CHAT_IDS") ?? "")
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean);
    if (!direct && !allowedChats.includes(String(m.chat.id)))
      return new Response("ok");
    const command = parseChatCommand(m.text);
    const user = String(m.from.id);
    const ingest = (body: string, selfReport: boolean) =>
      db.rpc("community_chat_ingest", {
        p_source: "telegram",
        p_external_id: user,
        p_ref: `${m.chat.id}:${m.message_id}`,
        p_body: body,
        p_self_report: selfReport,
      });
    if (command.type === "link") {
      if (!direct) {
        await reply(
          m.chat.id,
          "Send /link to me in a private chat, not in the group.",
        );
      } else {
        const name =
          [m.from.first_name, m.from.last_name].filter(Boolean).join(" ") ||
          m.from.username ||
          user;
        const { data, error } = await db.rpc("community_chat_link", {
          p_source: "telegram",
          p_code: command.code,
          p_external_id: user,
          p_external_name: name,
        });
        if (error) throw error;
        await reply(
          m.chat.id,
          data.linked
            ? `Linked to ${data.memberName}. Unlink any time from the community website.`
            : "That code is wrong or expired. Get a new one on the community website.",
        );
      }
    } else if (command.type === "working_on") {
      if (!command.text) {
        await reply(
          m.chat.id,
          "Tell me what you're working on, e.g. /working_on a Malay speech model",
        );
      } else {
        const { data, error } = await ingest(command.text, true);
        if (error) throw error;
        await reply(
          m.chat.id,
          data.status === "recorded"
            ? "Noted. Members can see it on the community website."
            : "Link your account first: get a code on the community website, then send /link CODE to me privately.",
        );
      }
    } else if (direct) {
      await reply(
        m.chat.id,
        "Commands: /link CODE (private chat only) and /working_on what you're working on.",
      );
    } else {
      const { error } = await ingest(command.text, false);
      if (error) throw error;
    }
  } catch (e) {
    if (e instanceof RequestError)
      return new Response(e.message, { status: e.status });
    if (e instanceof SyntaxError)
      return new Response("Invalid JSON", { status: 400 });
    console.error("Telegram processing failed.");
    return new Response("Retry later", { status: 503 });
  }
  // Temporary failures return 503 so Telegram retries. Stored messages are deduplicated.
  return new Response("ok");
});
