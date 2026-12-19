import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/firebase";
import { usersCol, uniqueEmailsCol, verificationTokensCol } from "@/lib/firebase/collections";
import { hashPassword } from "@/lib/auth/helpers";
import { generateCode, sendVerificationEmail } from "@/lib/email";
import { inCooldown, latestCodeCreatedAt } from "@/lib/auth/one-time-code";
import { displayNameSchema, emailSchema, passwordSchema } from "@/lib/auth/validation";
import { authRateLimiter, tooManyRequests } from "@/lib/auth/rate-limits";
import { clientIp } from "@/lib/rate-limit";
import { Timestamp } from "firebase-admin/firestore";

const registerSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  displayName: displayNameSchema,
});

const CODE_TTL_MS = 30 * 60 * 1000;

/**
 * Sends a new code carrying the credentials of this registration: they are applied only
 * when the code is verified, so whoever does not own the mailbox can never set the password.
 */
async function sendCode(userId: string, email: string, displayName: string, passwordHash: string) {
  const oldTokens = await verificationTokensCol(userId).get();
  const batch = db.batch();
  oldTokens.docs.forEach(doc => batch.delete(doc.ref));
  const code = generateCode();
  batch.create(verificationTokensCol(userId).doc(), {
    code,
    expiresAt: Timestamp.fromDate(new Date(Date.now() + CODE_TTL_MS)),
    createdAt: Timestamp.now(),
    passwordHash,
    displayName,
  });
  await batch.commit();
  await sendVerificationEmail(email, displayName, code);
}

export async function POST(request: Request) {
  try {
    if (!authRateLimiter.hit(`register:${clientIp(request.headers)}`)) return tooManyRequests();

    const body = await request.json();
    const parsed = registerSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0].message },
        { status: 400 }
      );
    }

    const { email, password, displayName } = parsed.data;

    // Check if email already registered
    const emailDoc = await uniqueEmailsCol().doc(email).get();

    if (emailDoc.exists) {
      const { userId } = emailDoc.data()!;
      const userDoc = await usersCol().doc(userId).get();
      const existing = userDoc.data();

      if (existing && !existing.emailVerified) {
        // Throttle re-sends: the code already sent is still valid.
        if (!inCooldown(await latestCodeCreatedAt(verificationTokensCol(userId)), new Date())) {
          await sendCode(userId, email, displayName, await hashPassword(password));
        }
        return NextResponse.json({ ok: true }, { status: 200 });
      }

      return NextResponse.json(
        { error: "Email già registrata" },
        { status: 409 }
      );
    }

    // Create new user atomically with uniqueEmail lookup
    const passwordHash = await hashPassword(password);
    const userRef = usersCol().doc(); // auto-ID
    const userId = userRef.id;

    await db.runTransaction(async (tx) => {
      // Double-check email uniqueness inside transaction
      const emailRef = uniqueEmailsCol().doc(email);
      const emailSnap = await tx.get(emailRef);
      if (emailSnap.exists) {
        throw new Error("EMAIL_TAKEN");
      }

      tx.set(userRef, {
        email,
        passwordHash,
        displayName,
        role: "host",
        emailVerified: false,
        createdAt: Timestamp.now(),
      });

      tx.set(emailRef, { userId });
    });

    await sendCode(userId, email, displayName, passwordHash);

    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === "EMAIL_TAKEN") {
      return NextResponse.json(
        { error: "Email già registrata" },
        { status: 409 }
      );
    }
    console.error("Registration error:", error);
    return NextResponse.json(
      { error: "Errore durante la registrazione" },
      { status: 500 }
    );
  }
}
