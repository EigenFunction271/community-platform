import type { ExportMessage } from "./signals.ts";

// iOS:     [06/12/2026, 14:05:33] Name: text
// Android: 06/12/2026, 14:05 - Name: text   (either may use 12-hour times)
const line =
  /^\[?(\d{1,4}[./-]\d{1,2}[./-]\d{1,4}),?\s(\d{1,2}[:.]\d{2}(?:[:.]\d{2})?(?:\s?[AaPp]\.?\s?[Mm]\.?)?)\]?(?:\s-)?\s(.*)$/;
const skipped =
  /^(?:<media omitted>|<attached: .*>|(?:image|video|audio|sticker|gif|document) omitted|this message was deleted|you deleted this message|null)$/i;

/**
 * Parses a WhatsApp “Export chat” .txt file. Lines without a date continue the
 * previous message. System notices and media placeholders are dropped.
 * ponytail: sentAt stays the export's own date text; day/month order varies by phone locale.
 */
export function parseWhatsAppExport(raw: string): ExportMessage[] {
  const out: ExportMessage[] = [];
  let current: ExportMessage | null = null;
  for (const rawLine of raw.replace(/\r/g, "").split("\n")) {
    const clean = rawLine.replace(/[‎‏﻿]/g, "");
    const m = line.exec(clean);
    if (!m) {
      if (current && clean.trim()) current.text += `\n${clean}`;
      continue;
    }
    const rest = m[3];
    const split = rest.indexOf(": ");
    if (split < 1) {
      current = null; // system notice, e.g. "Aisyah joined using this group's invite link"
      continue;
    }
    current = {
      sender: rest.slice(0, split).replace(/^~\s*/, "").trim(),
      sentAt: `${m[1]} ${m[2]}`,
      text: rest.slice(split + 2),
    };
    out.push(current);
  }
  return out
    .map((x) => ({ ...x, text: x.text.trim() }))
    .filter((x) => x.text && !skipped.test(x.text));
}

/** Message counts per sender, most active first. */
export function exportSenders(messages: readonly ExportMessage[]) {
  const counts = new Map<string, number>();
  for (const m of messages)
    counts.set(m.sender, (counts.get(m.sender) ?? 0) + 1);
  return [...counts]
    .map(([name, messages]) => ({ name, messages }))
    .sort((a, b) => b.messages - a.messages);
}
