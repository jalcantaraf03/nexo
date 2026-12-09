import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Rutas dispatch / remind / resend con el canal de correo, sobre una instancia real del backend con
// Resend reemplazado por un servidor local (RESEND_API_BASE_URL). Complementa test/email.test.js, que
// prueba solo el módulo de envío: aquí se prueba lo que la API registra y devuelve.

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
const serverEntry = path.join(currentDirectory, "../src/server.js");
const port = 4995;
const resendPort = 4994;
const baseUrl = `http://localhost:${port}/api`;

const resendRequests = [];
let resendFailure = null;
let resendDelayMs = 0;
let resendServer;
let serverProcess;
let tempDir;
let authToken;

function authHeaders() {
  return { "Content-Type": "application/json", Authorization: `Bearer ${authToken}` };
}

async function waitForHealth(retries = 60) {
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
  resendServer = http.createServer((request, response) => {
    let raw = "";
    request.on("data", (chunk) => { raw += chunk; });
    request.on("end", () => {
      resendRequests.push({ url: request.url, body: JSON.parse(raw) });
      const answer = () => {
        if (resendFailure) {
          response.writeHead(403, { "Content-Type": "application/json" });
          return response.end(JSON.stringify({ message: resendFailure }));
        }
        response.writeHead(200, { "Content-Type": "application/json" });
        response.end(JSON.stringify({ id: `email-route-${resendRequests.length}` }));
      };
      if (resendDelayMs) setTimeout(answer, resendDelayMs); else answer();
    });
  });
  await new Promise((resolve) => resendServer.listen(resendPort, resolve));

  tempDir = await mkdtemp(path.join(tmpdir(), "nexo-email-routes-"));
  serverProcess = spawn(process.execPath, [serverEntry], {
    env: {
      ...process.env,
      PORT: String(port),
      STORE_PATH: path.join(tempDir, "store.json"),
      UPLOADS_DIR: path.join(tempDir, "uploads"),
      ALLOWED_ORIGIN: "*",
      PILOT_RECRUITER_PASSWORD: "clave-de-prueba-2026",
      RESEND_API_BASE_URL: `http://localhost:${resendPort}`,
      RESEND_API_KEY: "re_clave_de_prueba",
      EMAIL_FROM: "Reclutamiento Nexo <reclutamiento@dominio.test>",
      PUBLIC_APP_URL: "https://nexo.test",
    },
    stdio: ["ignore", "inherit", "inherit"],
  });
  await waitForHealth();
  const login = await fetch(`${baseUrl}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "maria.gonzalez@empresa.cl", password: "clave-de-prueba-2026" }),
  });
  authToken = (await login.json()).token;
});

after(async () => {
  serverProcess.kill();
  await new Promise((resolve) => resendServer.close(resolve));
  await rm(tempDir, { recursive: true, force: true });
});

async function post(requestId, action, body = { channel: "email" }) {
  const response = await fetch(`${baseUrl}/requests/${requestId}/${action}`, { method: "POST", headers: authHeaders(), body: JSON.stringify(body) });
  return { status: response.status, body: await response.json() };
}

async function createRequest() {
  const created = await fetch(`${baseUrl}/requests`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ personId: "camila", profileId: "operativo", role: "Auxiliar de bodega" }),
  });
  assert.equal(created.status, 201);
  return (await created.json()).request;
}

async function getRequest(requestId) {
  const response = await fetch(`${baseUrl}/requests/${requestId}`, { headers: authHeaders() });
  assert.equal(response.status, 200);
  return (await response.json()).request;
}

const actions = (request) => (request.audit || []).map((event) => event.action);

test("dispatch por correo: 200 accepted, queda registrado y el correo lleva el link de la solicitud", async () => {
  const request = await createRequest();
  const before = resendRequests.length;
  const { status, body } = await post(request.id, "dispatch");
  assert.equal(status, 200);
  assert.equal(body.notification.status, "accepted");
  assert.equal(body.notification.provider, "resend");
  assert.equal(body.request.dispatchedChannel, "email");
  assert.equal(body.request.status, "collecting");
  assert.ok(actions(body.request).includes("email_sent"));
  assert.ok(actions(body.request).includes("request_dispatched"));
  assert.equal(resendRequests.length, before + 1);
  const sent = resendRequests.at(-1).body;
  assert.deepEqual(sent.to, ["camila.rojas@ejemplo.cl"]);
  assert.match(sent.text, new RegExp(`https://nexo\\.test/candidate/${request.token}`));
});

test("dispatch con Resend rechazando: 502 con la solicitud, sin marcarla como enviada y con el fallo en la auditoría", async () => {
  const request = await createRequest();
  resendFailure = "The dominio.test domain is not verified.";
  try {
    const { status, body } = await post(request.id, "dispatch");
    assert.equal(status, 502);
    assert.match(body.message, /No se pudo enviar el correo/);
    assert.equal(body.request.id, request.id);
  } finally {
    resendFailure = null;
  }
  const stored = await getRequest(request.id);
  assert.ok(!stored.dispatchedAt, "no debe quedar como enviada");
  assert.ok(actions(stored).includes("email_send_failed"));
  assert.ok(!actions(stored).includes("request_dispatched"));
});

