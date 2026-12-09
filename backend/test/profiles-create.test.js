import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Plantillas nuevas desde el panel (POST /api/profiles) sobre una instancia real del backend.

const serverEntry = path.join(path.dirname(fileURLToPath(import.meta.url)), "../src/server.js");
const port = 4988;
const baseUrl = `http://localhost:${port}/api`;
let serverProcess;
let tempDir;
let authToken;

const headers = () => ({ "Content-Type": "application/json", Authorization: `Bearer ${authToken}` });

before(async () => {
  tempDir = await mkdtemp(path.join(tmpdir(), "nexo-people-"));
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
test("crear una plantilla: valida, se guarda, aparece en la lista y sirve para una solicitud", async () => {
  const name = `Plantilla de prueba ${Date.now()}`;
  const created = await fetch(`${baseUrl}/profiles`, { method: "POST", headers: headers(), body: JSON.stringify({ name, roles: ["Operador de prueba"], documentIds: ["antecedentes", "identity"] }) });
  assert.equal(created.status, 201);
  const { profile } = await created.json();
  assert.equal(profile.name, name);
  assert.deepEqual(profile.documentIds, ["antecedentes", "identity"]);
  assert.equal(profile.version, "v1.0");
  const list = await (await fetch(`${baseUrl}/profiles`, { headers: headers() })).json();
  assert.ok(list.profiles.some((item) => item.id === profile.id && item.documentIds.length === 2));
  const person = await (await fetch(`${baseUrl}/people`, { method: "POST", headers: headers(), body: JSON.stringify({ name: "Persona Plantilla", rut: "11.111.111-1", email: `plantilla.${Date.now()}@correo.test`, role: "Operador de prueba" }) })).json();
  const personId = person.id || person.person?.id;
  const request = await fetch(`${baseUrl}/requests`, { method: "POST", headers: headers(), body: JSON.stringify({ personId, profileId: profile.id, role: "Operador de prueba" }) });
  assert.equal(request.status, 201);
  assert.equal((await request.json()).request.documents.length, 2);
});

test("crear una plantilla sin nombre, sin cargos o sin documentos responde 400", async () => {
  for (const payload of [{ name: "ab", roles: ["x"], documentIds: ["identity"] }, { name: "Sin cargos", roles: [], documentIds: ["identity"] }, { name: "Sin documentos", roles: ["x"], documentIds: ["no-existe"] }]) {
    const response = await fetch(`${baseUrl}/profiles`, { method: "POST", headers: headers(), body: JSON.stringify(payload) });
    assert.equal(response.status, 400);
  }
});

test("crear una plantilla exige sesión", async () => {
  const response = await fetch(`${baseUrl}/profiles`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "Sin sesión", roles: ["x"], documentIds: ["identity"] }) });
  assert.equal(response.status, 401);
});
