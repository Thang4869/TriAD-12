const IMAGE_BASE_URL = "https://triad.invalid";
const UNSAFE_ATTRIBUTE_CHARACTERS = /[\x00-\x20\x7f<>"']/;

export function getSafeImageUrl(value, { allowAttributeCharacters = false } = {}) {
  if (typeof value !== "string" || !value.trim()) return null;

  const candidate = value.trim();
  if (
    !allowAttributeCharacters &&
    UNSAFE_ATTRIBUTE_CHARACTERS.test(candidate)
  ) {
    return null;
  }
  if (candidate.startsWith("//")) return null;

  try {
    const parsed = new URL(candidate, IMAGE_BASE_URL);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return candidate;
  } catch {
    return null;
  }
}
