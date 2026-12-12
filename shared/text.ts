// Small helpers for the words people type: initials from a name, and counting
// or limiting the words in a bio. Plain text in, plain text out, so the website,
// the backend and a mobile app can all use them.

export function getInitials(name?: string | null): string {
  if (!name || !name.trim()) return "U";

  return name
    .trim()
    .split(/\s+/)
    .map((word) => word[0])
    .join("")
    .toUpperCase()
    .slice(0, 2); // Limit to max 2 letters (e.g. "John Doe" -> "JD")
}

export const MAX_BIO_WORDS = 500;

export function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed === "" ? 0 : trimmed.split(/\s+/).length;
}

export function clampToWordLimit(text: string, limit: number): string {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length <= limit) return text;
  return words.slice(0, limit).join(" ");
}
