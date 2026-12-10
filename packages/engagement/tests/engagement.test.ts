import { describe, expect, it } from "vitest";
import {
  exportSenders,
  parseChatCommand,
  parseWhatsAppExport,
  similarMembers,
  type Signal,
} from "../src/index.ts";

// Synthetic chat; no real member data.
const ios = `[06/12/2026, 09:01:02] Messages and calls are end-to-end encrypted.
‎[06/12/2026, 09:02:10] Test Builder: Shipping a RAG eval harness this week
with pgvector and a small judge
[06/12/2026, 09:03:00] ~ Sample Member: ‎image omitted
[06/12/2026, 09:04:00] Sample Member: anyone tried fine-tuning Malay ASR?
[06/12/2026, 09:05:00] Test Builder joined using this group's invite link`;
const android = `12/6/26, 2:05 PM - Test Builder: Demo day prep
12/6/26, 2:06 PM - Sample Member: <Media omitted>`;

describe("WhatsApp export", () => {
  it("parses iOS exports with continuation lines and drops notices and media", () => {
    const m = parseWhatsAppExport(ios);
    expect(m).toEqual([
      {
        sender: "Test Builder",
        sentAt: "06/12/2026 09:02:10",
        text: "Shipping a RAG eval harness this week\nwith pgvector and a small judge",
      },
      {
        sender: "Sample Member",
        sentAt: "06/12/2026 09:04:00",
        text: "anyone tried fine-tuning Malay ASR?",
      },
    ]);
    expect(exportSenders(m)).toEqual([
      { name: "Test Builder", messages: 1 },
      { name: "Sample Member", messages: 1 },
    ]);
  });
  it("parses Android 12-hour exports", () => {
    expect(parseWhatsAppExport(android)).toEqual([
      {
        sender: "Test Builder",
        sentAt: "12/6/26 2:05 PM",
        text: "Demo day prep",
      },
    ]);
  });
});

describe("chat commands", () => {
  it("reads link codes and updates from Telegram, Discord and WhatsApp", () => {
    expect(parseChatCommand("/link ab12-cd34ef")).toEqual({
      type: "link",
      code: "AB12CD34EF",
    });
    expect(parseChatCommand("LINK AB12CD34EF")).toEqual({
      type: "link",
      code: "AB12CD34EF",
    });
    expect(
      parseChatCommand("/working_on@OpenForumBot  a Malay TTS demo "),
    ).toEqual({
      type: "working_on",
      text: "a Malay TTS demo",
    });
    expect(parseChatCommand("link me to the repo")).toEqual({
      type: "message",
      text: "link me to the repo",
    });
  });
});

describe("similar members", () => {
  const s = (memberName: string, summary: string, mine = false): Signal => ({
    id: memberName + summary,
    memberName,
    mine,
    kind: "self_reported",
    source: "web",
    summary,
    visibility: "members",
    createdAt: "2026-12-06T00:00:00Z",
  });
  it("ranks by shared keywords and skips my own signals", () => {
    const ranked = similarMembers(
      [s("Me", "Building a RAG eval harness", true)],
      [
        s("Me", "RAG eval", true),
        s("Ada", "RAG eval for Malay documents"),
        s("Bo", "Robotics club"),
        s("Cy", "Eval dashboards"),
      ],
    );
    expect(ranked.map((r) => r.memberName)).toEqual(["Ada", "Cy"]);
    expect(ranked[0].shared.sort()).toEqual(["eval", "rag"]);
  });
  it("keeps hyphenated terms and ignores filler words", () => {
    const ranked = similarMembers(
      [s("Me", "Fine-tuning Whisper, looking for data", true)],
      [s("Ada", "fine-tuning Malay ASR"), s("Bo", "looking for a co-founder")],
    );
    expect(ranked).toEqual([
      {
        memberName: "Ada",
        key: "Ada",
        shared: ["fine-tuning"],
        score: expect.any(Number),
      },
    ]);
  });
  it("keeps members with the same display name separate", () => {
    const results = similarMembers(
      [s("Me", "robotics database", true)],
      [
        { ...s("Alex", "robotics"), memberKey: "one" },
        { ...s("Alex", "database"), memberKey: "two" },
      ],
    );
    expect(results).toHaveLength(2);
    expect(new Set(results.map((r) => r.key)).size).toBe(2);
  });
});
