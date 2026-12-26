import { createHash, createHmac, timingSafeEqual } from "node:crypto";

/*
 * Acceso al SAT de Santa Cruz (la presentación de La Cascada): solo con el usuario y la
 * contraseña genéricos que se entregan a las personas autorizadas. Viven en el servidor
 * (SAT_ACCESS_USER y SAT_ACCESS_PASSWORD), nunca en el código que baja al navegador.
 *
 * Al entrar se guarda una cookie httpOnly firmada con esas credenciales, que dura hasta
 * cerrar el navegador: si se cambia la contraseña, todas las anteriores dejan de valer. Sin
 * las variables, el SAT queda cerrado para todos.
 */

export const SAT_COOKIE = "sati_sat";
/** Tope del acceso aunque el navegador siga abierto (o restaure la sesión al reabrirse). */
export const SAT_SESSION_HOURS = 12;

export function satCredentials(): { user: string; password: string } | null {
  const user = process.env.SAT_ACCESS_USER?.trim();
  const password = process.env.SAT_ACCESS_PASSWORD;
  return user && password ? { user, password } : null;
}

/** Compara dos textos en tiempo constante (no delata cuántos caracteres coinciden). */
export function safeEqual(a: string, b: string): boolean {
  return timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());
}

/** Valor de la cookie: el vencimiento y su firma. */
export function satToken(expiresAt: number): string | null {
  const credentials = satCredentials();
  if (!credentials) return null;
  const signature = createHmac("sha256", `${credentials.user}\n${credentials.password}`).update(`sat:${expiresAt}`).digest("base64url");
  return `${expiresAt}.${signature}`;
}

/** Si la cookie da acceso: firmada con las credenciales actuales y sin vencer. */
export function hasSatAccess(cookie: string | undefined): boolean {
  if (!cookie) return false;
  const [stamp, signature] = cookie.split(".");
  const expiresAt = Number(stamp);
  if (!signature || !Number.isSafeInteger(expiresAt) || expiresAt <= Date.now()) return false;
  const expected = satToken(expiresAt);
  return expected !== null && safeEqual(cookie, expected);
}
