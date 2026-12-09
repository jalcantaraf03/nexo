import crypto from "node:crypto";

const SCRYPT_KEY_LENGTH = 64;

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(String(password), salt, SCRYPT_KEY_LENGTH).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  const [salt, derivedHex] = String(storedHash || "").split(":");
  if (!salt || !derivedHex) return false;
  const derived = crypto.scryptSync(String(password || ""), salt, SCRYPT_KEY_LENGTH);
  const stored = Buffer.from(derivedHex, "hex");
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored);
}

export function createSessionToken() {
  return crypto.randomBytes(32).toString("hex");
}

// Fail-closed por diseño: la ausencia de un dominio permitido configurado NO debe
// habilitar auto-provisión sin restricción. Un email que ya existe como reclutador
// siempre puede entrar (ya fue provisionado antes, no se le retira acceso acá); un
// email nuevo solo se auto-provisiona si hay un dominio permitido configurado y coincide.
export function canGoogleRecruiterSignIn({ email, allowedDomain, recruiterExists }) {
  if (recruiterExists) return true;
  const emailDomain = String(email || "").split("@")[1]?.toLowerCase();
  return Boolean(allowedDomain) && emailDomain === String(allowedDomain).toLowerCase();
}
