import { createClient } from "npm:@supabase/supabase-js@2.120.0";
import { fetchLumaSnapshot } from "@openforum/events/adapters/luma";

Deno.serve(async (request: Request) => {
  const allowed = Deno.env.get("COMMUNITY_ALLOWED_ORIGIN");
  const origin = request.headers.get("origin");
  const headers = {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    ...(origin && origin === allowed
      ? {
          "Access-Control-Allow-Origin": origin,
          Vary: "Origin",
          "Access-Control-Allow-Headers":
            "authorization, x-client-info, apikey, content-type",
          "Access-Control-Allow-Methods": "POST, OPTIONS",
        }
      : {}),
  };
  const respond = (data: unknown, status = 200) =>
    new Response(JSON.stringify(data), { status, headers });
  if (!allowed || origin !== allowed)
    return respond({ error: "Origin is not allowed." }, 403);
  if (request.method === "OPTIONS")
    return new Response(null, { status: 204, headers });
  if (request.method !== "POST") return respond({ error: "Use POST." }, 405);
  try {
    const authorization = request.headers.get("authorization");
    if (!authorization?.startsWith("Bearer "))
      return respond({ error: "Sign in first." }, 401);
    const url = Deno.env.get("SUPABASE_URL")!;
    const client = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false },
    });
    const {
      data: { user },
      error,
    } = await client.auth.getUser();
    if (error || !user) return respond({ error: "Sign in first." }, 401);
    const { data: ready, error: denied } = await client.rpc(
      "community_luma_ready",
    );
    if (denied || ready !== true)
      return respond(
        { error: "Owner access and the Events module are required." },
        403,
      );
    const body = await request.text();
    if (new TextEncoder().encode(body).length > 2000)
      return respond({ error: "Request too large." }, 413);
    const args = JSON.parse(body);
    const snapshot = await fetchLumaSnapshot(
      args.sourceEventId,
      Deno.env.get("LUMA_API_KEY") ?? "",
      Deno.env.get("LUMA_CALENDAR_ID") ?? "",
    );
    const server = createClient(
      url,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { persistSession: false } },
    );
    const { data, error: stageError } = await server.rpc(
      "community_luma_api_stage",
      {
        p_actor: user.id,
        p_event_id: args.eventId ?? null,
        p_snapshot: snapshot,
      },
    );
    if (stageError) throw new Error(stageError.message);
    return respond(data);
  } catch (e) {
    return respond(
      { error: e instanceof Error ? e.message : "Luma preview failed." },
      400,
    );
  }
});
