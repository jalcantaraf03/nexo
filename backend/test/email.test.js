import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

// Envío real del link por correo con Resend. Resend se reemplaza por un servidor local que registra lo
// que recibe (RESEND_API_BASE_URL); no usa base de datos. config.js lee el entorno al importarse, por eso
// las variables se fijan antes del import dinámico.

const resendPort = 4996;
const resendRequests = [];
let resendFailure = null;
let resendServer;
let notifications;

before(async () => {
  resendServer = http.createServer((request, response) => {
    let raw = "";
    request.on("data", (chunk) => { raw += chunk; });
    request.on("end", () => {
      resendRequests.push({ url: request.url, authorization: request.headers.authorization, body: JSON.parse(raw) });
      if (resendFailure) {
        response.writeHead(403, { "Content-Type": "application/json" });
        return response.end(JSON.stringify({ message: resendFailure }));
      }
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(JSON.stringify({ id: `email-test-${resendRequests.length}` }));
    });
  });
  await new Promise((resolve) => resendServer.listen(resendPort, resolve));
  process.env.RESEND_API_BASE_URL = `http://localhost:${resendPort}`;
  process.env.RESEND_API_KEY = "re_clave_de_prueba";
  process.env.EMAIL_FROM = "Reclutamiento Nexo <reclutamiento@dominio.test>";
  process.env.PUBLIC_APP_URL = "https://nexo.test";
  notifications = await import("../src/integrations/notifications.js");
});

after(async () => {
  await new Promise((resolve) => resendServer.close(resolve));
});

function sampleRequest(overrides = {}) {
  return {
    id: "req-test",
    token: "token-de-prueba",
    role: "Auxiliar de bodega",
    documents: [
      { id: "afp-afiliacion", shortName: "Afiliación AFP", status: "pending" },
      { id: "antecedentes", shortName: "Antecedentes para fines especiales", status: "pending" },
      { id: "cedula", shortName: "Cédula de identidad", status: "received" },
    ],
    expiresAt: "2026-11-20T12:00:00.000Z",
    person: { name: "Camila Andrea Rojas Pérez", email: "jose@correo.test", phone: "+56 9 1234 5678", rut: "15.432.876-9", ...overrides },
  };
}

test("el canal email manda el link del candidato por Resend con la clave y el remitente configurados", async () => {
  const before = resendRequests.length;
  const result = await notifications.sendDocumentRequest({ request: sampleRequest(), recruiter: { name: "María González" }, channel: "email" });
  assert.equal(result.status, "accepted");
  assert.equal(result.provider, "resend");
  assert.equal(result.recipient, "jose@correo.test");
  assert.equal(result.providerMessageId, `email-test-${before + 1}`);

  const sent = resendRequests.at(-1);
  assert.equal(sent.url, "/emails");
  assert.equal(sent.authorization, "Bearer re_clave_de_prueba");
  assert.equal(sent.body.from, "Reclutamiento Nexo <reclutamiento@dominio.test>");
  assert.deepEqual(sent.body.to, ["jose@correo.test"]);
  assert.match(sent.body.text, /https:\/\/nexo\.test\/candidate\/token-de-prueba/);
  assert.match(sent.body.html, /href="https:\/\/nexo\.test\/candidate\/token-de-prueba"/);
  assert.match(sent.body.text, /Hola Camila,/);
  assert.match(sent.body.text, /María González/);
});

test("el correo no lleva el RUT ni el teléfono de la persona", async () => {
  await notifications.sendDocumentRequest({ request: sampleRequest(), channel: "email" });
  const sent = resendRequests.at(-1);
  const everything = `${sent.body.subject} ${sent.body.text} ${sent.body.html}`;
  assert.ok(!everything.includes("15.432.876-9"), "no debe llevar el RUT");
  assert.ok(!everything.includes("5678"), "no debe llevar el teléfono");
});

test("el recordatorio usa otro asunto y el mismo link", async () => {
  await notifications.sendDocumentRequest({ request: sampleRequest(), channel: "email", type: "reminder" });
  const sent = resendRequests.at(-1);
  assert.match(sent.body.subject, /Recordatorio/);
  assert.match(sent.body.text, /nexo\.test\/candidate\/token-de-prueba/);
});

