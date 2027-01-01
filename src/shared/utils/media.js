const IMAGE_BASE_URL = "https://triad.invalid";
const UNSAFE_IMAGE_CHARACTERS = /[\x00-\x20\x7f<>"']/;

export function getSafeImageUrl(value) {
  if (typeof value !== "string" || !value.trim()) return null;

  const candidate = value.trim();
  if (UNSAFE_IMAGE_CHARACTERS.test(candidate) || candidate.startsWith("//")) {
    return null;
  }

  try {
    const parsed = new URL(candidate, IMAGE_BASE_URL);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    if (!/^https?:\/\//i.test(candidate) && parsed.origin !== IMAGE_BASE_URL) {
      return null;
    }
    return candidate;
  } catch {
    return null;
  }
}
