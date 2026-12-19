import { timingSafeEqual } from "crypto";
import type { Timestamp } from "firebase-admin/firestore";
import { db } from "@/lib/firebase";

/** Wrong guesses allowed on one code before it is burnt (a 6-digit code has 900,000 values). */
export const MAX_CODE_ATTEMPTS = 5;

/** Minimum interval between two codes sent to the same user. */
export const CODE_RESEND_COOLDOWN_MS = 2 * 60 * 1000;

export interface OneTimeCodeDoc {
  code: string;
  expiresAt: Timestamp;
  createdAt: Timestamp;
  /** Wrong guesses so far. Absent on codes created before the limit existed. */
  attempts?: number;
}

export type CodeCheck =
  | { result: "ok" }
  | { result: "expired" }
  | { result: "wrong"; attempts: number; burnt: boolean }
  | { result: "missing" };

function sameCode(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/** Pure decision on a guess: no I/O, so it can be unit tested. */
export function checkCode(token: Pick<OneTimeCodeDoc, "code" | "attempts"> & { expiresAt: Date } | null, guess: string, now: Date): CodeCheck {
  if (!token) return { result: "missing" };
  const previous = token.attempts ?? 0;
  if (previous >= MAX_CODE_ATTEMPTS) return { result: "missing" };
  if (token.expiresAt < now) return { result: "expired" };
  if (sameCode(token.code, guess)) return { result: "ok" };
  const attempts = previous + 1;
  return { result: "wrong", attempts, burnt: attempts >= MAX_CODE_ATTEMPTS };
}

/** True when the most recent code was sent less than the cooldown ago. */
export function inCooldown(createdAt: Date | null, now: Date): boolean {
  return createdAt !== null && now.getTime() - createdAt.getTime() < CODE_RESEND_COOLDOWN_MS;
}

/**
 * Checks a guess against the user's latest code, counting wrong guesses atomically.
 * A correct guess deletes every code of the user; after the last allowed wrong guess the code is refused,
 * so a new one has to be requested (and requests are throttled by the resend cooldown).
 */
export async function verifyOneTimeCode<T extends OneTimeCodeDoc>(
  col: FirebaseFirestore.CollectionReference<T>,
  guess: string,
): Promise<CodeCheck & { token?: T }> {
  return db.runTransaction(async tx => {
    const snap = await tx.get(col);
    const latest = snap.docs.reduce<FirebaseFirestore.QueryDocumentSnapshot<T> | null>(
      (best, doc) => (!best || doc.data().createdAt.toMillis() > best.data().createdAt.toMillis() ? doc : best),
      null,
    );
    const data = latest?.data();
    const check = checkCode(data ? { code: data.code, attempts: data.attempts, expiresAt: data.expiresAt.toDate() } : null, guess, new Date());

    if (check.result === "ok") {
      snap.docs.forEach(doc => tx.delete(doc.ref));
      return { ...check, token: data };
    } else if (check.result === "wrong" && latest) {
      // A burnt code is kept (and refused) rather than deleted, so the resend cooldown still counts from it.
      tx.update(latest.ref, { attempts: check.attempts } as FirebaseFirestore.UpdateData<T>);
    }
    return check;
  });
}

/** Creation time of the user's most recent code, or null when there is none. */
export async function latestCodeCreatedAt(col: FirebaseFirestore.CollectionReference<OneTimeCodeDoc>): Promise<Date | null> {
  const snap = await col.orderBy("createdAt", "desc").limit(1).get();
  return snap.empty ? null : snap.docs[0].data().createdAt.toDate();
}
