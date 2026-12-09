import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

// El panel de Configuración no debe mostrar WhatsApp como activo mientras Meta no verifique el negocio,
// aunque las credenciales estén cargadas (caso de producción: el envío a destinatarios reales da el error 131031).

const serverEntry = path.join(path.dirname(fileURLToPath(import.meta.url)), "../src/server.js");

async function whatsappService({ port, verified, credentials = true }) {
  const tempDir = await mkdtemp(path.join(tmpdir(), "nexo-wa-"));
  const env = {
    ...process.env,
    PORT: String(port),
    STORE_PATH: path.join(tempDir, "store.json"),
    UPLOADS_DIR: path.join(tempDir, "uploads"),
    ALLOWED_ORIGIN: "*",
    PILOT_RECRUITER_PASSWORD: "clave-de-prueba-2026",
    NOTIFICATIONS_PROVIDER: credentials ? "whatsapp-cloud" : "log",
    ...(credentials ? { WHATSAPP_TOKEN: "token-de-prueba", WHATSAPP_PHONE_NUMBER_ID: "123456", WHATSAPP_API_BASE_URL: "http://localhost:1" } : {}),
  };
  if (!credentials) { delete env.WHATSAPP_TOKEN; delete env.WHATSAPP_PHONE_NUMBER_ID; }
  if (verified) env.WHATSAPP_BUSINESS_VERIFIED = "true"; else delete env.WHATSAPP_BUSINESS_VERIFIED;
  const child = spawn(process.execPath, [serverEntry], { env, stdio: ["ignore", "inherit", "inherit"] });
  try {
    const base = `http://localhost:${port}/api`;
    for (let attempt = 0; attempt < 60; attempt += 1) {
      try { if ((await fetch(`${base}/health`)).ok) break; } catch { /* aún no arranca */ }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    const login = await fetch(`${base}/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "maria.gonzalez@empresa.cl", password: "clave-de-prueba-2026" }) });
    const { token } = await login.json();
    const status = await (await fetch(`${base}/integrations/status`, { headers: { Authorization: `Bearer ${token}` } })).json();
    return status.integrations.services.find((service) => service.id === "whatsapp");
  } finally {
    child.kill();
    await rm(tempDir, { recursive: true, force: true });
  }
}

test("con credenciales cargadas pero sin verificación del negocio, WhatsApp figura pendiente y lo explica", async () => {
  const service = await whatsappService({ port: 4993, verified: false });
  assert.equal(service.state, "pending");
  assert.match(service.detail, /verificar el negocio ante Meta/);
});

test("con el negocio verificado y las credenciales cargadas, WhatsApp figura activo", async () => {
  const service = await whatsappService({ port: 4992, verified: true });
  assert.equal(service.state, "active");
  assert.equal(service.detail, "WhatsApp Cloud API");
});

test("sin credenciales de Meta, WhatsApp figura retirado del piloto y no pendiente", async () => {
  const service = await whatsappService({ port: 4991, verified: false, credentials: false });
  assert.equal(service.state, "out_of_scope");
  assert.match(service.detail, /Retirado del piloto/);
});
