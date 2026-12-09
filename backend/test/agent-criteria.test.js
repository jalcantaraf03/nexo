import { test } from "node:test";
import assert from "node:assert/strict";
import { reviewDocument } from "../src/agent/documentAgent.js";
import { agentCriteria, normalizeTrainingAnswers, trainingQuestions } from "../src/agent/training.js";
import { createHandoff } from "../src/integrations/onboarding.js";
import { documents } from "../src/seedCatalog.js";

// Los criterios del panel "Entrenar agente" cambian de verdad lo que decide el agente. Se prueban con el OCR
// simulado, que arma la lectura a partir del nombre del archivo y de `signals` (ver integrations/ocr.js).

const person = { name: "Camila Rojas", rut: "19.234.567-8" };
const doc = (id) => documents.find((item) => item.id === id);
const daysAgo = (days) => new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
const review = (documentId, { filename = `${documentId}.pdf`, mimeType = "application/pdf", signals = {}, criteria = {} } = {}) =>
  reviewDocument({ document: doc(documentId), person, replacement: true, mimeType, fileSize: 180000, signals: { filename, ...signals }, criteria: agentCriteria(criteria) });
const checkStatus = (result, id) => result.agent.checks.find((item) => item.id === id).status;

test("sin respuestas, el agente usa el comportamiento original y deja registrados los criterios", async () => {
  const result = await review("identity", { filename: "cedula-reverso-faltante.pdf" });
  assert.equal(result.status, "blocked");
  assert.equal(result.blockReason.code, "missing_page");
  assert.equal(result.agent.criteria.identity_format, "front_back_color");
  assert.equal(result.agent.criteria.human_review, "flag_human");
});

test("cédula 'solo anverso': sin reverso no bloquea, queda para revisión con aviso", async () => {
  const result = await review("identity", { filename: "cedula-reverso-faltante.pdf", criteria: { identity_format: "front_only" } });
  assert.equal(result.status, "pending_human");
  assert.ok(result.alerts.some((alert) => alert.code === "missing_back_review"));
  assert.equal(checkStatus(result, "front_back"), "review");
});

test("cédula 'cualquier copia legible': sin reverso no bloquea ni avisa", async () => {
  const result = await review("identity", { filename: "cedula-reverso-faltante.pdf", criteria: { identity_format: "any_readable" } });
  assert.equal(result.status, "pending_human");
  assert.ok(!result.alerts.some((alert) => ["missing_page", "missing_back_review"].includes(alert.code)));
});

test("vigencia 'a todos': un CV emitido hace 40 días bloquea; con 'solo antecedentes' no", async () => {
  const signals = { issueDate: daysAgo(40) };
  assert.equal((await review("cv", { signals, criteria: { validity_scope: "all_documents" } })).blockReason?.code, "validity");
  assert.equal((await review("cv", { signals, criteria: { validity_scope: "antecedents_only" } })).status, "pending_human");
  assert.equal((await review("cv", { signals: { issueDate: daysAgo(10) }, criteria: { validity_scope: "all_documents" } })).status, "pending_human");
});

test("salud 'siempre manual': solo se valida el formato y va a revisión humana", async () => {
  const result = await review("salud", { criteria: { health_certificate: "manual_always" } });
  assert.equal(result.status, "pending_human");
  assert.ok(result.alerts.some((alert) => alert.code === "manual_by_criteria"));
  assert.ok(result.agent.checks.filter((item) => item.id !== "format").every((item) => item.status === "not_evaluated"));
  assert.equal((await review("salud", { mimeType: "image/png", criteria: { health_certificate: "manual_always" } })).blockReason?.code, "format", "el formato sigue bloqueando");
});

test("salud 'porcentaje del plan': ISAPRE sin porcentaje avisa sin bloquear; con 'solo institución' no avisa", async () => {
  const withRule = await review("salud", { filename: "isapre-sin-porcentaje.pdf", criteria: { health_certificate: "plan_percentage" } });
  assert.equal(withRule.status, "pending_human");
  assert.ok(withRule.alerts.some((alert) => alert.code === "health_plan_review"));
  const providerOnly = await review("salud", { filename: "isapre-sin-porcentaje.pdf", criteria: { health_certificate: "provider_only" } });
  assert.ok(!providerOnly.alerts.some((alert) => alert.code === "health_plan_review"));
  const withPercentage = await review("salud", { filename: "isapre.pdf", criteria: { health_certificate: "plan_percentage" } });
  assert.ok(!withPercentage.alerts.some((alert) => alert.code === "health_plan_review"));
});

