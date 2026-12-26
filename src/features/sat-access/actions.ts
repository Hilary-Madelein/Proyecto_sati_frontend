"use server";

import { cookies, headers } from "next/headers";
import { safeEqual, SAT_COOKIE, SAT_SESSION_HOURS, satCredentials, satToken } from "./sat-access";

export type SatLoginState = { ok: true } | { ok: false; message: string } | undefined;

/** Frena a quien intenta adivinar la contraseña: 5 fallos seguidos desde una IP la bloquean 15 min. */
const MAX_FAILURES = 5;
const LOCK_MS = 15 * 60_000;
const failures = new Map<string, { count: number; lockedUntil: number }>();

async function clientIp(): Promise<string> {
  const list = await headers();
  return list.get("x-forwarded-for")?.split(",")[0]?.trim() || list.get("x-real-ip") || "local";
}

/** Formulario del SAT: con el usuario y la contraseña genéricos, deja la cookie de acceso. */
export async function unlockSat(_previous: SatLoginState, formData: FormData): Promise<SatLoginState> {
  const credentials = satCredentials();
  if (!credentials) return { ok: false, message: "El acceso al SAT aún no está configurado en el servidor." };

  const ip = await clientIp();
  const entry = failures.get(ip);
  if (entry && entry.lockedUntil > Date.now()) {
    const minutes = Math.ceil((entry.lockedUntil - Date.now()) / 60_000);
    return { ok: false, message: `Demasiados intentos fallidos. Espera ${minutes} min y vuelve a intentarlo.` };
  }

  const user = String(formData.get("user") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  // Las dos comparaciones siempre: la respuesta tarda lo mismo aunque falle el usuario.
  const userOk = safeEqual(user.toLowerCase(), credentials.user.toLowerCase());
  const passwordOk = safeEqual(password, credentials.password);
  if (!userOk || !passwordOk) {
    // Si ya cumplió un bloqueo, empieza a contar de nuevo.
    const lockServed = entry !== undefined && entry.lockedUntil !== 0;
    const count = (lockServed ? 0 : (entry?.count ?? 0)) + 1;
    if (failures.size > 1_000) failures.clear(); // tope de memoria: nunca debería llegar
    failures.set(ip, { count, lockedUntil: count >= MAX_FAILURES ? Date.now() + LOCK_MS : 0 });
    return { ok: false, message: "Usuario o contraseña incorrectos." };
  }

  failures.delete(ip);
  // Cookie de sesión (sin fecha): el navegador la borra al cerrarse. La firma igual vence a las
  // SAT_SESSION_HOURS, por si el navegador restaura la sesión al reabrirse.
  const expiresAt = Date.now() + SAT_SESSION_HOURS * 3_600_000;
  (await cookies()).set(SAT_COOKIE, satToken(expiresAt)!, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
  });
  return { ok: true };
}

/** Cierra el acceso al SAT en este navegador. */
export async function lockSat(): Promise<void> {
  (await cookies()).delete({ name: SAT_COOKIE, path: "/" });
}
