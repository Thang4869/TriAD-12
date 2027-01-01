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

  it.each([
    "javascript:alert(1)",
    "data:image/svg+xml,<svg>",
    "//cdn.example.com/product.webp",
    'https://cdn.example.com/" onerror="alert(1)',
    "   ",
    null,
    undefined,
  ])("rejects unsafe image source %s", (value) => {
    expect(getSafeImageUrl(value)).toBeNull();
  });
});
