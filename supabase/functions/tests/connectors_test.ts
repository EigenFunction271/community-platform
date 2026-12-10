// Synthetic provider payloads only. Every network request is mocked; no messages are sent.
const assert = (ok: unknown, message = "Assertion failed") => {
  if (!ok) throw new Error(message);
};
type Handler = (request: Request) => Response | Promise<Response>;
const handlers: Handler[] = [];
const background: Promise<unknown>[] = [];
const calls: { name: string; body: Record<string, unknown> }[] = [];
let failure = "";
let groups: unknown[] = [];
let claimed = true;
let userAllowed = true;
let ready = true;
const appSecret = "synthetic-whatsapp-app-secret";
const keys = (await crypto.subtle.generateKey("Ed25519", true, [
  "sign",
  "verify",
])) as CryptoKeyPair;
const hex = (value: ArrayBuffer) =>
  [...new Uint8Array(value)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
for (const [key, value] of Object.entries({
  SUPABASE_URL: "https://database.example.test",
  SUPABASE_SERVICE_ROLE_KEY: "synthetic-service-role",
  SUPABASE_ANON_KEY: "synthetic-anon-key",
  TELEGRAM_BOT_TOKEN: "synthetic-token",
  TELEGRAM_WEBHOOK_SECRET: "synthetic-secret",
  TELEGRAM_CHAT_IDS: "-100123",
  DISCORD_PUBLIC_KEY: hex(await crypto.subtle.exportKey("raw", keys.publicKey)),
  WHATSAPP_APP_SECRET: appSecret,
  WHATSAPP_PHONE_NUMBER_ID: "100123",
  WHATSAPP_ACCESS_TOKEN: "synthetic-token",
  WHATSAPP_CHECKIN_TEMPLATE: "weekly_checkin",
  WHATSAPP_VERIFY_TOKEN: "synthetic-verify",
  COMMUNITY_ALLOWED_ORIGIN: "https://community.example.test",
  ENGAGEMENT_LLM_API_KEY: "synthetic-key",
}))
  Deno.env.set(key, value);
const response = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json" },
  });
const actualFetch = globalThis.fetch;
globalThis.fetch = (async (
  input: string | URL | Request,
  init?: RequestInit,
) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  const body = JSON.parse(String(init?.body ?? "{}"));
  if (url.hostname === "database.example.test") {
    if (url.pathname.includes("/auth/"))
      return userAllowed
        ? response({ id: "owner", email_confirmed_at: "2026-12-10T00:00:00Z" })
        : response({ message: "Invalid token" }, 401);
    const name = url.pathname.split("/").at(-1)!;
    calls.push({ name, body });
    if (name === failure)
      return response({ message: "Temporary test failure" }, 503);
    if (name === "community_engagement_ready") return response(ready);
    if (name === "community_engagement_inbox") return response(groups);
    if (name === "community_engagement_infer") return response(1);
    if (name === "community_whatsapp_recipients")
      return response(["60123456789"]);
    if (name === "community_whatsapp_claim") return response(claimed);
    if (name === "community_chat_link")
      return response({ linked: true, memberName: "Test builder" });
    return response({ status: "recorded" });
  }
  calls.push({ name: url.hostname, body });
  if (url.hostname === "api.anthropic.com")
    return response({
      content: [
        { type: "text", text: '{"lines":["Synthetic project update"]}' },
      ],
    });
  if (
    ["api.telegram.org", "graph.facebook.com", "discord.com"].includes(
      url.hostname,
    )
  )
    return response({ ok: true });
  throw new Error("Unexpected network destination in connector test");
}) as typeof fetch;
const originalServe = Deno.serve;
Deno.serve = ((handler: Handler) => {
  handlers.push(handler);
  return {};
}) as typeof Deno.serve;
Object.defineProperty(globalThis, "EdgeRuntime", {
  value: { waitUntil: (work: Promise<unknown>) => background.push(work) },
  configurable: true,
});
await import("../telegram/index.ts");
await import("../discord/index.ts");
await import("../whatsapp/index.ts");
await import("../engagement-admin/index.ts");
Deno.serve = originalServe;
const [telegram, discord, whatsapp, admin] = handlers;
const reset = () => {
  calls.length = 0;
  failure = "";
  groups = [];
  claimed = true;
  userAllowed = true;
  ready = true;
};
const tg = (chat: number, text = "/working_on a synthetic project") =>
  new Request("https://functions.example.test/telegram", {
    method: "POST",
    headers: { "x-telegram-bot-api-secret-token": "synthetic-secret" },
    body: JSON.stringify({
      message: {
        message_id: 7,
        from: { id: 12345 },
        chat: { id: chat, type: chat > 0 ? "private" : "supergroup" },
        text,
      },
    }),
  });
const wa = async (phone = "100123") => {
  const body = JSON.stringify({
    entry: [
      {
        changes: [
          {
            value: {
              metadata: { phone_number_id: phone },
              messages: [
                {
                  id: "wamid.synthetic",
                  from: "60123456789",
                  type: "text",
                  text: { body: "a synthetic project" },
                },
              ],
            },
          },
        ],
      },
    ],
  });
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(appSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return new Request("https://functions.example.test/whatsapp", {
    method: "POST",
    body,
    headers: {
      "x-hub-signature-256":
        "sha256=" +
        hex(
          await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body)),
        ),
    },
  });
};
const dc = async (value: unknown, stale = false) => {
  const body = JSON.stringify(value);
  const timestamp = String(Math.floor(Date.now() / 1000) - (stale ? 600 : 0));
  return new Request("https://functions.example.test/discord", {
    method: "POST",
    body,
    headers: {
      "x-signature-timestamp": timestamp,
      "x-signature-ed25519": hex(
        await crypto.subtle.sign(
          "Ed25519",
          keys.privateKey,
          new TextEncoder().encode(timestamp + body),
        ),
      ),
    },
  });
};
const adm = (action = "summarize", origin = "https://community.example.test") =>
  new Request("https://functions.example.test/engagement-admin", {
    method: "POST",
    body: JSON.stringify({ action }),
    headers: { origin, authorization: "Bearer synthetic-user-token" },
  });
