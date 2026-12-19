import { describe, it, expect } from "vitest";
import { clientIp, createRateLimiter } from "./rate-limit";

describe("createRateLimiter", () => {
  it("allows up to the limit in a window, then refuses until the window resets", () => {
    let t = 0;
    const limiter = createRateLimiter({ limit: 2, windowMs: 1000, now: () => t });
    expect(limiter.hit("a")).toBe(true);
    expect(limiter.hit("a")).toBe(true);
    expect(limiter.hit("a")).toBe(false);
    expect(limiter.hit("b")).toBe(true);
    t = 1000;
    expect(limiter.hit("a")).toBe(true);
  });

  it("reset clears a key", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 1000, now: () => 0 });
    limiter.hit("a");
    expect(limiter.hit("a")).toBe(false);
    limiter.reset("a");
    expect(limiter.hit("a")).toBe(true);
  });
});

describe("clientIp", () => {
  it("takes the last X-Forwarded-For entry (appended by the platform)", () => {
    expect(clientIp(new Headers({ "x-forwarded-for": "1.1.1.1, 2.2.2.2" }))).toBe("2.2.2.2");
    expect(clientIp({ "x-forwarded-for": "3.3.3.3" })).toBe("3.3.3.3");
  });

  it("falls back to 'unknown'", () => {
    expect(clientIp(new Headers())).toBe("unknown");
  });
});
