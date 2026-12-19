import { NextResponse } from "next/server";
import { createRateLimiter } from "@/lib/rate-limit";

/**
 * Per-IP throttle for the unauthenticated auth endpoints (register, verify, forgot/reset password, login).
 * Generous enough for a whole party behind one Wi-Fi, low enough to stop scripts.
 */
export const authRateLimiter = createRateLimiter({ limit: 20, windowMs: 15 * 60 * 1000 });

export function tooManyRequests() {
  return NextResponse.json({ error: "Troppi tentativi. Riprova tra qualche minuto." }, { status: 429 });
}
