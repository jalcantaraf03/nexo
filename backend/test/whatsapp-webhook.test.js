import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import http from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

// Cubre el envío real por WhatsApp Cloud API y el webhook con el formato que Meta manda de verdad
// (entry[].changes[].value.statuses[], firmado con X-Hub-Signature-256). Meta se reemplaza por un
// servidor local que registra lo que recibe; el backend no sabe la diferencia (WHATSAPP_API_BASE_URL).

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
const serverEntry = path.join(currentDirectory, "../src/server.js");
const port = 4998;
const metaPort = 4997;
const baseUrl = `http://localhost:${port}/api`;
const verifyToken = "test-verify-token";
const appSecret = "test-app-secret";
const pilotPassword = "clave-de-prueba-2026";
const camilaPhone = "+56 9 1234 5678";

let serverProcess;
let metaServer;
let tempDir;
let authToken;
let db;
const metaRequests = [];
let metaFailure = null;
let messageCounter = 0;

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
  metaServer = http.createServer((request, response) => {
    let raw = "";
    request.on("data", (chunk) => { raw += chunk; });
    request.on("end", () => {
      metaRequests.push({ url: request.url, authorization: request.headers.authorization, body: JSON.parse(raw) });
      if (metaFailure) {
        response.writeHead(400, { "Content-Type": "application/json" });
        return response.end(JSON.stringify({ error: { message: metaFailure } }));
      }
      messageCounter += 1;
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(JSON.stringify({ messaging_product: "whatsapp", messages: [{ id: `wamid.TEST-${messageCounter}` }] }));
    });
  });
  await new Promise((resolve) => metaServer.listen(metaPort, resolve));

  db = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: process.env.PGSSLMODE === "disable" ? false : { rejectUnauthorized: false } });
  await db.connect();
  await db.query("update candidates set phone_e164 = $1 where legacy_id = 'camila'", [camilaPhone]);

  tempDir = await mkdtemp(path.join(tmpdir(), "nexo-webhook-test-"));
  serverProcess = spawn(process.execPath, [serverEntry], {
    env: {
      ...process.env,
      PORT: String(port),
      UPLOADS_DIR: path.join(tempDir, "uploads"),
      ALLOWED_ORIGIN: "*",
      PILOT_RECRUITER_PASSWORD: pilotPassword,
      PUBLIC_APP_URL: "https://nexo.test",
      NOTIFICATIONS_PROVIDER: "whatsapp-cloud",
      WHATSAPP_API_BASE_URL: `http://localhost:${metaPort}`,
      WHATSAPP_PHONE_NUMBER_ID: "PNID-TEST",
      WHATSAPP_TOKEN: "token-de-prueba",
      WHATSAPP_APP_SECRET: appSecret,
      WHATSAPP_WEBHOOK_VERIFY_TOKEN: verifyToken,
    },
    stdio: "pipe",
  });
  await waitForHealth();
  const login = await fetch(`${baseUrl}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "maria.gonzalez@empresa.cl", password: pilotPassword }),
  });
  authToken = (await login.json()).token;
});

after(async () => {
  serverProcess.kill();
  await db.query("update candidates set phone_e164 = null where legacy_id = 'camila'");
  await db.end();
  await new Promise((resolve) => metaServer.close(resolve));
  await rm(tempDir, { recursive: true, force: true });
});

async function createRequest(personId = "camila") {
  const created = await fetch(`${baseUrl}/requests`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ personId, profileId: "operativo", role: "Auxiliar de bodega" }),
  });
  return { status: created.status, request: (await created.json()).request };
}

async function dispatch(requestId) {
  const response = await fetch(`${baseUrl}/requests/${requestId}/dispatch`, { method: "POST", headers: authHeaders(), body: JSON.stringify({ channel: "whatsapp" }) });
  return { status: response.status, body: await response.json() };
}

async function getRequest(requestId) {
  const response = await fetch(`${baseUrl}/requests/${requestId}`, { headers: authHeaders() });
  const body = await response.json();
  return body.request || body;
}

function metaStatusPayload(statuses) {
  return { object: "whatsapp_business_account", entry: [{ id: "WABA", changes: [{ field: "messages", value: { messaging_product: "whatsapp", metadata: { phone_number_id: "PNID-TEST" }, statuses } }] }] };
}

async function postWebhook(payload, { secret = appSecret, signature } = {}) {
  const raw = JSON.stringify(payload);
  const header = signature ?? `sha256=${crypto.createHmac("sha256", secret).update(raw).digest("hex")}`;
  const response = await fetch(`${baseUrl}/integrations/whatsapp/webhook`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(header ? { "X-Hub-Signature-256": header } : {}) },
    body: raw,
  });
  return { status: response.status, body: await response.json() };
}

test("GET webhook responde el challenge cuando el token de verificación coincide", async () => {
  const response = await fetch(`${baseUrl}/integrations/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=${verifyToken}&hub.challenge=abc123`);
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "abc123");
});

test("GET webhook rechaza un token de verificación incorrecto", async () => {
  const response = await fetch(`${baseUrl}/integrations/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=otro&hub.challenge=abc123`);
  assert.equal(response.status, 403);
});

test("crear una solicitud para una persona inexistente responde 400 en vez de usar otra persona", async () => {
  const { status } = await createRequest("no-existe");
  assert.equal(status, 400);
});

test("despachar por WhatsApp manda la plantilla a Meta con el link de la persona y guarda el wamid", async () => {
  const { request } = await createRequest();
  const before = metaRequests.length;
  const { status, body } = await dispatch(request.id);
  assert.equal(status, 200);
  assert.equal(body.notification.status, "accepted");
  assert.equal(metaRequests.length, before + 1);

  const sent = metaRequests.at(-1);
  assert.equal(sent.url, "/v24.0/PNID-TEST/messages");
  assert.equal(sent.authorization, "Bearer token-de-prueba");
  assert.equal(sent.body.to, "56912345678");
  assert.equal(sent.body.type, "template");
  assert.equal(sent.body.template.name, "nexo_documentacion_link_v1");
  assert.equal(sent.body.biz_opaque_callback_data, request.id);
  const parameters = sent.body.template.components[0].parameters.map((item) => item.text);
  assert.equal(parameters.length, 5);
  assert.equal(parameters[0], "Camila");
  assert.equal(parameters[2], "Auxiliar de bodega");
  assert.equal(parameters[3], `https://nexo.test/candidate/${request.token}`);
  assert.ok(!parameters.join(" ").includes(request.person.rut), "el mensaje no debe llevar el RUT");

  const stored = await getRequest(request.id);
  assert.equal(stored.status, "collecting");
  assert.ok(stored.notificationDeliveries.some((entry) => entry.providerMessageId === body.notification.providerMessageId && entry.status === "accepted"));
  assert.ok(stored.audit.some((entry) => entry.action === "whatsapp_sent"));
});

