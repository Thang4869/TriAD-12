import { describe, expect, it } from "vitest";

import { parsePort } from "../../../scripts/config/parse-port.mjs";

describe("parsePort", () => {
  it("uses the default when the environment value is missing or empty", () => {
    expect(parsePort(undefined, "E2E_PORT")).toBe(3000);
    expect(parsePort(null, "E2E_PORT")).toBe(3000);
    expect(parsePort("", "E2E_PORT")).toBe(3000);
    expect(parsePort("", "E2E_PORT", 4173)).toBe(4173);
  });

  it.each(["1", "3000", "65535"])("accepts valid TCP port %s", (value) => {
    expect(parsePort(value, "E2E_PORT")).toBe(Number(value));
  });

  it.each([
    "abc",
    "NaN",
    "Infinity",
    "-1",
    "0",
    "3.5",
    "65536",
    "0x10",
    " 3000 ",
    " ",
  ])("rejects invalid TCP port %s", (value) => {
    expect(() => parsePort(value, "E2E_PORT")).toThrow(
      "E2E_PORT must be an integer TCP port between 1 and 65535",
    );
  });

  it("includes the environment variable name in validation errors", () => {
    expect(() => parsePort("invalid", "FULLSTACK_E2E_PORT")).toThrow(
      "FULLSTACK_E2E_PORT",
    );
  });
});
