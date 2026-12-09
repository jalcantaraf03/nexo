import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SMTPServer } from "smtp-server";

// El respaldo por SMTP visto desde la API: con Resend rechazando (cuenta suspendida), dispatch responde 200,
// el correo sale por SMTP y la auditoría deja constancia de que fue el respaldo.

const serverEntry = path.join(path.dirname(fileURLToPath(import.meta.url)), "../src/server.js");
const port = 4988;
const resendPort = 4987;
const smtpPort = 4986;
const baseUrl = `http://localhost:${port}/api`;
const smtpMessages = [];
let resendServer;
let smtpServer;
let serverProcess;
let tempDir;
let authToken;

const headers = () => ({ "Content-Type": "application/json", Authorization: `Bearer ${authToken}` });

before(async () => {
  resendServer = http.createServer((request, response) => {
    request.resume();
    request.on("end", () => {
      response.writeHead(403, { "Content-Type": "application/json" });
      response.end(JSON.stringify({ message: "API key is invalid" }));
    });
  });
  await new Promise((resolve) => resendServer.listen(resendPort, resolve));
  smtpServer = new SMTPServer({
    secure: false,
    disabledCommands: ["STARTTLS"],
    allowInsecureAuth: true,
    onAuth(auth, session, callback) { callback(null, { user: auth.username }); },
    onData(stream, session, callback) {
      let raw = "";
      stream.on("data", (chunk) => { raw += chunk; });
      stream.on("end", () => { smtpMessages.push(raw); callback(); });
    },
  });
  await new Promise((resolve) => smtpServer.listen(smtpPort, "127.0.0.1", resolve));

  tempDir = await mkdtemp(path.join(tmpdir(), "nexo-email-fallback-"));
  serverProcess = spawn(process.execPath, [serverEntry], {
    env: {
      ...process.env,
      PORT: String(port),
      STORE_PATH: path.join(tempDir, "store.json"),
      UPLOADS_DIR: path.join(tempDir, "uploads"),
      ALLOWED_ORIGIN: "*",
      PILOT_RECRUITER_PASSWORD: "clave-de-prueba-2026",
      RESEND_API_BASE_URL: `http://localhost:${resendPort}`,
      RESEND_API_KEY: "re_clave_invalida",
      SMTP_HOST: "127.0.0.1",
      SMTP_PORT: String(smtpPort),
      SMTP_SECURE: "false",
      SMTP_USER: "reclutamiento.prueba@gmail.test",
      SMTP_PASSWORD: "contrasena-de-aplicacion",
      PUBLIC_APP_URL: "https://nexo.test",
    },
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
  await new Promise((resolve) => resendServer.close(resolve));
  await new Promise((resolve) => smtpServer.close(resolve));
  await rm(tempDir, { recursive: true, force: true });
});

async function createRequest() {
  const created = await fetch(`${baseUrl}/requests`, { method: "POST", headers: headers(), body: JSON.stringify({ personId: "camila", profileId: "operativo", role: "Auxiliar de bodega" }) });
  assert.equal(created.status, 201);
  return (await created.json()).request;
}

test("dispatch con Resend suspendido: 200, sale por SMTP y la auditoría registra el respaldo", async () => {
  const request = await createRequest();
  const response = await fetch(`${baseUrl}/requests/${request.id}/dispatch`, { method: "POST", headers: headers(), body: JSON.stringify({ channel: "email" }) });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.notification.status, "accepted");
  assert.equal(body.notification.provider, "smtp");
  assert.equal(body.request.status, "collecting");
  const sent = body.request.audit.find((event) => event.action === "email_sent");
  assert.equal(sent.provider, "smtp");
  assert.equal(sent.fallbackFrom, "resend");
  assert.ok(smtpMessages.at(-1).includes(`/candidate/${request.token}`));
});

test("remind y el estado de integraciones también reflejan el respaldo", async () => {
  const request = await createRequest();
  await fetch(`${baseUrl}/requests/${request.id}/dispatch`, { method: "POST", headers: headers(), body: JSON.stringify({ channel: "email" }) });
  const remind = await fetch(`${baseUrl}/requests/${request.id}/remind`, { method: "POST", headers: headers(), body: JSON.stringify({ channel: "email" }) });
  const remindBody = await remind.json();
  assert.equal(remind.status, 200);
  assert.equal(remindBody.notification.provider, "smtp");
  assert.equal(remindBody.request.reminderCount, 1);
  const status = await (await fetch(`${baseUrl}/integrations/status`, { headers: headers() })).json();
  const email = status.integrations.services.find((service) => service.id === "email");
  assert.equal(email.state, "active");
  assert.match(email.detail, /Resend/);
  assert.match(email.detail, /respaldo SMTP · reclutamiento\.prueba@gmail\.test/);
});
