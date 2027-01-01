const IMAGE_BASE_URL = "https://triad.invalid";

export function getSafeImageUrl(value) {
  if (typeof value !== "string" || !value.trim()) return null;

  const candidate = value.trim();
  if (candidate.startsWith("//")) return null;

  try {
    const parsed = new URL(candidate, IMAGE_BASE_URL);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return candidate;
  } catch {
    return null;
  }
}
