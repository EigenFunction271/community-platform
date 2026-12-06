import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { supabasePlatform } from "../src/platform/supabase.ts";

type TestSession = { user: { id: string } } | null;
const mock = vi.hoisted(() => ({
  createClient: vi.fn(),
  initialize: vi.fn(),
  rpc: vi.fn(),
  unsubscribe: vi.fn(),
  handler: undefined as
    | ((event: string, session: TestSession) => void)
    | undefined,
}));
vi.mock("@supabase/supabase-js", () => ({ createClient: mock.createClient }));
function emit(event: string, id: string | null) {
  if (!mock.handler) throw new Error("Auth subscription was not registered.");
  mock.handler(event, id === null ? null : { user: { id } });
}
async function flush() {
  await Promise.resolve();
}
beforeEach(() => {
  vi.clearAllMocks();
  mock.handler = undefined;
  vi.stubGlobal("location", new URL("https://community.example.test/"));
  vi.stubGlobal("history", { state: null, replaceState: vi.fn() });
  mock.initialize.mockResolvedValue({ error: null });
  mock.rpc.mockResolvedValue({
    data: { signedIn: true, owner: false, initialized: true },
    error: null,
  });
  mock.createClient.mockReturnValue({
    auth: {
      initialize: mock.initialize,
      onAuthStateChange(handler: typeof mock.handler) {
        mock.handler = handler;
        return { data: { subscription: { unsubscribe: mock.unsubscribe } } };
      },
    },
    rpc: mock.rpc,
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("Supabase auth notifications", () => {
  it("keeps same-account refocus and token refresh from resetting unsaved work", async () => {
    const platform = supabasePlatform(
      "https://backend.example.test",
      "test-key",
    );
    const changed = vi.fn();
    const unsubscribe = platform.onAuthChange!(changed);
    emit("INITIAL_SESSION", "alice");
    emit("SIGNED_IN", "alice");
    emit("TOKEN_REFRESHED", "alice");
    emit("SIGNED_IN", "alice");
    await flush();
    expect(changed).not.toHaveBeenCalled();
    emit("SIGNED_IN", "bob");
    await flush();
    expect(changed).toHaveBeenCalledTimes(1);
    emit("SIGNED_IN", "bob");
    await flush();
    expect(changed).toHaveBeenCalledTimes(1);
    unsubscribe();
    expect(mock.unsubscribe).toHaveBeenCalledOnce();
  });
  it("notifies on the first sign-in, sign-out, and a later sign-in", async () => {
    const platform = supabasePlatform(
      "https://backend.example.test",
      "test-key",
    );
    const changed = vi.fn();
    platform.onAuthChange!(changed);
    emit("INITIAL_SESSION", null);
    await flush();
    expect(changed).not.toHaveBeenCalled();
    emit("SIGNED_IN", "alice");
    await flush();
    expect(changed).toHaveBeenCalledTimes(1);
    emit("SIGNED_OUT", null);
    await flush();
    expect(changed).toHaveBeenCalledTimes(2);
    emit("SIGNED_OUT", null);
    await flush();
    expect(changed).toHaveBeenCalledTimes(2);
    emit("SIGNED_IN", "alice");
    await flush();
    expect(changed).toHaveBeenCalledTimes(3);
  });
  it("clears callback errors on a same-account SIGNED_IN without a remount notification", async () => {
    vi.stubGlobal(
      "location",
      new URL("https://community.example.test/?code=expired"),
    );
    mock.initialize.mockResolvedValue({
      error: { message: "Expired test link" },
    });
    const platform = supabasePlatform(
      "https://backend.example.test",
      "test-key",
    );
    expect((await platform.access()).authError).toContain("Request a new link");
    const changed = vi.fn();
    platform.onAuthChange!(changed);
    emit("INITIAL_SESSION", "alice");
    emit("SIGNED_IN", "alice");
    await flush();
    expect((await platform.access()).authError).toBeUndefined();
    expect(changed).not.toHaveBeenCalled();
  });
});
