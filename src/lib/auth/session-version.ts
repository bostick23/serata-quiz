import { usersCol } from "@/lib/firebase/collections";
import { createTtlCache } from "@/lib/questions/ttl-cache";

/**
 * Sessions are stateless JWTs: to revoke them, the token carries the user's `sessionVersion`
 * and is refused once the stored one has moved on (password reset). The role is refreshed
 * from the same read. Cached briefly so that every request does not hit Firestore.
 */
export interface SessionUser {
  sessionVersion: number;
  role: "host" | "admin";
}

const CACHE_TTL_MS = 60_000;

const cache = createTtlCache<string, SessionUser | null>(async userId => {
  const doc = await usersCol().doc(userId).get();
  const data = doc.data();
  return data ? { sessionVersion: data.sessionVersion ?? 0, role: data.role } : null;
}, CACHE_TTL_MS);

export function loadSessionUser(userId: string): Promise<SessionUser | null> {
  return cache.get(userId);
}

/** Call after changing a user's sessionVersion or role, so this instance sees it at once. */
export function invalidateSessionUsers(): void {
  cache.invalidate();
}

/** True when a token minted with `tokenVersion` is still valid for this user. */
export function isSessionCurrent(user: SessionUser | null, tokenVersion: unknown): boolean {
  return user !== null && (typeof tokenVersion === "number" ? tokenVersion : 0) === user.sessionVersion;
}
