import { describe, it, expect, beforeAll } from "vitest";
import { encode } from "next-auth/jwt";
import { authenticateFromCookie as authenticate } from "./auth";
import type { SessionUser } from "@/lib/auth/session-version";

const SECRET = "test-secret-with-enough-entropy-1234567890";

const currentUser = async (): Promise<SessionUser | null> => ({ sessionVersion: 0, role: "host" });
const authenticateFromCookie = (handshake: Parameters<typeof authenticate>[0]) => authenticate(handshake, currentUser);

async function sessionCookie(name: string, token: Record<string, unknown>) {
  const jwt = await encode({ token, secret: SECRET, salt: name });
  return `${name}=${jwt}`;
}

describe("authenticateFromCookie", () => {
  beforeAll(() => {
    process.env.AUTH_SECRET = SECRET;
  });

  it("returns the user id from the NextAuth session cookie (http)", async () => {
    const cookie = await sessionCookie("authjs.session-token", { id: "user-1", sub: "user-1" });
    expect(await authenticateFromCookie({ headers: { cookie }, auth: {} })).toBe("user-1");
  });

  it("returns the user id from the __Secure- cookie used over https", async () => {
    const cookie = await sessionCookie("__Secure-authjs.session-token", { id: "user-2", sub: "user-2" });
    expect(await authenticateFromCookie({ headers: { cookie }, auth: {} })).toBe("user-2");
  });

  it("returns null for anonymous players", async () => {
    expect(await authenticateFromCookie({ headers: {}, auth: {} })).toBeNull();
  });

  it("returns null for a forged cookie", async () => {
    const forged = await encode({ token: { id: "admin" }, secret: "another-secret-another-secret-123", salt: "authjs.session-token" });
    expect(await authenticateFromCookie({ headers: { cookie: `authjs.session-token=${forged}` }, auth: {} })).toBeNull();
  });

  it("refuses a session revoked by a password reset", async () => {
    const cookie = await sessionCookie("authjs.session-token", { id: "user-3", sub: "user-3", sv: 0 });
    const bumped = async (): Promise<SessionUser | null> => ({ sessionVersion: 1, role: "host" });
    expect(await authenticate({ headers: { cookie }, auth: {} }, bumped)).toBeNull();
  });

  it("refuses a session whose user no longer exists", async () => {
    const cookie = await sessionCookie("authjs.session-token", { id: "user-4", sub: "user-4" });
    expect(await authenticate({ headers: { cookie }, auth: {} }, async () => null)).toBeNull();
  });

  it("accepts a token minted with the current session version", async () => {
    const cookie = await sessionCookie("authjs.session-token", { id: "user-5", sub: "user-5", sv: 2 });
    expect(await authenticate({ headers: { cookie }, auth: {} }, async () => ({ sessionVersion: 2, role: "host" }))).toBe("user-5");
  });
});
