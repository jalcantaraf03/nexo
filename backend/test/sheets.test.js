import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import http from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import { promisify } from "node:util";
import { execFile } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Espejo en Google Sheets contra un Google local: el token se pide con un JWT firmado por la cuenta de
// servicio (el servidor falso verifica la firma con la clave pública) y la planilla vive en memoria,
// con la misma API REST v4 (values.get / values.update / values.append / batchUpdate addSheet).

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
const serverEntry = path.join(currentDirectory, "../src/server.js");
const resetScript = path.join(currentDirectory, "../scripts/reset_demo_requests.mjs");
const port = 4994;
const googlePort = 4993;
const baseUrl = `http://localhost:${port}/api`;
const pilotPassword = "clave-de-prueba-2026";
const spreadsheetId = "SPREADSHEET-TEST";

const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const serviceAccount = { client_email: "nexo@test.iam.gserviceaccount.com", private_key: privateKey.export({ type: "pkcs8", format: "pem" }) };

let serverProcess;
let googleServer;
let tempDir;
let authToken;
let googleDown = false;
const tabs = new Map([["Hoja 1", []]]);
const tokenRequests = [];

function cellRange(encoded) {
  const decoded = decodeURIComponent(encoded);
  const [, tab, cells] = decoded.match(/^'(.+)'!(.+)$/);
  const start = cells.match(/^A(\d+)?/);
  return { tab, row: start?.[1] ? Number(start[1]) : null };
}

function handleGoogle(request, response, raw) {
  const send = (status, body) => { response.writeHead(status, { "Content-Type": "application/json" }); response.end(JSON.stringify(body)); };
  if (googleDown) return send(503, { error: { message: "Backend Error" } });
  const url = new URL(request.url, "http://google.test");

  if (url.pathname === "/token") {
    const assertion = new URLSearchParams(raw).get("assertion");
    const [header, claims, signature] = assertion.split(".");
    const valid = crypto.createVerify("RSA-SHA256").update(`${header}.${claims}`).verify(publicKey, Buffer.from(signature, "base64url"));
    tokenRequests.push({ valid, claims: JSON.parse(Buffer.from(claims, "base64url").toString()) });
    return valid ? send(200, { access_token: "google-token", expires_in: 3600 }) : send(400, { error: "invalid_grant" });
  }
  if (request.headers.authorization !== "Bearer google-token") return send(401, { error: { message: "Unauthenticated" } });

  const prefix = `/v4/spreadsheets/${spreadsheetId}`;
  const rest = url.pathname.slice(prefix.length);
  if (rest === "" && request.method === "GET") return send(200, { sheets: [...tabs.keys()].map((title) => ({ properties: { title } })) });
  if (rest === ":batchUpdate") {
    for (const item of JSON.parse(raw).requests) tabs.set(item.addSheet.properties.title, []);
    return send(200, {});
  }
  if (rest === "/values:batchClear") {
    for (const range of JSON.parse(raw).ranges) {
      const [, tab] = range.match(/^'(.+)'!/);
      tabs.set(tab, (tabs.get(tab) || []).slice(0, 1));
    }
    return send(200, {});
  }
  const match = rest.match(/^\/values\/([^:]+)(:append)?$/);
  if (!match) return send(404, { error: { message: "ruta no simulada" } });
  const { tab, row } = cellRange(match[1]);
  const grid = tabs.get(tab);
  if (!grid) return send(400, { error: { message: `Unable to parse range: ${tab}` } });
  if (request.method === "GET") return send(200, { values: grid.map((cells) => [cells[0]]).filter((cells) => cells[0] !== undefined) });
  const { values } = JSON.parse(raw);
  if (match[2]) grid.push(...values);
  else grid[row - 1] = values[0];
  return send(200, {});
}

async function waitFor(check, label, retries = 60) {
  for (let attempt = 0; attempt < retries; attempt += 1) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`No se cumplió a tiempo: ${label}`);
}

async function sheetsState() {
  const response = await fetch(`${baseUrl}/integrations/status`, { headers: { Authorization: `Bearer ${authToken}` } });
  return (await response.json()).sheets;
}

function authHeaders() {
  return { "Content-Type": "application/json", Authorization: `Bearer ${authToken}` };
}

function googleEnv() {
  return {
    SHEETS_PROVIDER: "google-sheets",
    SHEETS_SPREADSHEET_ID: spreadsheetId,
    GOOGLE_SERVICE_ACCOUNT_JSON: Buffer.from(JSON.stringify(serviceAccount)).toString("base64"),
    GOOGLE_TOKEN_URL: `http://localhost:${googlePort}/token`,
    SHEETS_API_BASE_URL: `http://localhost:${googlePort}`,
  };
}

