import { test } from "node:test";
import assert from "node:assert/strict";
import { identityCheck, identityMatches } from "../src/agent/documentAgent.js";

// El mock de OCR de hoy siempre extrae el nombre/RUT exactos de la persona (ver
// integrations/ocr.js), así que este bug nunca se dispara en el pilot actual. Cuando se
// prenda el OCR real de Anthropic, la comparación deja de ser contra un valor idéntico:
// el texto libre que devuelve un modelo real varía en mayúsculas, acentos y formato de
// RUT aunque la persona sea la correcta.

test("nombres iguales con distinta capitalización coinciden", () => {
  assert.equal(identityMatches({ name: "CAMILA ROJAS", rut: "19.234.567-8" }, { name: "Camila Rojas", rut: "19.234.567-8" }), true);
});

test("nombres con acentos distintos (fold NFD) coinciden", () => {
  assert.equal(identityMatches({ name: "Andres Nuñez", rut: "12.345.678-9" }, { name: "Andrés Núñez", rut: "12.345.678-9" }), true);
});

test("espacios extra o dobles no rompen la coincidencia", () => {
  assert.equal(identityMatches({ name: "  Camila   Rojas ", rut: "19.234.567-8" }, { name: "Camila Rojas", rut: "19.234.567-8" }), true);
});

test("RUT con o sin puntos/guión coincide", () => {
  assert.equal(identityMatches({ name: "Camila Rojas", rut: "192345678" }, { name: "Camila Rojas", rut: "19.234.567-8" }), true);
});

test("RUT con dígito verificador K en mayúscula o minúscula coincide", () => {
  assert.equal(identityMatches({ name: "Camila Rojas", rut: "19.234.567-k" }, { name: "Camila Rojas", rut: "19.234.567-K" }), true);
});

test("un nombre genuinamente distinto sigue rechazado", () => {
  assert.equal(identityMatches({ name: "Juan Pérez", rut: "19.234.567-8" }, { name: "Camila Rojas", rut: "19.234.567-8" }), false);
});

test("un RUT genuinamente distinto sigue rechazado aunque el nombre coincida", () => {
  assert.equal(identityMatches({ name: "Camila Rojas", rut: "11.111.111-1" }, { name: "Camila Rojas", rut: "19.234.567-8" }), false);
});

// Documentos reales: el nombre completo de la cédula contra el nombre corto de la ficha, documentos sin RUT
// (CV) y documentos sin datos de identidad (foto carnet).
const ficha = { name: "José Alcántara", rut: "18.765.432-1" };

test("el nombre completo del documento contiene el nombre corto de la ficha: coincide", () => {
  assert.equal(identityCheck({ name: "JOSÉ ANTONIO ALCÁNTARA FUENTES", rut: "18.765.432-1" }, ficha), "passed");
});

test("un CV sin RUT con el nombre correcto no se bloquea", () => {
  assert.equal(identityCheck({ name: "José Alcántara Fuentes", rut: "" }, ficha), "passed");
});

test("un CV sin RUT con otro nombre se rechaza", () => {
  assert.equal(identityCheck({ name: "Juan Alcántara", rut: "" }, ficha), "mismatch");
});

test("un solo nombre de pila no alcanza para dar por buena la identidad", () => {
  assert.equal(identityCheck({ name: "José", rut: "" }, ficha), "mismatch");
});

test("un documento sin nombre ni RUT queda sin datos de identidad, sin bloquear", () => {
  assert.equal(identityCheck({ name: "", rut: "" }, ficha), "no_data");
  assert.equal(identityMatches({ name: "", rut: "" }, ficha), true);
});

test("el RUT manda: nombre correcto con RUT de otra persona se rechaza", () => {
  assert.equal(identityCheck({ name: "José Antonio Alcántara Fuentes", rut: "11.111.111-1" }, ficha), "mismatch");
});
