import { describe, it, expect } from "vitest";
import { CODE_RESEND_COOLDOWN_MS, MAX_CODE_ATTEMPTS, checkCode, inCooldown } from "./one-time-code";

const now = new Date("2026-12-17T12:00:00Z");
const valid = { code: "123456", expiresAt: new Date(now.getTime() + 60_000) };

describe("checkCode", () => {
  it("accepts the right code", () => {
    expect(checkCode(valid, "123456", now)).toEqual({ result: "ok" });
  });

  it("counts a wrong guess", () => {
    expect(checkCode(valid, "000000", now)).toEqual({ result: "wrong", attempts: 1, burnt: false });
    expect(checkCode({ ...valid, attempts: 2 }, "000000", now)).toEqual({ result: "wrong", attempts: 3, burnt: false });
  });

  it("burns the code on the last allowed wrong guess", () => {
    expect(checkCode({ ...valid, attempts: MAX_CODE_ATTEMPTS - 1 }, "000000", now)).toEqual({
      result: "wrong",
      attempts: MAX_CODE_ATTEMPTS,
      burnt: true,
    });
  });

  it("refuses even the right code once burnt", () => {
    expect(checkCode({ ...valid, attempts: MAX_CODE_ATTEMPTS }, "123456", now)).toEqual({ result: "missing" });
  });

  it("refuses an expired code", () => {
    expect(checkCode({ ...valid, expiresAt: new Date(now.getTime() - 1) }, "123456", now)).toEqual({ result: "expired" });
  });

  it("reports a missing code", () => {
    expect(checkCode(null, "123456", now)).toEqual({ result: "missing" });
  });

  it("does not accept a prefix or a longer guess", () => {
    expect(checkCode(valid, "12345", now).result).toBe("wrong");
    expect(checkCode(valid, "1234567", now).result).toBe("wrong");
  });
});

describe("inCooldown", () => {
  it("is off when no code was ever sent", () => {
    expect(inCooldown(null, now)).toBe(false);
  });

  it("is on right after a code was sent and off once the cooldown has passed", () => {
    expect(inCooldown(new Date(now.getTime() - 1_000), now)).toBe(true);
    expect(inCooldown(new Date(now.getTime() - CODE_RESEND_COOLDOWN_MS), now)).toBe(false);
  });
});
