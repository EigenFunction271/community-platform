export function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Expected an object.");
  return value as Record<string, unknown>;
}
export function text(value: unknown, max: number, required = false): string {
  if (
    typeof value !== "string" ||
    value.length > max ||
    (required && !value.trim())
  )
    throw new Error("A text field is missing or too long.");
  return value.trim();
}
export function validLink(value: unknown): string {
  const link = text(value, 500);
  if (!link) return "";
  const u = new URL(link);
  if (u.protocol !== "https:" || u.username || u.password)
    throw new Error("Links must use HTTPS without credentials.");
  return link;
}
export function revision(value: unknown): number {
  if (!Number.isSafeInteger(value) || (value as number) < 0)
    throw new Error("Invalid revision.");
  return value as number;
}