test("despachar a una persona sin teléfono responde 502, no cambia el estado y lo deja en la auditoría", async () => {
  const { request } = await createRequest("diego");
  const before = metaRequests.length;
  const { status, body } = await dispatch(request.id);
  assert.equal(status, 502);
  assert.match(body.message, /teléfono/);
  assert.equal(metaRequests.length, before, "no debe llamar a Meta sin teléfono");
  const stored = await getRequest(request.id);
  assert.equal(stored.status, "pending");
  assert.ok(stored.audit.some((entry) => entry.action === "whatsapp_send_failed"));
});

test("si Meta rechaza el envío, el despacho responde 502 con el motivo de Meta", async () => {
  const { request } = await createRequest();
  metaFailure = "Template name does not exist in the translation";
  try {
    const { status, body } = await dispatch(request.id);
    assert.equal(status, 502);
    assert.match(body.message, /Template name does not exist/);
  } finally {
    metaFailure = null;
  }
  assert.equal((await getRequest(request.id)).status, "pending");
});

test("el webhook firmado de Meta registra sent/delivered/read por biz_opaque_callback_data", async () => {
  const { request } = await createRequest();
  const { body: sent } = await dispatch(request.id);
  const wamid = sent.notification.providerMessageId;
  for (const [index, status] of ["sent", "delivered", "read"].entries()) {
    const response = await postWebhook(metaStatusPayload([{ id: wamid, status, timestamp: String(1767225600 + index), recipient_id: "56912345678", biz_opaque_callback_data: request.id }]));
    assert.equal(response.status, 200);
    assert.equal(response.body.recorded, 1);
  }
  const stored = await getRequest(request.id);
  assert.deepEqual(stored.notificationDeliveries.filter((entry) => entry.providerMessageId === wamid).map((entry) => entry.status), ["accepted", "sent", "delivered", "read"]);
  assert.equal(stored.notificationDeliveries.find((entry) => entry.status === "sent").at, new Date(1767225600 * 1000).toISOString());
  assert.equal(stored.audit.filter((entry) => entry.action === "whatsapp_status_update").length, 3);
});

