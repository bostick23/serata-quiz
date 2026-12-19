import { describe, it, expect } from "vitest";
import { displayNameSchema, emailSchema, passwordSchema } from "./validation";
import { isSessionCurrent } from "./session-version";

describe("auth validation", () => {
  it("strips markup and control characters from the display name", () => {
    expect(displayNameSchema.parse('  <a href="x">Mario</a>\n  Rossi ')).toBe('a href="x"Mario/a Rossi');
  });

  it("bounds the display name", () => {
    expect(displayNameSchema.safeParse("a".repeat(51)).success).toBe(false);
    expect(displayNameSchema.safeParse(" <> ").success).toBe(false);
  });

  it("requires 8 to 72 characters of password", () => {
    expect(passwordSchema.safeParse("1234567").success).toBe(false);
    expect(passwordSchema.safeParse("12345678").success).toBe(true);
    expect(passwordSchema.safeParse("x".repeat(73)).success).toBe(false);
  });

  it("normalises the email", () => {
    expect(emailSchema.parse("Mario@Example.COM")).toBe("mario@example.com");
  });
});

describe("isSessionCurrent", () => {
  it("treats a missing version as 0", () => {
    expect(isSessionCurrent({ sessionVersion: 0, role: "host" }, undefined)).toBe(true);
    expect(isSessionCurrent({ sessionVersion: 1, role: "host" }, undefined)).toBe(false);
    expect(isSessionCurrent(null, 0)).toBe(false);
  });
});
