import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Verifica que el adaptador Anthropic (src/integrations/ocrAnthropic.js) nunca deje la carga
// en un estado roto: sin API key se usa el mock directamente, y si la API real rechaza la
// key (error de red real, sin mockear fetch) el resultado cae al mock en vez de romper el upload.

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
const serverEntry = path.join(currentDirectory, "../src/server.js");

async function waitForHealth(baseUrl, retries = 40) {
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

const pilotPassword = "clave-de-prueba-2026";

async function startServer(port, extraEnv, tempDir) {
  const serverProcess = spawn(process.execPath, [serverEntry], {
    env: { ...process.env, PORT: String(port), STORE_PATH: path.join(tempDir, "store.json"), UPLOADS_DIR: path.join(tempDir, "uploads"), ALLOWED_ORIGIN: "*", PILOT_RECRUITER_PASSWORD: pilotPassword, ...extraEnv },
    stdio: "pipe",
  });
  await waitForHealth(`http://localhost:${port}/api`);
  return serverProcess;
}

async function login(baseUrl) {
  const response = await fetch(`${baseUrl}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "maria.gonzalez@empresa.cl", password: pilotPassword }),
  });
  return (await response.json()).token;
}

async function createDispatchedRequest(baseUrl, authToken) {
  const authHeaders = { "Content-Type": "application/json", Authorization: `Bearer ${authToken}` };
  const created = await fetch(`${baseUrl}/requests`, {
    method: "POST",
    headers: authHeaders,
    body: JSON.stringify({ personId: "camila", profileId: "operativo", role: "Auxiliar de bodega" }),
  });
  const { request } = await created.json();
  await fetch(`${baseUrl}/requests/${request.id}/dispatch`, { method: "POST", headers: authHeaders, body: JSON.stringify({ channel: "email" }) });
  await fetch(`${baseUrl}/candidate/${request.token}/consent`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dataProcessing: true, automatedReview: true }) });
  return request;
}

test("OCR_PROVIDER=anthropic sin ANTHROPIC_API_KEY usa el mock directamente (no intenta llamar a la API)", async () => {
  const port = 4996;
  const baseUrl = `http://localhost:${port}/api`;
  const tempDir = await mkdtemp(path.join(tmpdir(), "nexo-ocr-test-"));
  const serverProcess = await startServer(port, { OCR_PROVIDER: "anthropic" }, tempDir);
  try {
    const authToken = await login(baseUrl);
    const request = await createDispatchedRequest(baseUrl, authToken);
    const fileContent = Buffer.from("%PDF-1.4 cv de prueba\n").toString("base64");
    const response = await fetch(`${baseUrl}/requests/${request.id}/documents/cv/upload`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ filename: "cv.pdf", mimeType: "application/pdf", fileSize: Buffer.byteLength("%PDF-1.4 cv de prueba\n"), fileContent }),
    });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.document.status, "received");
    assert.equal(body.analysis.mode, "adapter_pending");
  } finally {
    serverProcess.kill();
    await rm(tempDir, { recursive: true, force: true });
  }
});

test("una API key inválida deja el documento en revisión humana con el aviso a la vista, sin romper la carga ni inventar una lectura", async () => {
  const port = 4995;
  const baseUrl = `http://localhost:${port}/api`;
  const tempDir = await mkdtemp(path.join(tmpdir(), "nexo-ocr-test-"));
  const serverProcess = await startServer(port, { OCR_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "sk-ant-clave-invalida-de-prueba" }, tempDir);
  try {
    const authToken = await login(baseUrl);
    const request = await createDispatchedRequest(baseUrl, authToken);
    const fileContent = Buffer.from("%PDF-1.4 cv de prueba\n").toString("base64");
    const response = await fetch(`${baseUrl}/requests/${request.id}/documents/cv/upload`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ filename: "cv.pdf", mimeType: "application/pdf", fileSize: Buffer.byteLength("%PDF-1.4 cv de prueba\n"), fileContent }),
    });
    assert.equal(response.status, 200, "el error real de Anthropic no debe propagarse como 500");
    const body = await response.json();
    assert.equal(body.analysis.mode, "ai_unavailable");
    assert.equal(body.document.status, "received");
    assert.equal(body.document.reviewStatus, "pending_human");
    assert.ok(body.analysis.alerts.some((alert) => alert.code === "ai_unavailable"), "falta el aviso de IA no disponible");
    assert.ok(body.analysis.agent.checks.filter((item) => item.id !== "format").every((item) => item.status === "not_evaluated"), "no debe haber controles de contenido evaluados sin lectura real");
  } finally {
    serverProcess.kill();
    await rm(tempDir, { recursive: true, force: true });
  }
});