test("sin biz_opaque_callback_data, el webhook encuentra la solicitud por el wamid guardado al enviar", async () => {
  const { request } = await createRequest();
  const { body: sent } = await dispatch(request.id);
  const response = await postWebhook(metaStatusPayload([{ id: sent.notification.providerMessageId, status: "delivered", timestamp: "1767225600", recipient_id: "56912345678" }]));
  assert.equal(response.body.recorded, 1);
  assert.ok((await getRequest(request.id)).notificationDeliveries.some((entry) => entry.status === "delivered"));
});

test("un failed de Meta queda registrado con el código de error", async () => {
  const { request } = await createRequest();
  const { body: sent } = await dispatch(request.id);
  await postWebhook(metaStatusPayload([{ id: sent.notification.providerMessageId, status: "failed", timestamp: "1767225600", recipient_id: "56912345678", biz_opaque_callback_data: request.id, errors: [{ code: 131026, title: "Message undeliverable" }] }]));
  const failed = (await getRequest(request.id)).notificationDeliveries.find((entry) => entry.status === "failed");
  assert.equal(failed.error, "131026 Message undeliverable");
});

test("el webhook es idempotente: el mismo wamid+status no duplica el evento", async () => {
  const { request } = await createRequest();
  const { body: sent } = await dispatch(request.id);
  const payload = metaStatusPayload([{ id: sent.notification.providerMessageId, status: "delivered", timestamp: "1767225600", recipient_id: "56912345678", biz_opaque_callback_data: request.id }]);
  await postWebhook(payload);
  const second = await postWebhook(payload);
  assert.equal(second.status, 200);
  assert.equal(second.body.duplicates, 1);
  assert.equal(second.body.recorded, 0);
  const stored = await getRequest(request.id);
  assert.equal(stored.audit.filter((entry) => entry.action === "whatsapp_status_update").length, 1);
});

test("el webhook rechaza con 401 una firma inválida o ausente y no registra nada", async () => {
  const { request } = await createRequest();
  const { body: sent } = await dispatch(request.id);
  const payload = metaStatusPayload([{ id: sent.notification.providerMessageId, status: "read", timestamp: "1767225600", recipient_id: "56912345678", biz_opaque_callback_data: request.id }]);
  assert.equal((await postWebhook(payload, { secret: "otra-clave" })).status, 401);
  assert.equal((await postWebhook(payload, { signature: "" })).status, 401);
  assert.ok(!(await getRequest(request.id)).notificationDeliveries.some((entry) => entry.status === "read"));
});

test("un wamid desconocido o un status fuera del catálogo responde 200 sin registrar (Meta reintentaría un error)", async () => {
  const unknown = await postWebhook(metaStatusPayload([{ id: "wamid.DESCONOCIDO", status: "delivered", timestamp: "1767225600", recipient_id: "56900000000" }]));
  assert.equal(unknown.status, 200);
  assert.equal(unknown.body.recorded, 0);
  const { request } = await createRequest();
  const { body: sent } = await dispatch(request.id);
  const odd = await postWebhook(metaStatusPayload([{ id: sent.notification.providerMessageId, status: "played", timestamp: "1767225600", recipient_id: "56912345678", biz_opaque_callback_data: request.id }]));
  assert.equal(odd.status, 200);
  assert.equal(odd.body.recorded, 0);
});
