export type ChatCommand =
  | { type: "link"; code: string }
  | { type: "working_on"; text: string }
  | { type: "message"; text: string };

/** Reads "/link CODE", "LINK CODE", "/working_on text" (with an optional @BotName); anything else is a message. */
export function parseChatCommand(input: string): ChatCommand {
  const value = input.trim();
  const link = /^\/?link(?:@\w+)?\s+([A-Za-z0-9-]{6,20})$/i.exec(value);
  if (link)
    return { type: "link", code: link[1].toUpperCase().replace(/-/g, "") };
  const update = /^\/working[_-]?on(?:@\w+)?(?:\s+([\s\S]*))?$/i.exec(value);
  if (update) return { type: "working_on", text: (update[1] ?? "").trim() };
  return { type: "message", text: value };
}
