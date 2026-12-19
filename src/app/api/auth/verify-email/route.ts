import { NextResponse } from "next/server";
import { z } from "zod";
import { uniqueEmailsCol, usersCol, verificationTokensCol } from "@/lib/firebase/collections";
import { verifyOneTimeCode } from "@/lib/auth/one-time-code";
import { emailSchema } from "@/lib/auth/validation";
import { authRateLimiter, tooManyRequests } from "@/lib/auth/rate-limits";
import { clientIp } from "@/lib/rate-limit";

const schema = z.object({
  email: emailSchema,
  code: z.string().length(6),
});

export async function POST(request: Request) {
  try {
    if (!authRateLimiter.hit(`verify:${clientIp(request.headers)}`)) return tooManyRequests();

    const body = await request.json();
    const parsed = schema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Dati non validi" },
        { status: 400 }
      );
    }

    const { email, code } = parsed.data;

    const emailDoc = await uniqueEmailsCol().doc(email).get();
    if (!emailDoc.exists) {
      return NextResponse.json({ error: "Codice non valido" }, { status: 400 });
    }
    const { userId } = emailDoc.data()!;

    // Wrong guesses are counted: after a few the code is burnt and a new one must be requested.
    const check = await verifyOneTimeCode(verificationTokensCol(userId), code);
    if (check.result === "expired") {
      return NextResponse.json(
        { error: "Codice scaduto. Richiedi un nuovo codice nella pagina di registrazione." },
        { status: 400 }
      );
    }
    if (check.result === "wrong" && check.burnt) {
      return NextResponse.json(
        { error: "Troppi tentativi errati. Richiedi un nuovo codice nella pagina di registrazione." },
        { status: 400 }
      );
    }
    if (check.result !== "ok") {
      return NextResponse.json(
        { error: "Codice non valido" },
        { status: 400 }
      );
    }

    // The credentials of the registration that received this code win over any earlier attempt.
    const { passwordHash, displayName } = check.token ?? {};
    await usersCol().doc(userId).update({
      emailVerified: true,
      ...(passwordHash && { passwordHash }),
      ...(displayName && { displayName }),
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Email verification error:", error);
    return NextResponse.json(
      { error: "Errore durante la verifica" },
      { status: 500 }
    );
  }
}
