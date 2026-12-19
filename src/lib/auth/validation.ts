import { z } from "zod";

export const MIN_PASSWORD_LENGTH = 8;

export const emailSchema = z
  .string()
  .max(254, "Email non valida")
  .email("Email non valida")
  .transform(e => e.toLowerCase().trim());

/** bcrypt only reads the first 72 bytes: a longer limit would be misleading, and huge inputs cost CPU. */
export const passwordSchema = z
  .string()
  .min(MIN_PASSWORD_LENGTH, `La password deve avere almeno ${MIN_PASSWORD_LENGTH} caratteri`)
  .max(72, "La password può avere al massimo 72 caratteri");

/** Shown in emails and on the dashboard: printable text only, collapsed spaces, bounded length. */
export const displayNameSchema = z
  .string()
  .transform(s => s.replace(/[\u0000-\u001f\u007f<>]/g, "").replace(/\s+/g, " ").trim())
  .pipe(z.string().min(2, "Il nome deve avere almeno 2 caratteri").max(50, "Il nome può avere al massimo 50 caratteri"));
