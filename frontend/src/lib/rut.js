// RUT chileno: normalización y dígito verificador (módulo 11). Sin React, para probarlo con node:test.
export function normalizeRut(value) {
  const clean = String(value || "").replace(/[.\s-]/g, "").toUpperCase();
  if (!/^\d{7,8}[\dK]$/.test(clean)) return null;
  return `${clean.slice(0, -1).replace(/\B(?=(\d{3})+(?!\d))/g, ".")}-${clean.slice(-1)}`;
}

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

// Validación en vivo del mini formulario de alta: devuelve un mensaje por campo con problema.
export function validatePersonForm(form, { requireAddress = true } = {}) {
  const problems = {};
  if (String(form.name || "").trim().length < 3) problems.name = "Escribe el nombre completo.";
  if (!isValidRut(form.rut)) problems.rut = "RUT inválido (revisa el dígito verificador).";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(form.email || "").trim())) problems.email = "Correo inválido.";
  if (requireAddress && String(form.address || "").trim().length < 5) problems.address = "Escribe calle y número.";
  if (requireAddress && String(form.commune || "").trim().length < 2) problems.commune = "Escribe la comuna.";
  if (!String(form.role || "").trim()) problems.role = "Elige el cargo.";
  if (form.phone && !/^\+?[\d\s()-]{8,18}$/.test(String(form.phone).trim())) problems.phone = "Teléfono inválido.";
  return problems;
}
