import { text } from "@openforum/core";

export const signalSources = [
  "web",
  "telegram",
  "discord",
  "whatsapp",
  "whatsapp-export",
] as const;
export type SignalSource = (typeof signalSources)[number];
/** verified: the platform saw it happen. self_reported: the member said it. inferred: summarised from chat. */
export type SignalKind = "verified" | "self_reported" | "inferred";
export type SignalVisibility = "private" | "members";

export type Signal = {
  id: string;
  memberName: string;
  /** Public, install-local grouping key. Never an account ID. Older previews omit it. */
  memberKey?: string;
  mine: boolean;
  kind: SignalKind;
  source: SignalSource;
  summary: string;
  visibility: SignalVisibility;
  createdAt: string;
};

export type ChatLink = {
  source: "telegram" | "discord" | "whatsapp" | "whatsapp-export";
  name: string;
  createdAt: string;
};

export type EngagementState = {
  joined: boolean;
  mine: Signal[];
  community: Signal[];
  links: ChatLink[];
  owner?: {
    inbox: number;
    recipients: number;
    exportNames: { name: string; memberName: string }[];
  };
};

export type EngagementCommand =
  | { type: "post"; summary: string; visibility: SignalVisibility }
  | { type: "share"; id: string; visibility: SignalVisibility }
  | { type: "retract"; id: string }
  | { type: "link-code"; source: "telegram" | "discord" | "whatsapp" }
  | { type: "claim-export-name"; name: string }
  | { type: "unlink"; source: ChatLink["source"] }
  | { type: "whatsapp-export"; messages: ExportMessage[] };

export type ExportMessage = { sender: string; sentAt: string; text: string };

export const validateSummary = (value: unknown) => text(value, 500, true);

const stop = new Set(
  "a an and are at be but by for from has have i im i'm in is it its just me my of on or our so that the this to us was we were what with working work you your will about into also more some than then them they want looking need needs help anyone building build trying using new".split(
    " ",
  ),
);

/** Lower-case content words of three or more letters. */
export function keywords(value: string): Set<string> {
  return new Set(
    value
      .toLowerCase()
      .split(/[^\p{L}\p{N}+#-]+/u)
      .map((w) => w.replace(/^-+|-+$/g, ""))
      .filter((w) => w.length > 2 && !stop.has(w)),
  );
}

/**
 * Ranks other members by keyword overlap with my signals.
 * ponytail: Jaccard over bag-of-words; swap in embeddings when communities outgrow keyword matches.
 */
export function similarMembers(
  mine: readonly Signal[],
  others: readonly Signal[],
  limit = 5,
) {
  const me = keywords(mine.map((s) => s.summary).join(" "));
  if (!me.size) return [];
  const byMember = new Map<string, { name: string; words: Set<string> }>();
  for (const s of others) {
    if (s.mine) continue;
    const key = s.memberKey ?? s.memberName;
    const member = byMember.get(key) ?? {
      name: s.memberName,
      words: new Set<string>(),
    };
    for (const w of keywords(s.summary)) member.words.add(w);
    byMember.set(key, member);
  }
  return [...byMember]
    .map(([key, { name: memberName, words }]) => {
      const shared = [...words].filter((w) => me.has(w));
      return {
        memberName,
        key,
        shared,
        score: shared.length / new Set([...words, ...me]).size,
      };
    })
    .filter((m) => m.shared.length)
    .sort(
      (a, b) => b.score - a.score || a.memberName.localeCompare(b.memberName),
    )
    .slice(0, limit);
}
