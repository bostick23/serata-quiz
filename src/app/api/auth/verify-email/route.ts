import { NextResponse } from "next/server";
import { z } from "zod";
import { usersCol, verificationTokensCol } from "@/lib/firebase/collections";
import { verifyOneTimeCode } from "@/lib/auth/one-time-code";

const schema = z.object({
  userId: z.string().min(1),
  code: z.string().length(6),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = schema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Dati non validi" },
        { status: 400 }
      );
    }

    const { userId, code } = parsed.data;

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

    await usersCol().doc(userId).update({ emailVerified: true });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Email verification error:", error);
    return NextResponse.json(
      { error: "Errore durante la verifica" },
      { status: 500 }
    );
  }
}
