import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Consentimiento de datos personales (Ley 19.628, art. 4) antes de la carga, sobre una instancia real del backend.

const serverEntry = path.join(path.dirname(fileURLToPath(import.meta.url)), "../src/server.js");
const port = 4979;
const baseUrl = `http://localhost:${port}/api`;
let serverProcess;
let tempDir;
let authToken;

const headers = () => ({ "Content-Type": "application/json", Authorization: `Bearer ${authToken}` });

before(async () => {
  tempDir = await mkdtemp(path.join(tmpdir(), "nexo-consent-"));
  serverProcess = spawn(process.execPath, [serverEntry], {
    env: { ...process.env, PORT: String(port), STORE_PATH: path.join(tempDir, "store.json"), UPLOADS_DIR: path.join(tempDir, "uploads"), ALLOWED_ORIGIN: "*", PILOT_RECRUITER_PASSWORD: "clave-de-prueba-2026" },
    stdio: ["ignore", "inherit", "inherit"],
  });
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try { if ((await fetch(`${baseUrl}/health`)).ok) break; } catch { /* aún no arranca */ }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const login = await fetch(`${baseUrl}/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "maria.gonzalez@empresa.cl", password: "clave-de-prueba-2026" }) });
  authToken = (await login.json()).token;
});

after(async () => {
  serverProcess.kill();
  await rm(tempDir, { recursive: true, force: true });
});

const json = { "Content-Type": "application/json" };
const consentBody = (overrides = {}) => JSON.stringify({ dataProcessing: true, automatedReview: true, ...overrides });

async function createRequest() {
  const created = await fetch(`${baseUrl}/requests`, { method: "POST", headers: headers(), body: JSON.stringify({ personId: "camila", profileId: "operativo", role: "Auxiliar de bodega" }) });
  assert.equal(created.status, 201);
  return (await created.json()).request;
}

const uploadCv = (request) => fetch(`${baseUrl}/requests/${request.id}/documents/cv/upload`, { method: "POST", headers: json, body: JSON.stringify({ filename: "cv.pdf", mimeType: "application/pdf", fileSize: 180000 }) });

test("sin consentimiento la API no recibe documentos (428) y el link lo informa como pendiente", async () => {
  const request = await createRequest();
  const view = await (await fetch(`${baseUrl}/candidate/${request.token}`)).json();
  assert.equal(view.request.privacyConsentAt, null);
  const upload = await uploadCv(request);
  assert.equal(upload.status, 428);
  const body = await upload.json();
  assert.equal(body.code, "privacy_consent_required");
  const after = await (await fetch(`${baseUrl}/requests/${request.id}`, { headers: headers() })).json();
  assert.equal(after.request.documents.find((document) => document.id === "cv").status, "pending", "el documento no se toca");
});

test("las dos autorizaciones son obligatorias: si falta una responde 400 y no registra nada", async () => {
  const request = await createRequest();
  for (const missing of ["dataProcessing", "automatedReview"]) {
    const response = await fetch(`${baseUrl}/candidate/${request.token}/consent`, { method: "POST", headers: json, body: consentBody({ [missing]: false }) });
    assert.equal(response.status, 400);
    assert.deepEqual((await response.json()).missing, [missing]);
  }
  const after = await (await fetch(`${baseUrl}/requests/${request.id}`, { headers: headers() })).json();
  assert.ok(!after.request.audit.some((event) => event.action === "privacy_consent_accepted"));
});

test("aceptar deja fecha y versión, un solo evento de auditoría (idempotente) y habilita la carga", async () => {
  const request = await createRequest();
  const first = await fetch(`${baseUrl}/candidate/${request.token}/consent`, { method: "POST", headers: json, body: consentBody() });
  assert.equal(first.status, 200);
  const accepted = (await first.json()).request;
  assert.ok(accepted.privacyConsentAt);
  assert.equal(accepted.privacyConsentVersion, "2026-12-06");
  const second = await (await fetch(`${baseUrl}/candidate/${request.token}/consent`, { method: "POST", headers: json, body: consentBody() })).json();
  assert.equal(second.request.privacyConsentAt, accepted.privacyConsentAt, "aceptar de nuevo no cambia la fecha");
  const view = await (await fetch(`${baseUrl}/candidate/${request.token}`)).json();
  assert.equal(view.request.privacyConsentAt, accepted.privacyConsentAt, "el link recuerda el consentimiento");
  const upload = await uploadCv(request);
  assert.equal(upload.status, 200);
  const after = await (await fetch(`${baseUrl}/requests/${request.id}`, { headers: headers() })).json();
  const events = after.request.audit.filter((event) => event.action === "privacy_consent_accepted");
  assert.equal(events.length, 1);
  assert.equal(events[0].actor, "candidate");
  assert.equal(events[0].version, "2026-12-06");
});

test("un link inexistente o revocado no registra consentimiento", async () => {
  const missing = await fetch(`${baseUrl}/candidate/token-que-no-existe/consent`, { method: "POST", headers: json, body: consentBody() });
  assert.equal(missing.status, 404);
  const request = await createRequest();
  await fetch(`${baseUrl}/requests/${request.id}/revoke`, { method: "POST", headers: headers() });
  const revoked = await fetch(`${baseUrl}/candidate/${request.token}/consent`, { method: "POST", headers: json, body: consentBody() });
  assert.equal(revoked.status, 410);
});
