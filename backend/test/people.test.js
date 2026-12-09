import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeRut, rutCheckDigit, isValidRut, initialsOf, buildPerson } from "../src/domain/people.js";

test("el RUT se normaliza a 12.345.678-9 venga como venga", () => {
  assert.equal(normalizeRut("154328769"), "15.432.876-9");
  assert.equal(normalizeRut("15.432.876-9"), "15.432.876-9");
  assert.equal(normalizeRut(" 15432876-9 "), "15.432.876-9");
  assert.equal(normalizeRut("5.126.663-3"), "5.126.663-3");
  assert.equal(normalizeRut("abc"), null);
  assert.equal(normalizeRut(""), null);
  assert.equal(normalizeRut("123"), null);
});

test("el dígito verificador usa módulo 11, con 0 y K", () => {
  assert.equal(rutCheckDigit("12345678"), "5");
  assert.equal(rutCheckDigit("15432876"), "9");
  assert.equal(rutCheckDigit("11111111"), "1");
  assert.equal(rutCheckDigit("6"), "K");
  assert.equal(rutCheckDigit("10000004"), "0");
  assert.equal(rutCheckDigit("10000013"), "K");
});

test("un RUT con dígito verificador equivocado no es válido", () => {
  assert.equal(isValidRut("15.432.876-9"), true);
  assert.equal(isValidRut("15.432.876-0"), false);
  assert.equal(isValidRut("6-K"), false, "muy corto");
  assert.equal(isValidRut("19.234.567-8"), false);
});

test("las iniciales salen del primer nombre y el último apellido", () => {
  assert.equal(initialsOf("Camila Andrea Rojas Pérez"), "CP");
  assert.equal(initialsOf("Ana"), "AN");
  assert.equal(initialsOf("  "), "?");
});

test("buildPerson limpia los datos y rechaza los incompletos con un mensaje claro", () => {
  const ok = buildPerson({ name: "  María   Pérez  ", email: " MARIA@Correo.cl ", rut: "154328769", role: "", phone: "" });
  assert.equal(ok.error, undefined);
  assert.equal(ok.person.name, "María Pérez");
  assert.equal(ok.person.email, "maria@correo.cl");
  assert.equal(ok.person.rut, "15.432.876-9");
  assert.equal(ok.person.role, "Cargo por definir");
  assert.equal(ok.person.status, "Sin solicitud");
  assert.match(buildPerson({ name: "Al", email: "a@b.cl", rut: "154328769" }).error, /nombre/i);
  assert.match(buildPerson({ name: "Ana Soto", email: "sin-arroba", rut: "154328769" }).error, /correo/i);
  assert.match(buildPerson({ name: "Ana Soto", email: "a@b.cl", rut: "154328760" }).error, /RUT/);
  assert.match(buildPerson({ name: "Ana Soto", email: "a@b.cl", rut: "154328769", phone: "abc" }).error, /teléfono/i);
  assert.equal(buildPerson({ name: "Ana Soto", email: "a@b.cl", rut: "154328769", phone: "+56 9 1234 5678" }).person.phone, "+56 9 1234 5678");
  const withAddress = buildPerson({ name: "Ana Soto", email: "a@b.cl", rut: "154328769", address: "  Av.  Providencia 1234 ", commune: " Providencia " });
  assert.equal(withAddress.person.address, "Av. Providencia 1234");
  assert.equal(withAddress.person.commune, "Providencia");
  assert.match(buildPerson({ name: "Ana Soto", email: "a@b.cl", rut: "154328769", address: "ab" }).error, /dirección/i);
  assert.equal(buildPerson({ name: "Ana Soto", email: "a@b.cl", rut: "154328769" }).person.address, "", "dirección y comuna son opcionales en la API");
});
