import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { SMTPServer } from "smtp-server";

// Sin RESEND_API_KEY pero con SMTP configurado, el correo sale directo por SMTP (no se queda solo en "log").

const smtpPort = 4989;
const messages = [];
let smtpServer;
let notifications;

before(async () => {
  smtpServer = new SMTPServer({
    secure: false,
    disabledCommands: ["STARTTLS"],
    allowInsecureAuth: true,
    onAuth(auth, session, callback) { callback(null, { user: auth.username }); },
    onData(stream, session, callback) {
      let raw = "";
      stream.on("data", (chunk) => { raw += chunk; });
      stream.on("end", () => { messages.push(raw); callback(); });
    },
  });
  await new Promise((resolve) => smtpServer.listen(smtpPort, "127.0.0.1", resolve));
  delete process.env.RESEND_API_KEY;
  process.env.SMTP_HOST = "127.0.0.1";
  process.env.SMTP_PORT = String(smtpPort);
  process.env.SMTP_SECURE = "false";
  process.env.SMTP_USER = "reclutamiento.prueba@gmail.test";
  process.env.SMTP_PASSWORD = "contrasena-de-aplicacion";
  process.env.PUBLIC_APP_URL = "https://nexo.test";
  notifications = await import("../src/integrations/notifications.js");
});

after(async () => {
  await new Promise((resolve) => smtpServer.close(resolve));
});

const request = () => ({ id: "req-test", token: "token-de-prueba", role: "Auxiliar de bodega", documents: [], expiresAt: "2026-11-20T12:00:00.000Z", person: { name: "José Alcántara", email: "jose@correo.test" } });

test("solo con SMTP configurado, el correo sale por SMTP y se informa como smtp", async () => {
  assert.equal(notifications.resendConfigured(), false);
  assert.equal(notifications.emailConfigured(), true);
  const result = await notifications.sendDocumentRequest({ request: request(), channel: "email" });
  assert.equal(result.status, "accepted");
  assert.equal(result.provider, "smtp");
  assert.ok(!result.fallbackFrom, "no es un respaldo: no había Resend");
  assert.equal(messages.length, 1);
  assert.match(messages[0], /nexo\.test\/candidate\/token-de-prueba/);
});

test("una persona sin correo falla sin tocar el SMTP", async () => {
  const bad = request();
  bad.person.email = null;
  const result = await notifications.sendDocumentRequest({ request: bad, channel: "email" });
  assert.equal(result.status, "failed");
  assert.match(result.error, /correo/);
  assert.equal(messages.length, 1);
});