test("remind por correo: sube el contador, usa el asunto de recordatorio y registra el envío", async () => {
  const request = await createRequest();
  await post(request.id, "dispatch");
  const { status, body } = await post(request.id, "remind");
  assert.equal(status, 200);
  assert.equal(body.notification.status, "accepted");
  assert.equal(body.request.reminderCount, 1);
  assert.match(resendRequests.at(-1).body.subject, /Recordatorio/);
  assert.ok(actions(body.request).includes("reminder_sent"));
});

test("remind con Resend rechazando: 502 y el contador no cambia", async () => {
  const request = await createRequest();
  await post(request.id, "dispatch");
  resendFailure = "rate limit";
  try {
    const { status } = await post(request.id, "remind");
    assert.equal(status, 502);
  } finally {
    resendFailure = null;
  }
  const stored = await getRequest(request.id);
  assert.equal(stored.reminderCount || 0, 0);
  assert.ok(!actions(stored).includes("reminder_sent"));
});

test("remind por un canal sin proveedor activo no cuenta como enviado ni llama a Resend", async () => {
  const request = await createRequest();
  await post(request.id, "dispatch");
  const before = resendRequests.length;
  const { status, body } = await post(request.id, "remind", { channel: "sms" });
  assert.equal(status, 200);
  assert.notEqual(body.notification.status, "accepted");
  assert.equal(resendRequests.length, before);
  assert.equal(body.request.reminderCount || 0, 0);
  assert.ok(actions(body.request).includes("reminder_not_delivered"));
});

test("remind sobre una solicitud cerrada responde 409 y no manda correo", async () => {
  const request = await createRequest();
  await fetch(`${baseUrl}/requests/${request.id}`, { method: "PATCH", headers: authHeaders(), body: JSON.stringify({ status: "closed" }) });
  const before = resendRequests.length;
  const { status } = await post(request.id, "remind");
  assert.equal(status, 409);
  assert.equal(resendRequests.length, before);
});

test("resend con el link todavía activo responde 409 y no manda correo", async () => {
  const request = await createRequest();
  await post(request.id, "dispatch");
  const before = resendRequests.length;
  const { status } = await post(request.id, "resend");
  assert.equal(status, 409);
  assert.equal(resendRequests.length, before);
});

test("resend sobre un link revocado genera un token nuevo, lo manda por correo y avisa que el anterior no sirve", async () => {
  const request = await createRequest();
  await post(request.id, "dispatch");
  await post(request.id, "revoke", { actor: "recruitment" });
  const { status, body } = await post(request.id, "resend");
  assert.equal(status, 200);
  assert.notEqual(body.request.token, request.token);
  assert.equal(body.request.revokedAt, null);
  assert.equal(body.request.status, "collecting");
  const sent = resendRequests.at(-1).body;
  assert.match(sent.text, new RegExp(`/candidate/${body.request.token}`));
  assert.ok(!sent.text.includes(request.token), "el correo no debe llevar el token viejo");
  assert.match(sent.text, /el anterior ya no funciona/);
  assert.ok(actions(body.request).includes("link_resent"));
});

test("resend con Resend rechazando deja el token y el vencimiento como estaban", async () => {
  const request = await createRequest();
  await post(request.id, "dispatch");
  await post(request.id, "revoke", { actor: "recruitment" });
  const revoked = await getRequest(request.id);
  resendFailure = "domain not verified";
  try {
    const { status } = await post(request.id, "resend");
    assert.equal(status, 502);
  } finally {
    resendFailure = null;
  }
  const stored = await getRequest(request.id);
  assert.equal(stored.token, revoked.token);
  assert.equal(stored.expiresAt, revoked.expiresAt);
  assert.ok(stored.revokedAt, "sigue revocado: el link nuevo nunca salió");
});

test("dos resend simultáneos mandan un solo correo y dejan un único token válido", async () => {
  const request = await createRequest();
  await post(request.id, "dispatch");
  await post(request.id, "revoke", { actor: "recruitment" });
  resendDelayMs = 300;
  const before = resendRequests.length;
  try {
    const [first, second] = await Promise.all([post(request.id, "resend"), post(request.id, "resend")]);
    assert.deepEqual([first.status, second.status].sort(), [200, 409]);
  } finally {
    resendDelayMs = 0;
  }
  assert.equal(resendRequests.length, before + 1, "un solo correo");
  const stored = await getRequest(request.id);
  assert.match(resendRequests.at(-1).body.text, new RegExp(`/candidate/${stored.token}`), "el correo lleva el token que quedó guardado");
});

test("el canal whatsapp sin configuración no llama a Resend", async () => {
  const request = await createRequest();
  const before = resendRequests.length;
  const { status, body } = await post(request.id, "dispatch", { channel: "whatsapp" });
  assert.equal(status, 200);
  assert.notEqual(body.notification.status, "accepted");
  assert.equal(resendRequests.length, before);
});
