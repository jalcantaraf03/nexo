import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { canGoogleRecruiterSignIn } from "../src/domain/auth.js";

// Cubre lo que se puede probar sin una cuenta real de Google (no hay forma de generar un
// id_token valido en un test automatizado): que el endpoint este apagado sin GOOGLE_CLIENT_ID,
// que rechace un body sin credential, y que un credential invalido sea rechazado por una
// llamada REAL a la API de Google (mismo patron que test/ocr-anthropic.test.js), no mockeada.
// El camino feliz (login real con Google) se prueba a mano, ver README.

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

async function startServer(port, extraEnv, tempDir) {
  const serverProcess = spawn(process.execPath, [serverEntry], {
    env: { ...process.env, PORT: String(port), STORE_PATH: path.join(tempDir, "store.json"), UPLOADS_DIR: path.join(tempDir, "uploads"), ALLOWED_ORIGIN: "*", ...extraEnv },
    stdio: "pipe",
  });
  await waitForHealth(`http://localhost:${port}/api`);
  return serverProcess;
}

test("sin GOOGLE_CLIENT_ID, el endpoint responde 503 (no intenta llamar a Google)", async () => {
  const port = 4993;
  const baseUrl = `http://localhost:${port}/api`;
  const tempDir = await mkdtemp(path.join(tmpdir(), "nexo-google-test-"));
  const serverProcess = await startServer(port, {}, tempDir);
  try {
    const response = await fetch(`${baseUrl}/auth/google`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ credential: "cualquier-cosa" }) });
    assert.equal(response.status, 503);
  } finally {
    serverProcess.kill();
    await rm(tempDir, { recursive: true, force: true });
  }
});

test("con GOOGLE_CLIENT_ID configurado, un body sin credential responde 400", async () => {
  const port = 4992;
  const baseUrl = `http://localhost:${port}/api`;
  const tempDir = await mkdtemp(path.join(tmpdir(), "nexo-google-test-"));
  const serverProcess = await startServer(port, { GOOGLE_CLIENT_ID: "test-client-id.apps.googleusercontent.com" }, tempDir);
  try {
    const response = await fetch(`${baseUrl}/auth/google`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({}) });
    assert.equal(response.status, 400);
  } finally {
    serverProcess.kill();
    await rm(tempDir, { recursive: true, force: true });
  }
});

test("un credential inválido es rechazado por una llamada real a la API de Google (401), no crashea el server", async () => {
  const port = 4991;
  const baseUrl = `http://localhost:${port}/api`;
  const tempDir = await mkdtemp(path.join(tmpdir(), "nexo-google-test-"));
  const serverProcess = await startServer(port, { GOOGLE_CLIENT_ID: "test-client-id.apps.googleusercontent.com" }, tempDir);
  try {
    const response = await fetch(`${baseUrl}/auth/google`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ credential: "esto-no-es-un-jwt-real-de-google" }) });
    assert.equal(response.status, 401, "un credential invalido no debe crear sesion");
    const health = await fetch(`${baseUrl}/health`);
    assert.equal(health.status, 200, "el server debe seguir respondiendo despues del rechazo");
  } finally {
    serverProcess.kill();
    await rm(tempDir, { recursive: true, force: true });
  }
});

// canGoogleRecruiterSignIn es fail-closed por diseño: no depende de que
// GOOGLE_ALLOWED_DOMAIN este seteada para rechazar cuentas nuevas no reconocidas
// (antes, si esa env quedaba vacia, CUALQUIER cuenta de Google se auto-provisionaba
// con acceso completo de reclutador).

test("un email que ya es reclutador puede entrar aunque no haya dominio permitido configurado", () => {
  const allowed = canGoogleRecruiterSignIn({ email: "cualquiera@gmail.com", allowedDomain: "", recruiterExists: true });
  assert.equal(allowed, true);
});

test("un email nuevo NO se auto-provisiona si no hay dominio permitido configurado", () => {
  const allowed = canGoogleRecruiterSignIn({ email: "cualquiera@gmail.com", allowedDomain: "", recruiterExists: false });
  assert.equal(allowed, false);
});

test("un email nuevo NO se auto-provisiona si no hay dominio permitido configurado (undefined)", () => {
  const allowed = canGoogleRecruiterSignIn({ email: "cualquiera@gmail.com", allowedDomain: undefined, recruiterExists: false });
  assert.equal(allowed, false);
});

test("un email nuevo se auto-provisiona si el dominio permitido coincide", () => {
  const allowed = canGoogleRecruiterSignIn({ email: "persona@empresa.cl", allowedDomain: "empresa.cl", recruiterExists: false });
  assert.equal(allowed, true);
});

test("un email nuevo NO se auto-provisiona si el dominio permitido está seteado pero no coincide", () => {
  const allowed = canGoogleRecruiterSignIn({ email: "persona@gmail.com", allowedDomain: "empresa.cl", recruiterExists: false });
  assert.equal(allowed, false);
});

test("la comparación de dominio no distingue mayúsculas/minúsculas", () => {
  const allowed = canGoogleRecruiterSignIn({ email: "Persona@Empresa.CL", allowedDomain: "empresa.cl", recruiterExists: false });
  assert.equal(allowed, true);
});
