import { requireModule, type CommunityConfig } from "@openforum/core";
import {
  keywords,
  validateSummary,
  type ChatLink,
  type EngagementState,
  type Signal,
} from "@openforum/engagement";
import type { Platform } from "./contracts.ts";

type Stored = {
  signals: (Signal & { memberName: string })[];
  links: ChatLink[];
  claims: { name: string; memberName: string }[];
  inbox: { memberName: string; source: Signal["source"]; text: string }[];
};
const you = "You";
const day = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * day).toISOString();
const sample = (
  memberName: string,
  summary: string,
  days: number,
  source: Signal["source"] = "web",
): Signal => ({
  id: crypto.randomUUID(),
  memberName,
  mine: false,
  kind: "self_reported",
  source,
  summary,
  visibility: "members",
  createdAt: ago(days),
});
// Synthetic people and messages for the browser preview only.
const seed = (): Stored => ({
  signals: [
    sample("Mei Lin Tan", "Fine-tuning Whisper for Malay ASR on call-centre audio", 1, "telegram"),
    sample("Arjun Pillai", "RAG eval harness for Bahasa Malaysia legal documents", 2, "discord"),
    sample("Siti Zainal", "Prepping a demo-day talk on small open models for clinics", 2, "whatsapp"),
    sample("Daniel Wong", "Robotics club: line-following bot with a Raspberry Pi", 4),
    sample("Farid Hakim", "Looking for a co-founder for an agri-drone startup", 6, "telegram"),
    sample("Mei Lin Tan", "Need GPU credits for a 2-week Malay ASR fine-tuning run", 8, "whatsapp"),
  ],
  links: [{ source: "telegram", name: "Sample Telegram account", createdAt: ago(3) }],
  claims: [{ name: "Mei Lin Tan", memberName: "Mei Lin Tan" }],
  inbox: [
    { memberName: you, source: "telegram", text: "Got the Malay ASR baseline running on Whisper small, WER is still high" },
    { memberName: you, source: "telegram", text: "Anyone have a clean dataset of Malay call-centre audio?" },
    { memberName: "Mei Lin Tan", source: "whatsapp-export", text: "Pushed the ASR eval notebook to the repo" },
  ],
});

/** Engagement in localStorage. Chat bots and LLM calls are simulated and say so. */
export function previewEngagement(
  config: () => CommunityConfig,
  joined: () => boolean,
): Pick<Platform, "engagement" | "engagementCommand" | "engagementAdmin"> {
  const key = "community-platform.engagement.v1";
  const write = (d: Stored) => localStorage.setItem(key, JSON.stringify(d));
  const read = (): Stored => {
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw);
    const d = seed();
    write(d);
    return d;
  };
  const need = (id: string) => requireModule(config(), id);
  const member = () => {
    need("engagement");
    if (!joined()) throw new Error("Join the community first.");
    return read();
  };
  const own = (d: Stored, id: string) => {
    const s = d.signals.find((x) => x.id === id && x.memberName === you);
    if (!s) throw new Error("Choose one of your own updates.");
    return s;
  };
  return {
    async engagement() {
      need("engagement");
      const d = read();
      const fresh = Date.now() - 30 * day;
      const mark = (s: Signal) => ({ ...s, mine: s.memberName === you });
      const state: EngagementState = {
        joined: joined(),
        mine: joined() ? d.signals.filter((s) => s.memberName === you).map(mark) : [],
        community: joined()
          ? d.signals
              .filter((s) => s.visibility === "members" && Date.parse(s.createdAt) > fresh)
              .map(mark)
          : [],
        links: joined() ? d.links : [],
        owner: {
          inbox: d.inbox.length,
          recipients: d.links.some((l) => l.source === "whatsapp") ? 1 : 0,
          exportNames: d.claims,
        },
      };
      for (const list of [state.mine, state.community])
        list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return state;
    },
    async engagementCommand(c) {
      if (c.type === "whatsapp-export") {
        need("engagement");
        need("whatsapp-export");
        const d = read();
        const claimed = new Map(d.claims.map((x) => [x.name.toLowerCase(), x.memberName]));
        let stored = 0;
        for (const m of c.messages) {
          const memberName = claimed.get(m.sender.trim().toLowerCase());
          if (!memberName) continue;
          d.inbox.push({ memberName, source: "whatsapp-export", text: m.text });
          stored++;
        }
        write(d);
        return { stored, dropped: c.messages.length - stored };
      }
      const d = member();
      if (c.type === "post") {
        d.signals.push({
          ...sample(you, validateSummary(c.summary), 0),
          visibility: c.visibility,
        });
      } else if (c.type === "share") {
        own(d, c.id).visibility = c.visibility;
      } else if (c.type === "retract") {
        d.signals = d.signals.filter((s) => s !== own(d, c.id));
      } else if (c.type === "link-code") {
        need(c.source === "whatsapp" ? "whatsapp-checkin" : c.source);
        // ponytail: no bot runs in preview, so the code is shown but never redeemed.
        const code = crypto.randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase();
        return { code };
      } else if (c.type === "claim-export-name") {
        need("whatsapp-export");
        const name = c.name.trim();
        if (!name || name.length > 80)
          throw new Error("Enter your name as it appears in the WhatsApp group.");
        if (d.claims.some((x) => x.name.toLowerCase() === name.toLowerCase() && x.memberName !== you))
          throw new Error("Another member already claimed that name. Ask an organizer.");
        d.claims = [...d.claims.filter((x) => x.memberName !== you), { name, memberName: you }];
        d.links = [
          ...d.links.filter((l) => l.source !== "whatsapp-export"),
          { source: "whatsapp-export", name, createdAt: ago(0) },
        ];
      } else if (c.type === "unlink") {
        d.links = d.links.filter((l) => l.source !== c.source);
        if (c.source === "whatsapp-export")
          d.claims = d.claims.filter((x) => x.memberName !== you);
        d.inbox = d.inbox.filter((m) => !(m.memberName === you && m.source === c.source));
      }
      write(d);
      return {};
    },
    async engagementAdmin(action) {
      need("engagement");
      const d = read();
      if (action === "send-checkin") {
        need("whatsapp-checkin");
        const n = d.links.filter((l) => l.source === "whatsapp").length;
        return {
          message: `Preview: nothing was sent. With the Cloud API connected, ${n} linked member${n === 1 ? "" : "s"} would get the check-in template.`,
        };
      }
      // ponytail: preview "summary" is the top keywords; the server calls the configured LLM.
      const groups = new Map<string, Stored["inbox"]>();
      for (const m of d.inbox) {
        const k = `${m.memberName}\u0000${m.source}`;
        groups.set(k, [...(groups.get(k) ?? []), m]);
      }
      for (const [k, msgs] of groups) {
        const [memberName, source] = k.split("\u0000") as [string, Signal["source"]];
        const counts = new Map<string, number>();
        for (const m of msgs)
          for (const w of keywords(m.text)) counts.set(w, (counts.get(w) ?? 0) + 1);
        const top = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([w]) => w);
        d.signals.push({
          ...sample(memberName, `Talked about ${top.join(", ")}`, 0, source),
          kind: "inferred",
          visibility: "private",
        });
      }
      d.inbox = [];
      write(d);
      return {
        message: `Preview: summarised ${groups.size} conversation${groups.size === 1 ? "" : "s"} with a keyword stand-in. Connected installs call your LLM.`,
      };
    },
  };
}