before(async () => {
  googleServer = http.createServer((request, response) => {
    let raw = "";
    request.on("data", (chunk) => { raw += chunk; });
    request.on("end", () => handleGoogle(request, response, raw));
  });
  await new Promise((resolve) => googleServer.listen(googlePort, resolve));
  tempDir = await mkdtemp(path.join(tmpdir(), "nexo-sheets-test-"));
  serverProcess = spawn(process.execPath, [serverEntry], {
    env: {
      ...process.env,
      PORT: String(port),
      UPLOADS_DIR: path.join(tempDir, "uploads"),
      ALLOWED_ORIGIN: "*",
      PILOT_RECRUITER_PASSWORD: pilotPassword,
      ...googleEnv(),
    },
    stdio: "pipe",
  });
  await waitFor(async () => (await fetch(`${baseUrl}/health`).catch(() => null))?.ok, "health");
  const login = await fetch(`${baseUrl}/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "maria.gonzalez@empresa.cl", password: pilotPassword }) });
  authToken = (await login.json()).token;
});

after(async () => {
  serverProcess.kill();
  await new Promise((resolve) => googleServer.close(resolve));
  await rm(tempDir, { recursive: true, force: true });
});

test("crear y despachar una solicitud deja una sola fila en 'Solicitudes', con encabezados y pestañas creadas", async () => {
  const created = await fetch(`${baseUrl}/requests`, { method: "POST", headers: authHeaders(), body: JSON.stringify({ personId: "camila", profileId: "operativo", role: "Auxiliar de bodega" }) });
  const { request } = await created.json();
  await fetch(`${baseUrl}/requests/${request.id}/dispatch`, { method: "POST", headers: authHeaders(), body: JSON.stringify({ channel: "email" }) });
  await waitFor(async () => (tabs.get("Solicitudes") || []).some((row) => row[0] === request.id && row[4] === "En carga"), "fila en carga");

  assert.ok(tabs.has("Listos para contrato"), "debe crear la pestaña de entrega");
  const rows = tabs.get("Solicitudes");
  assert.equal(rows[0][0], "ID solicitud");
  assert.equal(rows.filter((row) => row[0] === request.id).length, 1, "crear + despachar seguidos no deben duplicar la fila");
  const row = rows.find((item) => item[0] === request.id);
  assert.equal(row[1], "Camila Rojas");
  assert.equal(row[2], "Auxiliar de bodega");
  assert.ok(!row.includes(request.person.rut), "la hoja no lleva el RUT");

  const tokenRequest = tokenRequests.at(-1);
  assert.ok(tokenRequest.valid, "el JWT de la cuenta de servicio debe estar bien firmado");
  assert.equal(tokenRequest.claims.iss, serviceAccount.client_email);
  assert.equal(tokenRequest.claims.scope, "https://www.googleapis.com/auth/spreadsheets");
  assert.equal((await sheetsState()).lastError, null);
  const { integrations } = await (await fetch(`${baseUrl}/integrations/status`, { headers: authHeaders() })).json();
  assert.equal(integrations.services.find((service) => service.id === "sheets").state, "active");
  assert.equal(integrations.services.find((service) => service.id === "handoff").state, "active");
});

test("subir un documento actualiza la misma fila (recibidos), no agrega otra", async () => {
  const created = await fetch(`${baseUrl}/requests`, { method: "POST", headers: authHeaders(), body: JSON.stringify({ personId: "juan", profileId: "operativo", role: "Ayudante de cocina" }) });
  const { request } = await created.json();
  await fetch(`${baseUrl}/requests/${request.id}/dispatch`, { method: "POST", headers: authHeaders(), body: JSON.stringify({ channel: "email" }) });
  await fetch(`${baseUrl}/candidate/${request.token}/consent`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dataProcessing: true, automatedReview: true }) });
  await fetch(`${baseUrl}/requests/${request.id}/documents/cv/upload`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ filename: "cv.pdf", mimeType: "application/pdf", fileSize: 180000 }) });
  await waitFor(async () => tabs.get("Solicitudes").some((row) => row[0] === request.id && row[5] === "1"), "recibidos = 1");
  assert.equal(tabs.get("Solicitudes").filter((row) => row[0] === request.id).length, 1);
});

test("entregar el expediente a contratación agrega una sola fila en 'Listos para contrato'", async () => {
  const created = await fetch(`${baseUrl}/requests`, { method: "POST", headers: authHeaders(), body: JSON.stringify({ personId: "valentina", profileId: "operativo", role: "Auxiliar de aseo" }) });
  const { request } = await created.json();
  await fetch(`${baseUrl}/requests/${request.id}/dispatch`, { method: "POST", headers: authHeaders(), body: JSON.stringify({ channel: "email" }) });
  await fetch(`${baseUrl}/candidate/${request.token}/consent`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dataProcessing: true, automatedReview: true }) });
  for (const document of request.documents) {
    const body = JSON.stringify({ filename: `${document.id}.pdf`, mimeType: document.type.includes("JPG") ? "image/jpeg" : "application/pdf", fileSize: 180000 });
    const uploadUrl = `${baseUrl}/requests/${request.id}/documents/${document.id}/upload`;
    // Cédula y antecedentes traen una alerta simulada en el primer intento; el reemplazo pasa.
    const first = await (await fetch(uploadUrl, { method: "POST", headers: { "Content-Type": "application/json" }, body })).json();
    if (first.document?.status?.startsWith("blocked_")) await fetch(uploadUrl, { method: "POST", headers: { "Content-Type": "application/json" }, body });
    await fetch(`${baseUrl}/requests/${request.id}/documents/${document.id}/review`, { method: "POST", headers: authHeaders(), body: JSON.stringify({ decision: "approved" }) });
  }
  const handoff = await fetch(`${baseUrl}/requests/${request.id}/handoff`, { method: "POST", headers: authHeaders() });
  assert.equal(handoff.status, 200);
  await fetch(`${baseUrl}/requests/${request.id}/handoff`, { method: "POST", headers: authHeaders() });
  await waitFor(async () => (tabs.get("Listos para contrato") || []).some((row) => row[0] === request.id), "fila de entrega");
  await waitFor(async () => tabs.get("Solicitudes").some((row) => row[0] === request.id && row[4] === "Entregada a contratación"), "estado entregada");
  const handoffRows = tabs.get("Listos para contrato").filter((row) => row[0] === request.id);
  assert.equal(handoffRows.length, 1, "el handoff repetido no debe duplicar la fila");
  assert.equal(handoffRows[0][1], "Valentina Soto");
  assert.equal(handoffRows[0][4], String(request.documents.length));
});

test("si Google falla, la API responde igual y el error queda visible en /integrations/status", async () => {
  googleDown = true;
  try {
    const created = await fetch(`${baseUrl}/requests`, { method: "POST", headers: authHeaders(), body: JSON.stringify({ personId: "diego", profileId: "operativo", role: "Auxiliar de bodega" }) });
    assert.equal(created.status, 201);
    await waitFor(async () => Boolean((await sheetsState()).lastError), "error registrado");
    assert.match((await sheetsState()).lastError, /503/);
    const { integrations } = await (await fetch(`${baseUrl}/integrations/status`, { headers: authHeaders() })).json();
    const sheetsService = integrations.services.find((service) => service.id === "sheets");
    assert.equal(sheetsService.state, "error");
    assert.match(sheetsService.detail, /503/);
  } finally {
    googleDown = false;
  }
});

// Va al final: borra todas las solicitudes de la base de prueba.
test("el reset de la demo vacía la bandeja y las filas de la planilla, y deja los encabezados", async () => {
  await waitFor(async () => tabs.get("Solicitudes").length > 1, "hay filas que borrar");
  const { stdout } = await promisify(execFile)(process.execPath, [resetScript, "--confirm"], { env: { ...process.env, ...googleEnv() } });
  assert.match(stdout, /filas borradas, encabezados intactos/);
  assert.deepEqual(tabs.get("Solicitudes").map((row) => row[0]), ["ID solicitud"]);
  assert.deepEqual(tabs.get("Listos para contrato").map((row) => row[0]), ["ID solicitud"]);
  // El reset también cierra las sesiones: la anterior ya no sirve y hay que entrar de nuevo.
  assert.equal((await fetch(`${baseUrl}/requests`, { headers: authHeaders() })).status, 401);
  const login = await fetch(`${baseUrl}/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "maria.gonzalez@empresa.cl", password: pilotPassword }) });
  authToken = (await login.json()).token;
  const { requests } = await (await fetch(`${baseUrl}/requests`, { headers: authHeaders() })).json();
  assert.deepEqual(requests, []);
});