Deno.test(
  "Telegram rejects wrong secrets without a database call",
  async () => {
    reset();
    const r = tg(12345);
    r.headers.set("x-telegram-bot-api-secret-token", "wrong");
    assert((await telegram(r)).status === 403);
    assert(calls.length === 0);
  },
);
Deno.test(
  "Telegram ignores groups outside the configured community",
  async () => {
    reset();
    assert((await telegram(tg(-999))).status === 200);
    assert(calls.length === 0);
    await telegram(tg(-100123));
    assert(calls.some((c) => c.name === "community_chat_ingest"));
  },
);
Deno.test("Telegram never redeems a link code in a group", async () => {
  reset();
  await telegram(tg(-100123, "/link ABCDEF1234"));
  assert(!calls.some((c) => c.name === "community_chat_link"));
});
Deno.test(
  "Telegram returns a retryable error for database failure",
  async () => {
    reset();
    failure = "community_chat_ingest";
    assert((await telegram(tg(12345))).status === 503);
  },
);
Deno.test("Telegram caps bodies even without Content-Length", async () => {
  reset();
  const r = tg(12345);
  assert(
    (
      await telegram(
        new Request(r.url, {
          method: "POST",
          headers: r.headers,
          body: "x".repeat(131073),
        }),
      )
    ).status === 413,
  );
  assert(calls.length === 0);
});
Deno.test("WhatsApp rejects invalid signatures", async () => {
  reset();
  const r = await wa();
  r.headers.set("x-hub-signature-256", "sha256=" + "0".repeat(64));
  assert((await whatsapp(r)).status === 403);
  assert(calls.length === 0);
});
Deno.test(
  "WhatsApp ignores another phone number on the same Meta app",
  async () => {
    reset();
    await whatsapp(await wa("other-number"));
    assert(calls.length === 0);
    await whatsapp(await wa());
    assert(calls.some((c) => c.name === "community_chat_ingest"));
  },
);
Deno.test(
  "WhatsApp returns a retryable error for database failure",
  async () => {
    reset();
    failure = "community_chat_ingest";
    assert((await whatsapp(await wa())).status === 503);
  },
);
Deno.test(
  "Discord verifies signed PING and rejects stale or tampered payloads",
  async () => {
    reset();
    assert((await (await discord(await dc({ type: 1 }))).json()).type === 1);
    assert((await discord(await dc({ type: 1 }, true))).status === 401);
    const r = await dc({ type: 1 });
    r.headers.set("x-signature-ed25519", "0".repeat(128));
    assert((await discord(r)).status === 401);
  },
);
Deno.test(
  "Discord defers privately before database processing and edits that reply",
  async () => {
    reset();
    const r = await discord(
      await dc({
        type: 2,
        id: "1000001",
        application_id: "1000002",
        token: "synthetic-interaction-token",
        user: { id: "1000003" },
        data: { name: "working-on", options: [{ value: "Synthetic project" }] },
      }),
    );
    const result = await r.json();
    assert(result.type === 5 && result.data.flags === 64);
    await Promise.all(background.splice(0));
    assert(
      calls.some(
        (c) => c.name === "community_chat_ingest" && c.body.p_ref === "1000001",
      ),
    );
    assert(calls.some((c) => c.name === "discord.com"));
  },
);
Deno.test(
  "Admin requires allowed origin, user, and current owner permission",
  async () => {
    reset();
    assert(
      (await admin(adm("summarize", "https://other.example.test"))).status ===
        403,
    );
    userAllowed = false;
    assert((await admin(adm())).status === 401);
    userAllowed = true;
    ready = false;
    assert((await admin(adm())).status === 403);
    assert(!calls.some((c) => c.name === "community_engagement_inbox"));
  },
);
Deno.test(
  "Admin summarises bounded groups and records through the guarded RPC",
  async () => {
    reset();
    groups = Array.from({ length: 5 }, (_, i) => ({
      memberId: "synthetic-member",
      source: "telegram",
      ids: [i + 1],
      messages: ["Synthetic chat"],
    }));
    assert((await admin(adm())).status === 200);
    assert(calls.filter((c) => c.name === "api.anthropic.com").length === 3);
    assert(
      calls.filter((c) => c.name === "community_engagement_infer").length === 3,
    );
  },
);
Deno.test(
  "Admin does not send a check-in if the weekly claim is already held",
  async () => {
    reset();
    claimed = false;
    assert((await admin(adm("send-checkin"))).status === 200);
    assert(!calls.some((c) => c.name === "graph.facebook.com"));
    claimed = true;
    await admin(adm("send-checkin"));
    assert(calls.filter((c) => c.name === "graph.facebook.com").length === 1);
  },
);
// Keep the test process isolated. Deno exits after this module's tests finish.
void actualFetch;
