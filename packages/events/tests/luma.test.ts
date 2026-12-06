import { describe, it, expect } from "vitest";
import { validateProfile } from "@openforum/core";
import {
  csvSnapshot,
  fetchLumaSnapshot,
  parseCsv,
} from "../src/adapters/luma/index.ts";
import { validateEvent, emptyEvent } from "../src/index.ts";
describe("Luma import boundary", () => {
  it("parses quoted fields, stable IDs, and distinct source check-in", () => {
    const s = csvSnapshot(
      'guest_id,name,email,status,checked_in\r\ng-1,"Builder, one",ONE@example.test,approved,false\r\ng-2,"Two ""quotes""",,waitlist,2026-12-04',
      "evt-example",
      false,
    );
    expect(s.guests[0]).toMatchObject({
      sourceGuestId: "g-1",
      name: "Builder, one",
      email: "one@example.test",
      sourceCheckedIn: false,
    });
    expect(s.guests[1].sourceCheckedIn).toBe(true);
    expect(parseCsv('a,b\n"line\none",two')).toEqual([
      ["a", "b"],
      ["line\none", "two"],
    ]);
  });
  it("rejects ambiguous identities, duplicate IDs, malformed CSV, and excessive rows", () => {
    expect(() =>
      csvSnapshot("name,email\nA,a@example.test", "evt-x", true),
    ).toThrow("guest_id");
    expect(() => csvSnapshot("guest_id,name\nx,A\nx,B", "evt-x", true)).toThrow(
      "Duplicate",
    );
    expect(() =>
      csvSnapshot("guest_id,name,checked_in\nx,A,banana", "evt-x", false),
    ).toThrow("boolean or a date");
    expect(() => parseCsv('a,b\n"bad')).toThrow("unclosed");
    expect(() => parseCsv('a,b\n"x"text,y')).toThrow("Unexpected");
    expect(() =>
      csvSnapshot(
        "guest_id,name\n" +
          Array.from({ length: 201 }, (_, i) => `${i},Name`).join("\n"),
        "evt-x",
        true,
      ),
    ).toThrow("Too many");
  });
  it("fetches only a managed event, follows all pages, and excludes sensitive answers", async () => {
    const urls: string[] = [];
    const fetcher: typeof fetch = async (input, init) => {
      const u = new URL(String(input));
      urls.push(u.pathname + u.search);
      expect(init?.redirect).toBe("error");
      expect(new Headers(init?.headers).get("x-luma-calendar-id")).toBe(
        "cal-test",
      );
      const body = u.pathname.endsWith("get-self")
        ? { calendar: { id: "cal-test" } }
        : u.pathname.endsWith("events/get")
          ? {
              id: "evt-test",
              calendar_id: "cal-test",
              access: "manage",
              name: "Test session",
              url: "https://luma.com/test-session",
              description_md: "Public description",
              start_at: "2026-12-10T10:00:00Z",
              end_at: "2026-12-10T12:00:00Z",
              timezone: "Asia/Kuala_Lumpur",
            }
          : u.searchParams.has("pagination_cursor")
            ? { entries: [], has_more: false }
            : {
                entries: [
                  {
                    id: "guest-1",
                    user_email: "one@example.test",
                    user_name: "One",
                    approval_status: "approved",
                    event_tickets: [{ checked_in_at: "2026-12-10T10:10:00Z" }],
                    phone_number: "private",
                    registration_answers: [{ value: "private answer" }],
                  },
                ],
                has_more: true,
                next_cursor: "page-2",
              };
      return Response.json(body);
    };
    const s = await fetchLumaSnapshot(
      "evt-test",
      "fake-test-key",
      "cal-test",
      fetcher,
    );
    expect(s.complete).toBe(true);
    expect(s.guests).toHaveLength(1);
    expect(s.guests[0].sourceCheckedIn).toBe(true);
    expect(JSON.stringify(s)).not.toContain("private answer");
    expect(JSON.stringify(s)).not.toContain("phone_number");
    expect(s.event?.published).toBe(false);
    expect(s.event?.registrationUrl).toBe("https://luma.com/test-session");
    expect(urls).toContain(
      "/v1/events/guests/list?event_id=evt-test&pagination_limit=100&pagination_cursor=page-2",
    );
  });
  it("fails closed on calendar mismatch, an incomplete page, and repeated cursors", async () => {
    await expect(
      fetchLumaSnapshot("evt-test", "test", "cal-test", async () =>
        Response.json({ calendar: { id: "cal-other" } }),
      ),
    ).rejects.toThrow("calendar");
    const fetcher: typeof fetch = async (input) => {
      const u = new URL(String(input));
      if (u.pathname.endsWith("get-self"))
        return Response.json({ calendar: { id: "cal-test" } });
      if (u.pathname.endsWith("events/get"))
        return Response.json({
          id: "evt-test",
          calendar_id: "cal-test",
          access: "manage",
        });
      return Response.json({
        entries: [],
        has_more: true,
        next_cursor: "same",
      });
    };
    await expect(
      fetchLumaSnapshot("evt-test", "test", "cal-test", fetcher),
    ).rejects.toThrow("repeated");
  });
});
describe("profile and event validation", () => {
  it("rejects profile scripts, unrequested fields, and backwards event times", () => {
    const p = {
      displayName: "One",
      bio: "",
      website: "javascript:alert(1)",
      github: "",
      answers: [],
      publicFields: [],
      published: false,
      revision: 0,
    };
    expect(() => validateProfile(p)).toThrow();
    expect(() => validateProfile({ ...p, website: "", owner: true })).toThrow();
    expect(() =>
      validateEvent({
        ...emptyEvent(),
        title: "Test",
        startsAt: "2026-12-10T12:00:00Z",
        endsAt: "2026-12-10T10:00:00Z",
      }),
    ).toThrow();
  });
});