test("el HTML escapa el nombre y el cargo para que no se inyecte marcado", async () => {
  await notifications.sendDocumentRequest({ request: { ...sampleRequest(), role: "<script>x</script>", person: { ...sampleRequest().person, name: '"><img src=x> Pérez' } }, channel: "email" });
  const { html } = resendRequests.at(-1).body;
  assert.ok(!html.includes("<script>"), "el cargo debe ir escapado");
  assert.ok(!html.includes("<img"), "el nombre debe ir escapado");
});

test("una persona sin correo falla sin llamar a Resend", async () => {
  const before = resendRequests.length;
  const result = await notifications.sendDocumentRequest({ request: sampleRequest({ email: null }), channel: "email" });
  assert.equal(result.status, "failed");
  assert.match(result.error, /correo/);
  assert.equal(resendRequests.length, before);
});

test("si Resend rechaza el envío, el resultado es failed con el motivo de Resend", async () => {
  resendFailure = "The ejemplo.cl domain is not verified.";
  try {
    const result = await notifications.sendDocumentRequest({ request: sampleRequest(), channel: "email" });
    assert.equal(result.status, "failed");
    assert.match(result.error, /not verified/);
  } finally {
    resendFailure = null;
  }
});

test("el canal sms sigue sin mandar nada y no toca Resend", async () => {
  const before = resendRequests.length;
  const result = await notifications.sendDocumentRequest({ request: sampleRequest(), channel: "sms" });
  assert.notEqual(result.status, "accepted");
  assert.equal(resendRequests.length, before);
});

test("el correo lista solo los documentos pendientes por nombre", async () => {
  await notifications.sendDocumentRequest({ request: sampleRequest(), channel: "email" });
  const { text, html } = resendRequests.at(-1).body;
  assert.match(text, /- Afiliación AFP/);
  assert.match(text, /- Antecedentes para fines especiales/);
  assert.ok(!text.includes("Cédula de identidad"), "un documento ya recibido no se pide de nuevo");
  assert.match(html, /<li>Afiliación AFP<\/li>/);
});

test("el correo lleva pie de firma, vencimiento y aviso de seguridad en texto y HTML", async () => {
  await notifications.sendDocumentRequest({ request: sampleRequest(), recruiter: { name: "María González" }, channel: "email" });
  const { text, html } = resendRequests.at(-1).body;
  for (const part of [text, html]) {
    assert.match(part, /María González/);
    assert.match(part, /Reclutamiento · Nexo/);
    assert.match(part, /20 de noviembre de 2026/);
    assert.match(part, /No respondas a este mensaje/);
    assert.match(part, /no lo compartas/);
    assert.match(part, /contraseñas ni datos bancarios/);
  }
  assert.match(html, /^<!doctype html>/);
  assert.match(html, /lang="es"/);
  assert.match(html, /charset="utf-8"/);
});

test("sin lista de documentos el correo sigue siendo válido", async () => {
  const request = { ...sampleRequest(), documents: undefined };
  await notifications.sendDocumentRequest({ request, channel: "email" });
  const { text } = resendRequests.at(-1).body;
  assert.ok(!text.includes("Documentos que necesitamos"));
  assert.match(text, /nexo\.test\/candidate\/token-de-prueba/);
});

test("un correo mal escrito falla antes de llamar a Resend, con un motivo en español", async () => {
  const before = resendRequests.length;
  const result = await notifications.sendDocumentRequest({ request: sampleRequest({ email: "no es un correo" }), channel: "email" });
  assert.equal(result.status, "failed");
  assert.match(result.error, /no es válido/);
  assert.equal(resendRequests.length, before);
});

test("una persona sin nombre no rompe el envío: el saludo queda sin nombre", async () => {
  const result = await notifications.sendDocumentRequest({ request: sampleRequest({ name: "" }), channel: "email" });
  assert.equal(result.status, "accepted");
  const { text, html } = resendRequests.at(-1).body;
  assert.match(text, /^Hola,\n/);
  assert.match(html, />Hola,</);
});

test("el reenvío avisa que el enlace anterior ya no funciona, en texto y HTML; la solicitud normal no", async () => {
  await notifications.sendDocumentRequest({ request: sampleRequest(), channel: "email", type: "resend" });
  const renewed = resendRequests.at(-1).body;
  assert.match(renewed.text, /el anterior ya no funciona/);
  assert.match(renewed.html, /el anterior ya no funciona/);
  await notifications.sendDocumentRequest({ request: sampleRequest(), channel: "email", type: "request" });
  assert.ok(!resendRequests.at(-1).body.text.includes("el anterior ya no funciona"));
});
