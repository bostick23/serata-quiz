import { NextResponse } from "next/server";
import { z } from "zod";
import { usersCol, uniqueEmailsCol, passwordResetTokensCol } from "@/lib/firebase/collections";
import { hashPassword } from "@/lib/auth/helpers";
import { verifyOneTimeCode } from "@/lib/auth/one-time-code";
import { invalidateSessionUsers } from "@/lib/auth/session-version";
import { emailSchema, passwordSchema } from "@/lib/auth/validation";
import { authRateLimiter, tooManyRequests } from "@/lib/auth/rate-limits";
import { clientIp } from "@/lib/rate-limit";
import { FieldValue } from "firebase-admin/firestore";

const schema = z.object({
  email: emailSchema,
  code: z.string().length(6),
  newPassword: passwordSchema,
});

export async function POST(request: Request) {
  try {
    if (!authRateLimiter.hit(`reset:${clientIp(request.headers)}`)) return tooManyRequests();

    const body = await request.json();
    const parsed = schema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0].message },
        { status: 400 }
      );
    }

    const { email, code, newPassword } = parsed.data;

    const emailDoc = await uniqueEmailsCol().doc(email).get();
    if (!emailDoc.exists) {
      return NextResponse.json(
        { error: "Codice non valido o scaduto" },
        { status: 400 }
      );
    }

    const { userId } = emailDoc.data()!;

    // Wrong guesses are counted: after a few the code is burnt and a new one must be requested.
    const check = await verifyOneTimeCode(passwordResetTokensCol(userId), code);
    if (check.result === "expired") {
      return NextResponse.json(
        { error: "Codice scaduto. Richiedi un nuovo codice." },
        { status: 400 }
      );
    }
    if (check.result === "wrong" && check.burnt) {
      return NextResponse.json(
        { error: "Troppi tentativi errati. Richiedi un nuovo codice." },
        { status: 400 }
      );
    }
    if (check.result !== "ok") {
      return NextResponse.json(
        { error: "Codice non valido o scaduto" },
        { status: 400 }
      );
    }

    const passwordHash = await hashPassword(newPassword);
    // A new password signs out every existing session (and lifts a login lockout).
    await usersCol().doc(userId).update({
      passwordHash,
      sessionVersion: FieldValue.increment(1),
      failedLogins: 0,
      lockedUntil: null,
    });
    invalidateSessionUsers();

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Reset password error:", error);
    return NextResponse.json(
      { error: "Errore durante il reset della password" },
      { status: 500 }
    );
  }
}
