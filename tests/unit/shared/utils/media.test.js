import { describe, it, expect } from "vitest";
import { getSafeImageUrl } from "../../../../src/shared/utils/media.js";

describe("getSafeImageUrl", () => {
  it.each([
    "https://cdn.example.com/product.webp",
    "http://cdn.example.com/product.webp",
    "/images/product.webp",
    "../images/product.webp",
    'photo.jpg" onerror="alert(1)',
  ])("allows HTTP(S), relative, and escaped attribute values %s", (value) => {
    expect(getSafeImageUrl(value)).toBe(value);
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
