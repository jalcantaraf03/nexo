import { test } from "node:test";
import assert from "node:assert/strict";
import { ocrAlerts } from "../src/integrations/ocr.js";
import { documents } from "../src/seedCatalog.js";

const person = { name: "Camila Andrea Rojas Pérez", rut: "15.432.876-9" };
const byId = (id) => documents.find((document) => document.id === id);
// Lectura perfecta: mismo nombre y RUT que la ficha, tipo correcto, legible y completa.
const cleanRead = (document) => ({ detectedDocumentType: document.id, legibility: "good", extractedName: person.name, extractedRut: person.rut, frontBackComplete: true, malware: false });

test("con lectura simulada, la primera carga de la cédula trae la alerta guionada de la demo", () => {
  const document = byId("identity");
  const alerts = ocrAlerts({ document, person, replacement: false, inferred: cleanRead(document), mode: "simulated" });
  assert.deepEqual(alerts.map((alert) => alert.code), ["legibility"]);
});

test("con lectura real, una cédula correcta en primera carga no recibe alertas inventadas", () => {
  const document = byId("identity");
  assert.deepEqual(ocrAlerts({ document, person, replacement: false, inferred: cleanRead(document), mode: "live" }), []);
});

test("con lectura real, un certificado de antecedentes reciente en primera carga no se bloquea por vigencia", () => {
  const document = byId("antecedentes");
  const inferred = { ...cleanRead(document), issueDate: new Date().toISOString().slice(0, 10) };
  assert.deepEqual(ocrAlerts({ document, person, replacement: false, inferred, mode: "live" }), []);
});

test("con lectura real, un certificado de antecedentes de más de 30 días sí se bloquea por vigencia", () => {
  const document = byId("antecedentes");
  const inferred = { ...cleanRead(document), issueDate: new Date(Date.now() - 45 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10) };
  assert.deepEqual(ocrAlerts({ document, person, replacement: false, inferred, mode: "live" }).map((alert) => alert.code), ["validity"]);
});

test("el tope diario de lecturas con IA corta al llegar al límite y se renueva al día siguiente", async () => {
  const { takeDailyRead } = await import("../src/integrations/ocr.js");
  const { config } = await import("../src/config.js");
  const day = new Date("2030-01-01T12:00:00Z");
  for (let index = 0; index < config.aiDailyReadLimit; index += 1) assert.equal(takeDailyRead(day), true);
  assert.equal(takeDailyRead(day), false);
  assert.equal(takeDailyRead(new Date("2030-01-02T00:00:01Z")), true);
});
