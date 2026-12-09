import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { rutCheckDigit } from "../src/domain/people.js";

// Alta de personas desde el panel (POST /api/people) sobre una instancia real del backend.

const serverEntry = path.join(path.dirname(fileURLToPath(import.meta.url)), "../src/server.js");
const port = 4989;
const baseUrl = `http://localhost:${port}/api`;
let serverProcess;
let tempDir;
let authToken;

const headers = () => ({ "Content-Type": "application/json", Authorization: `Bearer ${authToken}` });

// RUT válido y distinto en cada corrida, para no chocar con lo que dejó una corrida anterior en la base.
function freshRut() {
  const body = String(30000000 + Math.floor(Math.random() * 9000000));
  return `${body}${rutCheckDigit(body)}`;
}
const freshEmail = () => `prueba.${Date.now()}.${Math.floor(Math.random() * 1e6)}@correo.test`;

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

const post = (body, withAuth = true) => fetch(`${baseUrl}/people`, { method: "POST", headers: withAuth ? headers() : { "Content-Type": "application/json" }, body: JSON.stringify(body) });

test("sin sesión no se puede agregar una persona", async () => {
  const response = await post({ name: "Ana Soto", email: freshEmail(), rut: freshRut() }, false);
  assert.equal(response.status, 401);
});

test("agregar una persona válida responde 201, queda en la lista y sigue ahí en la próxima lectura", async () => {
  const email = freshEmail();
  const rut = freshRut();
  const response = await post({ name: "Ana Soto Pérez", email, rut, role: "Auxiliar de aseo", phone: "", address: "Av. Providencia 1234", commune: "Providencia" });
  assert.equal(response.status, 201);
  const { person } = await response.json();
  assert.match(person.id, /^p-/);
  assert.equal(person.email, email);
  assert.equal(person.initials, "AP");
  assert.match(person.rut, /^\d{2}\.\d{3}\.\d{3}-[\dK]$/);
  const list = await (await fetch(`${baseUrl}/people?query=${encodeURIComponent(email)}`, { headers: headers() })).json();
  assert.equal(list.people.length, 1, "el alta tiene que haberse guardado de verdad, no solo en memoria");
  assert.equal(list.people[0].id, person.id);
  assert.equal(list.people[0].role, "Auxiliar de aseo");
  assert.equal(list.people[0].address, "Av. Providencia 1234", "la dirección también se guarda");
  assert.equal(list.people[0].commune, "Providencia");
  assert.ok(!Number.isNaN(Date.parse(list.people[0].createdAt)), "la lectura trae la fecha de creación real de la base");
});

test("la persona nueva se puede usar enseguida para crear una solicitud", async () => {
  const created = await (await post({ name: "Luis Araya Vega", email: freshEmail(), rut: freshRut(), role: "Auxiliar de bodega" })).json();
  const request = await fetch(`${baseUrl}/requests`, { method: "POST", headers: headers(), body: JSON.stringify({ personId: created.person.id, profileId: "operativo", role: "Auxiliar de bodega" }) });
  assert.equal(request.status, 201);
  const body = await request.json();
  assert.equal(body.request.personId, created.person.id);
  assert.equal(body.request.documents.length, 14);
});

test("un correo o un RUT repetido responde 409 con la persona existente", async () => {
  const email = freshEmail();
  const rut = freshRut();
  assert.equal((await post({ name: "Eva Rojas Díaz", email, rut })).status, 201);
  const sameEmail = await post({ name: "Otra Persona", email, rut: freshRut() });
  assert.equal(sameEmail.status, 409);
  assert.match((await sameEmail.json()).message, /correo/);
  const sameRut = await post({ name: "Otra Persona", email: freshEmail(), rut });
  assert.equal(sameRut.status, 409);
  assert.match((await sameRut.json()).message, /RUT/);
});

test("datos inválidos responden 400 y no crean nada", async () => {
  const before = (await (await fetch(`${baseUrl}/people`, { headers: headers() })).json()).people.length;
  for (const bad of [
    { name: "", email: freshEmail(), rut: freshRut() },
    { name: "Ana Soto", email: "sin-arroba", rut: freshRut() },
    { name: "Ana Soto", email: freshEmail(), rut: "12.345.678-0" },
    { name: "Ana Soto", email: freshEmail(), rut: "" },
  ]) {
    const response = await post(bad);
    assert.equal(response.status, 400, JSON.stringify(bad));
    assert.ok((await response.json()).message);
  }
  const after = (await (await fetch(`${baseUrl}/people`, { headers: headers() })).json()).people.length;
  assert.equal(after, before);
});
