// Alta de personas desde el panel: validación y normalización sin dependencias, para poder probarlas con node:test.

// Deja el RUT como 12.345.678-9 (puntos y guion) o devuelve null si no tiene la forma correcta.
export function normalizeRut(value) {
  const clean = String(value || "").replace(/[.\s-]/g, "").toUpperCase();
  if (!/^\d{7,8}[\dK]$/.test(clean)) return null;
  const body = clean.slice(0, -1);
  const dv = clean.slice(-1);
  return `${body.replace(/\B(?=(\d{3})+(?!\d))/g, ".")}-${dv}`;
}

// Dígito verificador chileno (módulo 11).
export function rutCheckDigit(body) {
  let sum = 0;
  let factor = 2;
  for (let index = String(body).length - 1; index >= 0; index -= 1) {
    sum += Number(String(body)[index]) * factor;
    factor = factor === 7 ? 2 : factor + 1;
  }
  const rest = 11 - (sum % 11);
  return rest === 11 ? "0" : rest === 10 ? "K" : String(rest);
}

export function isValidRut(value) {
  const normalized = normalizeRut(value);
  if (!normalized) return false;
  const clean = normalized.replace(/[.-]/g, "");
  return rutCheckDigit(clean.slice(0, -1)) === clean.slice(-1);
}

export function initialsOf(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  const first = parts[0][0];
  const last = parts.length > 1 ? parts[parts.length - 1][0] : parts[0][1] || "";
  return `${first}${last}`.toUpperCase();
}

// Devuelve { person } con los datos limpios o { error } con el mensaje para la reclutadora.
export function buildPerson(input = {}) {
  const name = String(input.name || "").trim().replace(/\s+/g, " ");
  const email = String(input.email || "").trim().toLowerCase();
  const rut = normalizeRut(input.rut);
  const role = String(input.role || "").trim().replace(/\s+/g, " ") || "Cargo por definir";
  const phone = String(input.phone || "").trim();
  const address = String(input.address || "").trim().replace(/\s+/g, " ");
  const commune = String(input.commune || "").trim().replace(/\s+/g, " ");
  if (name.length < 3) return { error: "Escribe el nombre completo de la persona." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "El correo no es válido." };
  if (!rut || !isValidRut(rut)) return { error: "El RUT no es válido. Revisa el dígito verificador." };
  if (phone && !/^\+?[\d\s()-]{8,18}$/.test(phone)) return { error: "El teléfono no es válido." };
  if (address && address.length < 5) return { error: "Escribe la dirección completa (calle y número)." };
  if (address.length > 160 || commune.length > 80) return { error: "La dirección o la comuna son demasiado largas." };
  return { person: { name, email, rut, role, phone, address, commune, initials: initialsOf(name), status: "Sin solicitud", hasDisability: false, accommodationNotes: "" } };
}
