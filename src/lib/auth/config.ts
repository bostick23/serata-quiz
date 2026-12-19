import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { uniqueEmailsCol, usersCol } from "@/lib/firebase/collections";
import { clientIp } from "@/lib/rate-limit";
import { verifyPassword } from "./helpers";
import { authRateLimiter } from "./rate-limits";
import { isSessionCurrent, loadSessionUser } from "./session-version";

/** Wrong passwords in a row before the account is locked for LOCK_MS. */
const MAX_FAILED_LOGINS = 5;
const LOCK_MS = 15 * 60 * 1000;

export const { handlers, signIn, signOut, auth } = NextAuth({
  providers: [
    Credentials({
      name: "credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials, request) {
        if (typeof credentials?.email !== "string" || typeof credentials?.password !== "string") return null;
        if (!authRateLimiter.hit(`login:${clientIp(request.headers)}`)) return null;

        const email = credentials.email.toLowerCase().trim();
        const password = credentials.password;
        if (email.length > 254 || password.length > 72) return null;

        // Look up userId via uniqueEmails collection
        const emailDoc = await uniqueEmailsCol().doc(email).get();
        if (!emailDoc.exists) return null;

        const { userId } = emailDoc.data()!;
        const userRef = usersCol().doc(userId);
        const userDoc = await userRef.get();
        if (!userDoc.exists) return null;

        const user = userDoc.data()!;

        // Locked after too many wrong passwords: refuse without even checking (no oracle, no CPU).
        if (user.lockedUntil && user.lockedUntil.toMillis() > Date.now()) return null;

        const isValid = await verifyPassword(password, user.passwordHash);
        if (!isValid) {
          const failed = (user.failedLogins ?? 0) + 1;
          await userRef.update(
            failed >= MAX_FAILED_LOGINS
              ? { failedLogins: 0, lockedUntil: Timestamp.fromMillis(Date.now() + LOCK_MS) }
              : { failedLogins: FieldValue.increment(1) },
          );
          return null;
        }

        if (!user.emailVerified) return null;

        if (user.failedLogins || user.lockedUntil) await userRef.update({ failedLogins: 0, lockedUntil: null });

        return {
          id: userDoc.id,
          email: user.email,
          name: user.displayName,
          role: user.role,
          sessionVersion: user.sessionVersion ?? 0,
        };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        const u = user as { id: string; role: string; sessionVersion: number };
        token.id = u.id;
        token.role = u.role;
        token.sv = u.sessionVersion;
        return token;
      }
      // Every later use of the session: refuse it once revoked, and keep the role up to date.
      const id = typeof token.id === "string" ? token.id : token.sub;
      if (!id) return null;
      try {
        const current = await loadSessionUser(id);
        if (!isSessionCurrent(current, token.sv)) return null;
        token.role = current!.role;
      } catch (err) {
        // Firestore unavailable: keep the session rather than logging everybody out.
        console.error("[Auth] Session check failed:", err);
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.id as string;
        (session.user as unknown as { role: string }).role = token.role as string;
      }
      return session;
    },
  },
  pages: {
    signIn: "/login",
  },
  session: {
    strategy: "jwt",
  },
});
