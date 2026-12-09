import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Cubre el login de Reclutamiento: contrato de auth, rechazo de credenciales invalidas,
// que las rutas de Reclutamiento exijan sesion, que las rutas del candidato NO la exijan,
// y que logout invalide el token realmente (no solo devuelva 200).

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
const serverEntry = path.join(currentDirectory, "../src/server.js");
const port = 4994;
const baseUrl = `http://localhost:${port}/api`;
const email = "maria.gonzalez@empresa.cl";
const password = "clave-de-prueba-2026";

let serverProcess;
let tempDir;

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

before(async () => {
  tempDir = await mkdtemp(path.join(tmpdir(), "nexo-auth-test-"));
  serverProcess = spawn(process.execPath, [serverEntry], {
    env: { ...process.env, PORT: String(port), STORE_PATH: path.join(tempDir, "store.json"), UPLOADS_DIR: path.join(tempDir, "uploads"), ALLOWED_ORIGIN: "*", PILOT_RECRUITER_PASSWORD: password },
    stdio: "pipe",
  });
  await waitForHealth();
});

after(async () => {
  serverProcess.kill();
  await rm(tempDir, { recursive: true, force: true });
});

async function login(body) {
  const response = await fetch(`${baseUrl}/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { status: response.status, body: await response.json() };
}

test("login con credenciales correctas devuelve un token y los datos públicos del reclutador", async () => {
  const { status, body } = await login({ email, password });
  assert.equal(status, 200);
  assert.ok(body.token && body.token.length > 20);
  assert.equal(body.recruiter.email, email);
  assert.equal(body.recruiter.passwordHash, undefined, "el hash de la contraseña nunca debe salir en la respuesta");
});

test("login rechaza una contraseña incorrecta", async () => {
  const { status } = await login({ email, password: "contraseña-equivocada" });
  assert.equal(status, 401);
});

test("login rechaza un correo que no existe", async () => {
  const { status } = await login({ email: "no-existe@empresa.cl", password });
  assert.equal(status, 401);
});

test("una ruta de Reclutamiento sin token responde 401", async () => {
  const response = await fetch(`${baseUrl}/requests`);
  assert.equal(response.status, 401);
});

test("una ruta de Reclutamiento con un token inventado responde 401", async () => {
  const response = await fetch(`${baseUrl}/requests`, { headers: { Authorization: "Bearer token-que-no-existe" } });
  assert.equal(response.status, 401);
});

test("una ruta de Reclutamiento con el token real responde 200", async () => {
  const { body } = await login({ email, password });
  const response = await fetch(`${baseUrl}/requests`, { headers: { Authorization: `Bearer ${body.token}` } });
  assert.equal(response.status, 200);
});

test("las rutas del candidato (link y carga) NO exigen sesión de Reclutamiento", async () => {
  const { body: session } = await login({ email, password });
  const created = await fetch(`${baseUrl}/requests`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.token}` }, body: JSON.stringify({ personId: "camila", profileId: "operativo" }) });
  const { request } = await created.json();

  const candidateView = await fetch(`${baseUrl}/candidate/${request.token}`);
  assert.equal(candidateView.status, 200, "el link del candidato debe funcionar sin Authorization");

  const consent = await fetch(`${baseUrl}/candidate/${request.token}/consent`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dataProcessing: true, automatedReview: true }) });
  assert.equal(consent.status, 200, "el consentimiento se da desde el link, sin Authorization");

  const upload = await fetch(`${baseUrl}/requests/${request.id}/documents/cv/upload`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ filename: "cv.pdf", mimeType: "application/pdf", fileSize: 1000 }),
  });
  assert.equal(upload.status, 200, "la carga del candidato debe funcionar sin Authorization");
});

test("logout invalida el token: usarlo despues responde 401, no 200", async () => {
  const { body } = await login({ email, password });
  const logout = await fetch(`${baseUrl}/auth/logout`, { method: "POST", headers: { Authorization: `Bearer ${body.token}` } });
  assert.equal(logout.status, 200);
  const afterLogout = await fetch(`${baseUrl}/requests`, { headers: { Authorization: `Bearer ${body.token}` } });
  assert.equal(afterLogout.status, 401, "el token debe quedar inválido después de logout");
});

test("el preflight CORS permite el header Authorization (si no, el navegador bloquea toda ruta autenticada)", async () => {
  // node:fetch no aplica el modelo de seguridad CORS del navegador, así que esto no falla
  // solo por mandar el header: hay que leer Access-Control-Allow-Headers explícitamente,
  // que es lo que un browser real revisa antes de dejar pasar la petición.
  const response = await fetch(`${baseUrl}/requests`, { method: "OPTIONS" });
  const allowHeaders = response.headers.get("access-control-allow-headers") || "";
  assert.ok(allowHeaders.toLowerCase().includes("authorization"), `Access-Control-Allow-Headers no incluye Authorization: "${allowHeaders}"`);
});

test("GET /api/auth/session confirma la identidad del reclutador logueado", async () => {
  const { body } = await login({ email, password });
  const response = await fetch(`${baseUrl}/auth/session`, { headers: { Authorization: `Bearer ${body.token}` } });
  assert.equal(response.status, 200);
  const session = await response.json();
  assert.equal(session.recruiter.email, email);
});