test("confianza en dos niveles: bajo 60 bloquea; entre 60 y 85 pasa con aviso; desde 85 pasa limpio", async () => {
  assert.equal((await review("cv", { signals: { confidence: 50 } })).blockReason?.code, "low_confidence");
  const medium = await review("cv", { signals: { confidence: 75 } });
  assert.equal(medium.status, "pending_human");
  assert.ok(medium.alerts.some((alert) => alert.code === "confidence_review"));
  assert.equal(checkStatus(medium, "legibility"), "review");
  const high = await review("cv", { signals: { confidence: 88 } });
  assert.equal(high.status, "pending_human");
  assert.ok(!high.alerts.some((alert) => alert.code === "confidence_review"));
});

test("la decisión final no se puede delegar: 'Aprobar' y 'Rechazar automáticamente' se ignoran", () => {
  assert.equal(agentCriteria({ human_review: "approve" }).human_review, "flag_human");
  assert.equal(agentCriteria({ human_review: "reject_auto" }).human_review, "flag_human");
  assert.deepEqual(normalizeTrainingAnswers({ human_review: "approve", validity_scope: "all_documents" }), { validity_scope: "all_documents" });
  const guardrail = trainingQuestions.find((question) => question.id === "human_review");
  assert.equal(guardrail.effect, "fixed");
  assert.deepEqual(guardrail.options.filter((option) => option.disabled).map((option) => option.id), ["approve", "reject_auto"]);
  assert.ok(trainingQuestions.every((question) => question.effect && question.effectLabel), "cada pregunta declara su efecto");
});

test("la entrega a contratación cambia según el criterio 'Resumen de ingreso'", () => {
  const request = { id: "req-1", audit: [{ action: "request_created" }] };
  const summary = { candidate: { name: "Camila Rojas", rut: "19.234.567-8" }, role: "Auxiliar", formName: "Ingreso", status: "ready_for_entry", readyForEntry: true, documents: [{ id: "cv" }] };
  const statusOnly = createHandoff({ request, summary, criteria: agentCriteria({ handoff_payload: "status_only" }) });
  assert.deepEqual(Object.keys(statusOnly.payload).sort(), ["candidate", "readyForEntry", "role", "status"]);
  assert.equal(statusOnly.payload.candidate.rut, undefined, "solo estado no lleva datos personales");
  assert.ok(createHandoff({ request, summary, criteria: agentCriteria({}) }).payload.documents);
  assert.deepEqual(createHandoff({ request, summary, criteria: agentCriteria({ handoff_payload: "full_audit" }) }).payload.audit, request.audit);
});

test("un documento ilegible se informa como ilegible aunque la lectura sugiera otro tipo de documento", async () => {
  const document = documents.find((entry) => entry.id === "photoCarnet");
  const person = { name: "Camila Andrea Rojas Pérez", rut: "15.432.876-9" };
  const analysis = await reviewDocument({ document, person, replacement: true, mimeType: "image/jpeg", fileSize: 15000, signals: { filename: "foto.jpg", detectedDocumentType: "otro", legibility: "poor", confidence: 60 } });
  assert.equal(analysis.status, "blocked");
  assert.equal(analysis.blockReason.code, "legibility");
});

test("una lectura bajo el umbral de confianza se informa como ilegible, que es lo que la persona puede corregir", async () => {
  const document = documents.find((entry) => entry.id === "antecedentes");
  const person = { name: "Camila Andrea Rojas Pérez", rut: "15.432.876-9" };
  const analysis = await reviewDocument({ document, person, replacement: true, mimeType: "application/pdf", fileSize: 15000, signals: { filename: "antecedentes.pdf", legibility: "poor", confidence: 40 } });
  assert.equal(analysis.blockReason.code, "legibility");
  assert.ok(analysis.alerts.some((alert) => alert.code === "low_confidence"));
});
