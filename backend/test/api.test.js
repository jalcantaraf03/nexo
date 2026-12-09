import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Cubre la Tabla 8 (CP-01 a CP-12) del informe de avance sobre una instancia real del backend,
// aislada del store.json de demostración mediante STORE_PATH y un puerto propio.

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
const serverEntry = path.join(currentDirectory, "../src/server.js");
const port = 4999;
const baseUrl = `http://localhost:${port}/api`;

let serverProcess;
let tempDir;
let authToken;

async function waitForHealth(retries = 40) {
  for (let attempt = 0; attempt < retries; attempt += 1) {
    try {
      const response = await fetch(`${baseUrl}/health`);
      if (response.ok) return;
    } catch {
      // el servidor todavía no acepta conexiones
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("El backend de prueba no respondió /api/health a tiempo.");
}

function authHeaders() {
  return { "Content-Type": "application/json", Authorization: `Bearer ${authToken}` };
}

before(async () => {
  tempDir = await mkdtemp(path.join(tmpdir(), "nexo-test-"));
  serverProcess = spawn(process.execPath, [serverEntry], {
    env: { ...process.env, PORT: String(port), STORE_PATH: path.join(tempDir, "store.json"), UPLOADS_DIR: path.join(tempDir, "uploads"), ALLOWED_ORIGIN: "*", PILOT_RECRUITER_PASSWORD: "clave-de-prueba-2026" },
    stdio: ["ignore", "inherit", "inherit"],
  });
  await waitForHealth();
  const login = await fetch(`${baseUrl}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "maria.gonzalez@empresa.cl", password: "clave-de-prueba-2026" }),
  });
  const loginBody = await login.json();
  authToken = loginBody.token;
});

after(async () => {
  serverProcess.kill();
  await rm(tempDir, { recursive: true, force: true });
});

async function createDispatchedRequest() {
  const created = await fetch(`${baseUrl}/requests`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ personId: "camila", profileId: "operativo", role: "Auxiliar de bodega" }),
  });
  assert.equal(created.status, 201);
  const { request } = await created.json();
  await fetch(`${baseUrl}/requests/${request.id}/dispatch`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ channel: "email" }),
  });
  // La persona acepta el tratamiento de sus datos en la primera pantalla del link (Ley 19.628); sin eso la carga responde 428.
  await fetch(`${baseUrl}/candidate/${request.token}/consent`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dataProcessing: true, automatedReview: true }) });
  return request;
}

function uploadPayload(documentId, overrides = {}) {
  return {
    filename: overrides.filename || `${documentId}.pdf`,
    mimeType: overrides.mimeType || "application/pdf",
    fileSize: overrides.fileSize || 180000,
    fileContent: overrides.fileContent,
    ...overrides.signals,
  };
}

async function upload(requestId, documentId, overrides = {}) {
  const response = await fetch(`${baseUrl}/requests/${requestId}/documents/${documentId}/upload`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(uploadPayload(documentId, overrides)),
  });
  return { status: response.status, body: await response.json() };
}

test("CP-01 archivo correcto de documento PDF queda received y pendiente de revisión humana", async () => {
  const request = await createDispatchedRequest();
  const { status, body } = await upload(request.id, "cv");
  assert.equal(status, 200);
  assert.equal(body.document.status, "received");
  assert.equal(body.document.reviewStatus, "pending_human");
});

test("CP-02 documento equivocado bloquea el expediente con blocked_wrong_document", async () => {
  const request = await createDispatchedRequest();
  const { status, body } = await upload(request.id, "cv", { filename: "otro-documento.pdf" });
  assert.equal(status, 200);
  assert.equal(body.document.status, "blocked_wrong_document");
  assert.equal(body.request.status, "blocked");
});

test("CP-03 nombre o RUT distinto bloquea por blocked_identity_mismatch", async () => {
  const request = await createDispatchedRequest();
  const { body } = await upload(request.id, "cv", { filename: "otra-persona.pdf" });
  assert.equal(body.document.status, "blocked_identity_mismatch");
});

test("CP-04 certificado de antecedentes vencido bloquea por blocked_expired", async () => {
  const request = await createDispatchedRequest();
  const { body } = await upload(request.id, "antecedentes", { filename: "certificado-vencido.pdf" });
  assert.equal(body.document.status, "blocked_expired");
});

test("CP-05 archivo ilegible bloquea por baja confianza", async () => {
  const request = await createDispatchedRequest();
  const { body } = await upload(request.id, "cv", { filename: "documento-ilegible.pdf" });
  assert.ok(["blocked_illegible", "blocked_low_confidence"].includes(body.document.status), `status inesperado: ${body.document.status}`);
});

test("CP-06 reverso faltante bloquea por blocked_missing_page", async () => {
  const request = await createDispatchedRequest();
  const { body } = await upload(request.id, "identity", { filename: "cedula-reverso-faltante.pdf" });
  assert.equal(body.document.status, "blocked_missing_page");
});

test("CP-07 archivo con amenaza simulada bloquea por blocked_malware", async () => {
  const request = await createDispatchedRequest();
  const { body } = await upload(request.id, "cv", { filename: "archivo-malware.pdf" });
  assert.equal(body.document.status, "blocked_malware");
});

test("CP-08 mientras el expediente está bloqueado, cargar otro requisito devuelve 423 Locked", async () => {
  const request = await createDispatchedRequest();
  const blocking = await upload(request.id, "cv", { filename: "otro-documento.pdf" });
  assert.equal(blocking.body.document.status, "blocked_wrong_document");
  const { status, body } = await upload(request.id, "identity");
  assert.equal(status, 423);
  assert.equal(body.code, "CANDIDATE_BLOCKED");
  assert.equal(body.canReplaceOnlyDocumentId, "cv");
});

test("CP-09 el reemplazo correcto del documento bloqueado reactiva el expediente (collecting)", async () => {
  const request = await createDispatchedRequest();
  await upload(request.id, "cv", { filename: "otro-documento.pdf" });
  const replaced = await upload(request.id, "cv");
  assert.equal(replaced.status, 200);
  assert.equal(replaced.body.document.status, "received");
  assert.equal(replaced.body.request.status, "collecting");
  assert.equal(replaced.body.candidateBlock, null);
});

test("CP-10 el handoff se rechaza si hay documentos pendientes, bloqueados o en revisión", async () => {
  const request = await createDispatchedRequest();
  const response = await fetch(`${baseUrl}/requests/${request.id}/handoff`, { method: "POST", headers: authHeaders() });
  assert.equal(response.status, 409);
});

test("CP-11 el handoff se acepta y es idempotente cuando el expediente está completo y revisado", async () => {
  const request = await createDispatchedRequest();
  for (const document of request.documents) {
    const mimeType = document.type.includes("JPG") ? "image/jpeg" : "application/pdf";
    // La cédula y el certificado de antecedentes simulan una alerta en el primer intento
    // (igual que en el store de demostración); se resuelven como reemplazo antes de revisar.
    let result = await upload(request.id, document.id, { mimeType });
    if (result.body.document?.status?.startsWith("blocked_")) {
      result = await upload(request.id, document.id, { mimeType });
    }
    assert.equal(result.body.document.status, "received", `documento ${document.id} no quedó received: ${result.body.document.status}`);
    await fetch(`${baseUrl}/requests/${request.id}/documents/${document.id}/review`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ decision: "approved" }),
    });
  }
  const first = await fetch(`${baseUrl}/requests/${request.id}/handoff`, { method: "POST", headers: authHeaders() });
  assert.equal(first.status, 200);
  const firstBody = await first.json();
  assert.ok(firstBody.handoff.id);

  const second = await fetch(`${baseUrl}/requests/${request.id}/handoff`, { method: "POST", headers: authHeaders() });
  assert.equal(second.status, 200);
  const secondBody = await second.json();
  assert.equal(secondBody.handoff.id, firstBody.handoff.id, "el handoff repetido no debe crear un segundo envío");
});

test("el archivo real (fileContent en base64) queda persistido en disco, no solo la metadata", async () => {
  const { readFile } = await import("node:fs/promises");
  const request = await createDispatchedRequest();
  const contents = "%PDF-1.4 contenido real de prueba para el prerequisito de OCR\n";
  const fileContent = Buffer.from(contents).toString("base64");
  const { status, body } = await upload(request.id, "cv", { fileSize: Buffer.byteLength(contents), fileContent });
  assert.equal(status, 200);
  assert.equal(body.storage.status, "stored");
  assert.equal(body.storage.bytesStored, Buffer.byteLength(contents));
  const storedPath = path.join(tempDir, "uploads", body.storage.key);
  const storedContents = await readFile(storedPath, "utf8");
  assert.equal(storedContents, contents);
});

test("Reclutamiento descarga el archivo subido con sesión; sin sesión 401, sin archivo 404", async () => {
  const request = await createDispatchedRequest();
  const contents = "%PDF-1.4 archivo que Reclutamiento debe poder abrir\n";
  await upload(request.id, "cv", { fileSize: Buffer.byteLength(contents), fileContent: Buffer.from(contents).toString("base64") });
  const fileUrl = `${baseUrl}/requests/${request.id}/documents/cv/file`;

  const withSession = await fetch(fileUrl, { headers: authHeaders() });
  assert.equal(withSession.status, 200);
  assert.equal(withSession.headers.get("content-type"), "application/pdf");
  assert.equal(await withSession.text(), contents);

  const withoutSession = await fetch(fileUrl);
  assert.equal(withoutSession.status, 401);

  const notUploaded = await fetch(`${baseUrl}/requests/${request.id}/documents/identity/file`, { headers: authHeaders() });
  assert.equal(notUploaded.status, 404);
});

test("el link público y la respuesta de la carga no exponen RUT, contacto, auditoría ni lo extraído", async () => {
  const request = await createDispatchedRequest();
  await upload(request.id, "cv");
  const portal = await (await fetch(`${baseUrl}/candidate/${request.token}`)).json();
  const { body: uploaded } = await upload(request.id, "afp-afiliacion");
  for (const payload of [portal.request, uploaded.request]) {
    const text = JSON.stringify(payload);
    assert.ok(!text.includes(request.person.rut), "no debe incluir el RUT");
    assert.ok(!text.includes(request.person.email), "no debe incluir el correo");
    for (const field of ["audit", "notificationDeliveries", "token", "handoff"]) assert.equal(payload[field], undefined, `no debe incluir ${field}`);
    assert.deepEqual(Object.keys(payload.person), ["name"]);
    for (const document of payload.documents) {
      assert.equal(document.extracted, undefined, "no debe incluir lo extraído por el agente");
      assert.equal(document.analysis, undefined, "no debe incluir el análisis");
    }
  }
  assert.equal(portal.request.documents.find((document) => document.id === "cv").status, "received", "el portal sigue viendo el estado de cada documento");
});

test("el criterio guardado en 'Entrenar agente' cambia la decisión de la carga siguiente", async () => {
  const save = (answers) => fetch(`${baseUrl}/agent/training`, { method: "POST", headers: authHeaders(), body: JSON.stringify({ answers }) });
  try {
    const before = await createDispatchedRequest();
    const blocked = await upload(before.id, "identity", { filename: "cedula-reverso-faltante.pdf" });
    assert.equal(blocked.body.document.status, "blocked_missing_page");

    assert.equal((await save({ identity_format: "front_only", human_review: "approve" })).status, 200);
    const saved = await (await fetch(`${baseUrl}/agent/training`, { headers: authHeaders() })).json();
    assert.deepEqual(saved.training.answers, { identity_format: "front_only" }, "'Aprobar' no se guarda");

    const after = await createDispatchedRequest();
    const accepted = await upload(after.id, "identity", { filename: "cedula-reverso-faltante.pdf" });
    assert.equal(accepted.body.document.status, "received");
    assert.equal(accepted.body.analysis.agent.criteria.identity_format, "front_only");
    assert.ok(accepted.body.analysis.alerts.some((alert) => alert.code === "missing_back_review"));
  } finally {
    await save({});
  }
});

test("el estado de servicios dice en palabras qué está activo y qué falta", async () => {
  const { integrations } = await (await fetch(`${baseUrl}/integrations/status`, { headers: authHeaders() })).json();
  const byId = Object.fromEntries(integrations.services.map((service) => [service.id, service]));
  assert.deepEqual(Object.keys(byId), ["ai", "files", "whatsapp", "email", "sheets", "handoff", "antivirus"]);
  assert.equal(byId.ai.state, "pending", "sin key la lectura es simulada");
  assert.match(byId.ai.detail, /key de Anthropic/);
  assert.equal(byId.whatsapp.state, "out_of_scope", "sin cuenta de Meta conectada, WhatsApp figura retirado del piloto");
  assert.equal(byId.email.state, "pending", "sin key de Resend el correo solo se registra");
  assert.match(byId.email.detail, /Resend/);
  assert.equal(byId.sheets.state, "pending");
  assert.equal(byId.antivirus.state, "out_of_scope");
  assert.equal(integrations.criteria.human_review, "flag_human", "también informa los criterios vigentes del agente");
});

test("el upload rechaza fileContent cuyo tamaño no coincide con fileSize declarado", async () => {
  const request = await createDispatchedRequest();
  const fileContent = Buffer.from("contenido corto").toString("base64");
  const { status } = await upload(request.id, "cv", { fileSize: 999999, fileContent });
  assert.equal(status, 400);
});

test("el upload sigue funcionando sin fileContent (compatibilidad hacia atrás)", async () => {
  const request = await createDispatchedRequest();
  const { status, body } = await upload(request.id, "cv");
  assert.equal(status, 200);
  assert.equal(body.storage.status, "registered");
  assert.equal(body.storage.bytesStored, 0);
});

test("CP-12 un link revocado responde 410 y no permite cargar documentos", async () => {
  const request = await createDispatchedRequest();
  const revoke = await fetch(`${baseUrl}/requests/${request.id}/revoke`, { method: "POST", headers: authHeaders() });
  assert.equal(revoke.status, 200);
  const { status } = await upload(request.id, "cv");
  assert.equal(status, 410);
});

async function closeRequest(requestId) {
  const response = await fetch(`${baseUrl}/requests/${requestId}`, { method: "PATCH", headers: authHeaders(), body: JSON.stringify({ status: "closed" }) });
  assert.equal(response.status, 200);
}

async function getRequest(requestId) {
  const response = await fetch(`${baseUrl}/requests/${requestId}`, { headers: authHeaders() });
  assert.equal(response.status, 200);
  return (await response.json()).request;
}

test("una solicitud cerrada (entregada a contratación) rechaza subidas con 409 y no cambia el documento", async () => {
  const request = await createDispatchedRequest();
  await closeRequest(request.id);
  const { status, body } = await upload(request.id, "cv");
  assert.equal(status, 409);
  assert.match(body.message, /ya fue entregado a contratación/);
  const after = await getRequest(request.id);
  assert.equal(after.documents.find((item) => item.id === "cv").status, "pending");
});

test("dispatch sobre una solicitud cerrada responde 409 y no la reabre", async () => {
  const request = await createDispatchedRequest();
  await closeRequest(request.id);
  const response = await fetch(`${baseUrl}/requests/${request.id}/dispatch`, { method: "POST", headers: authHeaders(), body: JSON.stringify({ channel: "email" }) });
  assert.equal(response.status, 409);
  const after = await getRequest(request.id);
  assert.equal(after.status, "closed");
});

test("dos subidas simultáneas a documentos distintos de la misma solicitud quedan guardadas las dos", async () => {
  const request = await createDispatchedRequest();
  const [first, second] = await Promise.all([upload(request.id, "cv"), upload(request.id, "salud")]);
  assert.equal(first.status, 200);
  assert.equal(second.status, 200);
  const after = await getRequest(request.id);
  for (const id of ["cv", "salud"]) {
    assert.ok(after.documents.find((item) => item.id === id).uploadedAt, `el documento ${id} se perdió por una carrera de escritura`);
  }
});
