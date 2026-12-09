import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { SMTPServer } from "smtp-server";

// Respaldo por SMTP: Resend primero; si falla, el mismo correo sale por SMTP. Resend y el servidor SMTP se
// reemplazan por servidores locales. config.js lee el entorno al importarse: las variables se fijan antes del import.

const resendPort = 4991;
const smtpPort = 4990;
const resendRequests = [];
const smtpMessages = [];
let resendMode = "ok"; // ok | fail
let smtpMode = "ok"; // ok | fail
let resendServer;
let smtpServer;
let notifications;

before(async () => {
  resendServer = http.createServer((request, response) => {
    let raw = "";
    request.on("data", (chunk) => { raw += chunk; });
    request.on("end", () => {
      resendRequests.push(JSON.parse(raw));
      if (resendMode === "fail") {
        response.writeHead(403, { "Content-Type": "application/json" });
        return response.end(JSON.stringify({ message: "API key is invalid" }));
      }
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(JSON.stringify({ id: `resend-${resendRequests.length}` }));
    });
  });
  await new Promise((resolve) => resendServer.listen(resendPort, resolve));

  smtpServer = new SMTPServer({
    secure: false,
    authOptional: false,
    disabledCommands: ["STARTTLS"],
    allowInsecureAuth: true,
    onAuth(auth, session, callback) {
      if (smtpMode === "fail" || auth.password !== "contrasena-de-aplicacion") return callback(new Error("Invalid login"));
      callback(null, { user: auth.username });
    },
    onData(stream, session, callback) {
      let raw = "";
      stream.on("data", (chunk) => { raw += chunk; });
      stream.on("end", () => { smtpMessages.push({ raw, from: session.envelope.mailFrom.address, to: session.envelope.rcptTo.map((item) => item.address) }); callback(); });
    },
  });
  await new Promise((resolve) => smtpServer.listen(smtpPort, "127.0.0.1", resolve));

  process.env.RESEND_API_BASE_URL = `http://localhost:${resendPort}`;
  process.env.RESEND_API_KEY = "re_clave_de_prueba";
  process.env.EMAIL_FROM = "Reclutamiento Nexo <reclutamiento@dominio.test>";
  process.env.SMTP_HOST = "127.0.0.1";
  process.env.SMTP_PORT = String(smtpPort);
  process.env.SMTP_SECURE = "false";
  process.env.SMTP_USER = "reclutamiento.prueba@gmail.test";
  process.env.SMTP_PASSWORD = "contrasena- de-aplic acion"; // con espacios, como la muestra Google: se quitan al leerla
  process.env.PUBLIC_APP_URL = "https://nexo.test";
  notifications = await import("../src/integrations/notifications.js");
});

after(async () => {
  await new Promise((resolve) => resendServer.close(resolve));
  await new Promise((resolve) => smtpServer.close(resolve));
});

function sampleRequest() {
  return {
    id: "req-test",
    token: "token-de-prueba",
    role: "Auxiliar de bodega",
    documents: [{ id: "afp", shortName: "Afiliación AFP", status: "pending" }],
    expiresAt: "2026-11-20T12:00:00.000Z",
    person: { name: "José Miguel Alcántara", email: "jose@correo.test" },
  };
}

test("con Resend funcionando, el correo sale por Resend y no se toca el SMTP", async () => {
  resendMode = "ok"; smtpMode = "ok";
  const smtpBefore = smtpMessages.length;
  const result = await notifications.sendDocumentRequest({ request: sampleRequest(), channel: "email" });
  assert.equal(result.status, "accepted");
  assert.equal(result.provider, "resend");
  assert.equal(smtpMessages.length, smtpBefore);
});

test("si Resend rechaza (cuenta suspendida o clave inválida), el mismo correo sale por SMTP y queda marcado como respaldo", async () => {
  resendMode = "fail"; smtpMode = "ok";
  const smtpBefore = smtpMessages.length;
  const result = await notifications.sendDocumentRequest({ request: sampleRequest(), recruiter: { name: "María González" }, channel: "email" });
  assert.equal(result.status, "accepted");
  assert.equal(result.provider, "smtp");
  assert.equal(result.fallbackFrom, "resend");
  assert.match(result.fallbackReason, /API key is invalid/);
  assert.equal(smtpMessages.length, smtpBefore + 1);
  const sent = smtpMessages.at(-1);
  assert.deepEqual(sent.to, ["jose@correo.test"]);
  assert.match(sent.raw, /https:\/\/nexo\.test\/candidate\/token-de-prueba/);
  assert.match(sent.raw, /Subject: Sube tus documentos para tu ingreso a la empresa/);
  assert.match(sent.raw, /Content-Type: text\/html/);
  assert.match(sent.raw, /Mar(?:í|=C3=AD)a/, "el pie de firma lleva el nombre de la reclutadora (el SMTP codifica los acentos)");
});

test("si fallan Resend y el SMTP, el resultado es failed y el motivo nombra a los dos", async () => {
  resendMode = "fail"; smtpMode = "fail";
  const result = await notifications.sendDocumentRequest({ request: sampleRequest(), channel: "email" });
  assert.equal(result.status, "failed");
  assert.match(result.error, /Resend: API key is invalid/);
  assert.match(result.error, /respaldo SMTP: .*Invalid login/);
});

test("el respaldo no manda un recordatorio como solicitud: conserva el tipo y el asunto", async () => {
  resendMode = "fail"; smtpMode = "ok";
  const result = await notifications.sendDocumentRequest({ request: sampleRequest(), channel: "email", type: "reminder" });
  assert.equal(result.provider, "smtp");
  assert.match(smtpMessages.at(-1).raw, /Subject: Recordatorio: documentos pendientes/);
});

test("el correo por SMTP no lleva RUT ni teléfono", async () => {
  resendMode = "fail"; smtpMode = "ok";
  const request = sampleRequest();
  request.person.rut = "15.432.876-9";
  request.person.phone = "+56 9 1234 5678";
  await notifications.sendDocumentRequest({ request, channel: "email" });
  const { raw } = smtpMessages.at(-1);
  assert.ok(!raw.includes("15.432.876-9"));
  assert.ok(!raw.includes("5678"));
});

test("el canal de correo figura disponible con los dos proveedores configurados", () => {
  assert.equal(notifications.emailConfigured(), true);
  assert.equal(notifications.resendConfigured(), true);
  assert.equal(notifications.smtpConfigured(), true);
});
