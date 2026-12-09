import crypto from "node:crypto";
import { config } from "../config.js";

// Espejo en Google Sheets para Reclutamiento (marcha blanca). Nexo es la fuente de verdad: la hoja
// solo se escribe, nunca se lee para decidir nada. Una fila por solicitud en "Solicitudes" (upsert por
// ID) y una fila por expediente entregado en "Listos para contrato". Corre fuera del request: si Google
// falla, la app sigue igual y el error queda en sheetsStatus().

const REQUESTS_TAB = "Solicitudes";
const HANDOFF_TAB = "Listos para contrato";
const REQUEST_HEADERS = ["ID solicitud", "Persona", "Cargo", "Perfil", "Estado", "Recibidos", "Total", "Bloqueado por", "Alertas", "Revisión pendiente", "WhatsApp", "Creada", "Actualizada"];
const HANDOFF_HEADERS = ["ID solicitud", "Persona", "Cargo", "Perfil", "Documentos", "Entregado a contratación"];

const statusLabels = {
  pending: "Pendiente de envío",
  collecting: "En carga",
  blocked: "Bloqueada",
  human_review: "En revisión",
  ready_for_entry: "Lista para ingreso",
  closed: "Entregada a contratación",
  revoked: "Link revocado",
};
const whatsappLabels = { accepted: "Enviado", sent: "Salió de Meta", delivered: "Entregado", read: "Leído", failed: "No entregado" };

const state = { lastSyncAt: null, lastError: null, synced: 0 };
let accessToken = null;
let queue = Promise.resolve();

export function sheetsEnabled() {
  return config.sheets.enabled && Boolean(config.sheets.spreadsheetId && config.sheets.serviceAccount);
}

export function sheetsStatus() {
  return { enabled: sheetsEnabled(), ...state };
}

function formatDate(value) {
  return value ? new Date(value).toLocaleString("es-CL", { timeZone: "America/Santiago", dateStyle: "short", timeStyle: "short" }) : "";
}

export function requestRow(request) {
  const documents = request.documents || [];
  const blocking = documents.find((document) => document.id === request.blockingDocumentId);
  const lastWhatsapp = (request.notificationDeliveries || []).at(-1);
  return [
    request.id,
    request.person?.name || "",
    request.role || "",
    request.profileName || request.formName || "",
    statusLabels[request.status] || request.status || "",
    String(documents.filter((document) => document.status === "received").length),
    String(documents.length),
    blocking?.shortName || "",
    String(documents.filter((document) => ["needs_correction", "correction_requested"].includes(document.reviewStatus)).length),
    String(documents.filter((document) => document.status === "received" && document.reviewStatus !== "validated").length),
    lastWhatsapp ? whatsappLabels[lastWhatsapp.status] || lastWhatsapp.status : "",
    formatDate(request.createdAt),
    formatDate(new Date().toISOString()),
  ];
}

function handoffRow(request) {
  return [request.id, request.person?.name || "", request.role || "", request.profileName || request.formName || "", String((request.documents || []).length), formatDate(request.handedOffAt)];
}

function base64url(value) {
  return Buffer.from(value).toString("base64url");
}

async function getAccessToken() {
  if (accessToken && accessToken.expiresAt > Date.now() + 60_000) return accessToken.value;
  const { client_email: clientEmail, private_key: privateKey } = config.sheets.serviceAccount;
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${base64url(JSON.stringify({
    iss: clientEmail,
    scope: "https://www.googleapis.com/auth/spreadsheets",
    aud: config.sheets.tokenUrl,
    iat: now,
    exp: now + 3600,
  }))}`;
  const signature = crypto.createSign("RSA-SHA256").update(unsigned).sign(privateKey).toString("base64url");
  const response = await fetch(config.sheets.tokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${signature}` }),
    signal: AbortSignal.timeout(15_000),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || !payload.access_token) throw new Error(`Google rechazó la cuenta de servicio: ${payload.error_description || payload.error || response.status}`);
  accessToken = { value: payload.access_token, expiresAt: Date.now() + Number(payload.expires_in || 3600) * 1000 };
  return accessToken.value;
}

async function sheetsCall(path, { method = "GET", body } = {}) {
  const token = await getAccessToken();
  const response = await fetch(`${config.sheets.apiBaseUrl.replace(/\/$/, "")}/v4/spreadsheets/${config.sheets.spreadsheetId}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15_000),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`Google Sheets respondió ${response.status}: ${payload.error?.message || "sin detalle"}`);
  return payload;
}

const range = (tab, cells) => encodeURIComponent(`'${tab}'!${cells}`);

// Crea las pestañas y los encabezados que falten: la hoja puede partir vacía.
let tabsReady = false;
async function ensureTabs() {
  if (tabsReady) return;
  const meta = await sheetsCall("?fields=sheets.properties.title");
  const existing = new Set((meta.sheets || []).map((sheet) => sheet.properties?.title));
  const missing = [REQUESTS_TAB, HANDOFF_TAB].filter((title) => !existing.has(title));
  if (missing.length) await sheetsCall(":batchUpdate", { method: "POST", body: { requests: missing.map((title) => ({ addSheet: { properties: { title } } })) } });
  for (const [tab, headers] of [[REQUESTS_TAB, REQUEST_HEADERS], [HANDOFF_TAB, HANDOFF_HEADERS]]) {
    const first = await sheetsCall(`/values/${range(tab, "A1:A1")}`);
    if (!first.values?.length) await sheetsCall(`/values/${range(tab, "A1")}?valueInputOption=RAW`, { method: "PUT", body: { values: [headers] } });
  }
  tabsReady = true;
}

async function rowNumberOf(tab, id) {
  const column = await sheetsCall(`/values/${range(tab, "A:A")}`);
  const index = (column.values || []).findIndex((row) => row[0] === id);
  return index === -1 ? null : index + 1;
}

async function upsertRow(tab, values) {
  const rowNumber = await rowNumberOf(tab, values[0]);
  if (rowNumber) return sheetsCall(`/values/${range(tab, `A${rowNumber}`)}?valueInputOption=RAW`, { method: "PUT", body: { values: [values] } });
  return sheetsCall(`/values/${range(tab, "A1")}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, { method: "POST", body: { values: [values] } });
}

async function syncRequest(request) {
  await ensureTabs();
  await upsertRow(REQUESTS_TAB, requestRow(request));
  if (request.handoff) await upsertRow(HANDOFF_TAB, handoffRow(request));
}

// Para el reset de la demo: borra las filas de datos de las dos pestañas y deja los encabezados.
export async function clearSheetRows() {
  if (!sheetsEnabled()) return false;
  await ensureTabs();
  await sheetsCall(`/values:batchClear`, { method: "POST", body: { ranges: [`'${REQUESTS_TAB}'!A2:Z`, `'${HANDOFF_TAB}'!A2:Z`] } });
  return true;
}

// Encola la sincronización; las escrituras van de a una para que dos cambios seguidos de una
// solicitud nueva no terminen en dos filas (los dos buscarían el ID antes de que exista).
export function queueSheetSync(request) {
  if (!sheetsEnabled()) return queue;
  const snapshot = JSON.parse(JSON.stringify(request));
  queue = queue
    .then(() => syncRequest(snapshot))
    .then(() => {
      state.lastSyncAt = new Date().toISOString();
      state.lastError = null;
      state.synced += 1;
    })
    .catch((error) => {
      state.lastError = error.message;
      console.error("Sincronización con Google Sheets falló:", error.message);
    });
  return queue;
}
