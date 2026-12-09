import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeRut, rutCheckDigit, isValidRut, validatePersonForm } from "../src/lib/rut.js";

test("el RUT se normaliza y se valida con módulo 11", () => {
  assert.equal(normalizeRut("154328769"), "15.432.876-9");
  assert.equal(isValidRut("15.432.876-9"), true);
  assert.equal(isValidRut("15.432.876-0"), false);
  assert.equal(isValidRut("abc"), false);
  assert.equal(rutCheckDigit("10000004"), "0");
  assert.equal(rutCheckDigit("10000013"), "K");
});

test("el mini formulario marca solo los campos con problema", () => {
  const ok = { name: "José Alcántara", rut: "15.432.876-9", email: "jose@correo.cl", address: "Av. Providencia 1234", commune: "Providencia", role: "Auxiliar de aseo", phone: "" };
  assert.deepEqual(validatePersonForm(ok), {});
  const bad = validatePersonForm({ ...ok, rut: "15.432.876-0", email: "x", address: "ab", commune: "", role: "", phone: "abc" });
  assert.deepEqual(Object.keys(bad).sort(), ["address", "commune", "email", "phone", "role", "rut"]);
  assert.equal(validatePersonForm({ ...ok, phone: "+56 9 1234 5678" }).phone, undefined, "el teléfono es opcional");
});
