import { describe, it, expect } from "vitest";
import { getSafeImageUrl } from "../../../../src/shared/utils/media.js";

describe("getSafeImageUrl", () => {
  it.each([
    "https://cdn.example.com/product.webp",
    "http://cdn.example.com/product.webp",
    "/images/product.webp",
    "../images/product.webp",
  ])("allows safe HTTP(S) image source %s", (value) => {
    expect(getSafeImageUrl(value)).toBe(value);
  });

  it("allows attribute characters only when the caller escapes the URL", () => {
    const value = 'photo.jpg" onerror="alert(1)';
    expect(getSafeImageUrl(value)).toBeNull();
    expect(getSafeImageUrl(value, { allowAttributeCharacters: true })).toBe(value);
  });

  it.each([
    "javascript:alert(1)",
    "data:image/svg+xml,<svg>",
    "//cdn.example.com/product.webp",
    "   ",
    null,
    undefined,
  ])("rejects unsafe image source %s", (value) => {
    expect(getSafeImageUrl(value)).toBeNull();
  });
});
