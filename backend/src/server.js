import http from "node:http";
import crypto from "node:crypto";
import { config, integrationStatus } from "./config.js";
import { canCandidateUpload, canRequestCorrection, canReviewDocument, isCandidateBlocked, isValidRequestStatus, isValidReviewDecision, requestReadiness } from "./domain/requestRules.js";
import { canGoogleRecruiterSignIn, createSessionToken, hashPassword, verifyPassword } from "./domain/auth.js";
import { agentStatus, reviewDocument } from "./agent/documentAgent.js";
import { agentCriteria, normalizeTrainingAnswers, trainingQuestions } from "./agent/training.js";
import { emailConfigured, resendConfigured, smtpConfigured, sendDocumentRequest, whatsappConfigured } from "./integrations/notifications.js";
import { createHandoff } from "./integrations/onboarding.js";
import { scanUpload } from "./integrations/security.js";
import { queueSheetSync, sheetsStatus } from "./integrations/sheets.js";
import { createUploadTarget, readStoredFile } from "./integrations/storage.js";
import { readStore, writeStore } from "./store/postgresStore.js";
import { buildPerson } from "./domain/people.js";
import { documents, profiles, people, recruiterSeed } from "./seedCatalog.js";

const port = config.port;

const recruiters = recruiterSeed.map((recruiter) => ({ ...recruiter, passwordHash: hashPassword(config.pilotRecruiterPassword) }));

function createRequest({ personId, profileId, role, documentIds, profilesSource = profiles, peopleSource = people }, index = 0) {
  const person = peopleSource.find((item) => item.id === personId);
  if (!person) return null;
  const profile = profilesSource.find((item) => item.id === profileId) || profilesSource[0];
  const allowedIds = new Set(profile.documentIds);
  const selectedIds = (documentIds?.length ? documentIds : profile.documentIds).filter((id) => allowedIds.has(id));
  return {
    id: `req-${crypto.randomUUID()}`,
    token: createRequestToken(person.id),
    personId: person.id,
    person,
    profileId: profile.id,
    profileName: profile.name,
    formName: profile.formName,
    role: role || profile.roles[0],
    status: "pending",
    candidateAccessStatus: "active",
    blockingDocumentId: null,
    blockReasonCode: null,
    blockMessage: null,
    createdAt: new Date(Date.now() - index * 60 * 60 * 1000).toISOString(),
    expiresAt: new Date(Date.now() + config.linkTtlDays * 24 * 60 * 60 * 1000).toISOString(),
    documents: selectedIds.map((id) => ({ ...documents.find((document) => document.id === id), status: "pending", reviewStatus: "not_uploaded", uploadedAt: null, filename: null, extracted: null, alerts: [] })),
    audit: [{ action: "request_created", at: new Date().toISOString(), actor: "recruitment" }],
  };
}

function createRequestToken(personId) {
  return `${personId}-${crypto.randomBytes(5).toString("hex")}`;
}

// readStore/writeStore ahora viven en ./store/postgresStore.js (P2 del roadmap:
// Supabase Postgres es la fuente de verdad, ya no data/store.json).

function resolveAllowedOrigin(requestOrigin) {
  if (config.allowedOrigins.includes("*")) return "*";
  if (requestOrigin && config.allowedOrigins.includes(requestOrigin)) return requestOrigin;
  return config.allowedOrigins[0] || "*";
}

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": resolveAllowedOrigin(response.req?.headers?.origin),
    "Access-Control-Allow-Headers": "Content-Type, Authorization, ngrok-skip-browser-warning",
    "Access-Control-Allow-Methods": "GET,POST,PATCH,OPTIONS",
    // Chrome bloquea con "Failed to fetch" cualquier llamada desde un origen público (ej. Vercel)
    // hacia una red privada/loopback (localhost) si el servidor no confirma esto en el preflight.
    // Ver Private Network Access: https://developer.chrome.com/blog/private-network-access-preflight
    "Access-Control-Allow-Private-Network": "true",
    Vary: "Origin",
  });
  response.end(JSON.stringify(payload));
}

function requestExpiresAt(requestRecord) {
  return requestRecord.expiresAt || new Date(new Date(requestRecord.createdAt).getTime() + config.linkTtlDays * 24 * 60 * 60 * 1000).toISOString();
}

function requestIsExpired(requestRecord) {
  return new Date(requestExpiresAt(requestRecord)).getTime() <= Date.now();
}

function requestIsRevoked(requestRecord) {
  return Boolean(requestRecord.revokedAt) || requestRecord.status === "revoked";
}

function requestCandidateAccessStatus(requestRecord) {
  if (requestRecord.candidateAccessStatus) return requestRecord.candidateAccessStatus;
  if (requestRecord.status === "blocked") return "blocked_document_mismatch";
  if (requestRecord.status === "closed") return "completed";
  return "active";
}

function requestBlockPayload(requestRecord) {
  const blockedDocument = requestRecord.documents.find((document) => document.id === requestRecord.blockingDocumentId) || requestRecord.documents.find((document) => document.status?.startsWith("blocked_"));
  const reasonCode = requestRecord.blockReasonCode || blockedDocument?.blockReasonCode || "document_mismatch";
  return {
    code: "CANDIDATE_BLOCKED",
    candidateAccessStatus: requestCandidateAccessStatus(requestRecord),
    blockingDocumentId: blockedDocument?.id || null,
    reasonCode,
    message: requestRecord.blockMessage || blockedDocument?.correctionMessage || "El documento no corresponde al requisito. Reemplázalo para continuar.",
    canReplaceOnlyDocumentId: blockedDocument?.id || null,
  };
}

function blockedDocumentStatus(code) {
  return {
    wrong_document_type: "blocked_wrong_document",
    identity_mismatch: "blocked_identity_mismatch",
    low_confidence: "blocked_low_confidence",
    format: "blocked_invalid_format",
    legibility: "blocked_illegible",
    validity: "blocked_expired",
    missing_page: "blocked_missing_page",
    malware: "blocked_malware",
  }[code] || "blocked_document_mismatch";
}

function requestUnavailableMessage(requestRecord) {
  if (requestIsRevoked(requestRecord)) return "Este link fue revocado por Reclutamiento. Solicita un nuevo enlace.";
  if (requestIsExpired(requestRecord)) return "Este link expiró. Solicita uno nuevo a Reclutamiento.";
  return null;
}

// Lo único que necesita el portal del postulante (link público, sin sesión): sin RUT, teléfono, correo,
// notas de ajustes razonables, auditoría, avisos de WhatsApp ni lo que extrajo el agente.
const publicDocumentFields = ["id", "name", "shortName", "type", "rule", "status", "reviewStatus", "correctionMessage", "alert", "filename", "blockReasonCode", "uploadedAt"];
function publicCandidateRequest(requestRecord) {
  return {
    id: requestRecord.id,
    profileId: requestRecord.profileId,
    formName: requestRecord.formName,
    role: requestRecord.role,
    status: requestRecord.status,
    candidateAccessStatus: requestRecord.candidateAccessStatus,
    blockingDocumentId: requestRecord.blockingDocumentId,
    blockReasonCode: requestRecord.blockReasonCode,
    blockMessage: requestRecord.blockMessage,
    expiresAt: requestRecord.expiresAt,
    revokedAt: requestRecord.revokedAt || null,
    privacyConsentAt: privacyConsentOf(requestRecord)?.at || null,
    privacyConsentVersion: privacyConsentOf(requestRecord)?.version || null,
    person: { name: requestRecord.person?.name || "" },
    documents: (requestRecord.documents || []).map((document) => Object.fromEntries(publicDocumentFields.map((field) => [field, document[field] ?? null]))),
  };
}

function buildRequestSummary(requestRecord) {
  const received = requestRecord.documents.filter((document) => document.status === "received");
  const alerts = requestRecord.documents.filter((document) => ["needs_correction", "correction_requested"].includes(document.reviewStatus));
  const pending = requestRecord.documents.filter((document) => document.status !== "received");
  const blocked = requestRecord.documents.filter((document) => document.status?.startsWith("blocked_"));
  const humanReview = requestRecord.documents.filter((document) => document.status === "received" && document.reviewStatus !== "validated");
  return { candidate: requestRecord.person, role: requestRecord.role, formName: requestRecord.formName, status: requestRecord.status, candidateAccessStatus: requestCandidateAccessStatus(requestRecord), blockingDocumentId: requestRecord.blockingDocumentId || null, blockReasonCode: requestRecord.blockReasonCode || null, blockMessage: requestRecord.blockMessage || null, expiresAt: requestExpiresAt(requestRecord), revokedAt: requestRecord.revokedAt || null, total: requestRecord.documents.length, received: received.length, pending: pending.length, blocked: blocked.length, alerts: alerts.length, reviewPending: humanReview.length, readyForEntry: pending.length === 0 && blocked.length === 0 && alerts.length === 0 && humanReview.length === 0, documents: requestRecord.documents.map((document) => ({ id: document.id, name: document.shortName, status: document.status, reviewStatus: document.reviewStatus, blockReasonCode: document.blockReasonCode || null, extracted: document.extracted, securityScan: document.securityScan || null })) };
}

function decodeFileContent(fileContent) {
  if (!fileContent || typeof fileContent !== "string") return null;
  try {
    return Buffer.from(fileContent, "base64");
  } catch {
    return null;
  }
}

function validateUpload(document, body) {
  const filename = String(body.filename || "").trim();
  const mimeType = String(body.mimeType || "").toLowerCase();
  const fileSize = Number(body.fileSize || 0);
  const isPhoto = document.type.includes("JPG");
  const allowedMimeTypes = isPhoto ? ["image/jpeg", "image/png"] : ["application/pdf"];
  if (!filename) return "El archivo debe tener nombre.";
  if (!allowedMimeTypes.includes(mimeType)) return `Formato no válido para ${document.shortName}.`;
  if (!Number.isFinite(fileSize) || fileSize <= 0) return "No pudimos validar el tamaño del archivo.";
  if (fileSize > config.maxUploadBytes) return `El archivo supera el máximo de ${Math.round(config.maxUploadBytes / 1024 / 1024)} MB.`;
  return null;
}

// Base64 infla el archivo real ~4/3, más el JSON que lo envuelve (filename, mimeType, etc.) —
// el margen cubre eso para que un archivo real bajo config.maxUploadBytes no se rechace acá,
// antes de llegar a validateUpload() (que sí conoce el documento y da el mensaje específico).
const MAX_BODY_BYTES = Math.ceil(config.maxUploadBytes * 1.4) + 4096;

// Estado de cada servicio en palabras, calculado de la configuración real (lo muestra el panel tal cual).
function servicesStatus() {
  const sheets = sheetsStatus();
  const realAi = config.providers.ocr === "anthropic" && Boolean(config.anthropicApiKey);
  return [
    { id: "ai", label: "Lectura con IA", state: realAi ? "active" : "pending", detail: realAi ? `Anthropic · ${config.anthropicModel}` : "Simulada: falta la key de Anthropic" },
    { id: "files", label: "Archivos", state: "active", detail: process.env.UPLOADS_DIR ? "Disco persistente del servidor" : "Disco local" },
    // WhatsApp está construido y probado, pero se retiró del piloto: Meta exige verificar el negocio y no hay cuenta conectada.
    // Sin credenciales figura fuera de alcance; con credenciales sin verificar, pendiente; solo con verificación declarada, activo.
    { id: "whatsapp", label: "Envío por WhatsApp", state: !whatsappConfigured() ? "out_of_scope" : process.env.WHATSAPP_BUSINESS_VERIFIED === "true" ? "active" : "pending", detail: !whatsappConfigured() ? "Retirado del piloto: el código existe, pero no hay cuenta de Meta conectada" : process.env.WHATSAPP_BUSINESS_VERIFIED === "true" ? "WhatsApp Cloud API" : "Construido; no opera con destinatarios reales hasta verificar el negocio ante Meta" },
    { id: "email", label: "Envío por correo", state: emailConfigured() ? "active" : "pending", detail: !emailConfigured() ? "Falta la key de Resend" : [resendConfigured() ? `Resend · ${config.resend.from}` : null, smtpConfigured() ? `${resendConfigured() ? "respaldo " : ""}SMTP · ${config.smtp.user}` : null].filter(Boolean).join(" + ") },
    { id: "sheets", label: "Espejo en Google Sheets", state: !sheets.enabled ? "pending" : sheets.lastError ? "error" : "active", detail: !sheets.enabled ? "Sin configurar" : sheets.lastError ? `Último error: ${sheets.lastError}` : "Planilla de Reclutamiento" },
    { id: "handoff", label: "Entrega a contratación", state: sheets.enabled ? "active" : "pending", detail: sheets.enabled ? "Pestaña «Listos para contrato»" : "Sin destino configurado" },
    { id: "antivirus", label: "Antivirus", state: "out_of_scope", detail: "Fuera del alcance de esta versión" },
  ];
}

// Guarda y, después, encola para Google Sheets solo las solicitudes que cambiaron respecto de lo leído.
async function persist(store) {
  const snapshots = store._requestSnapshots || new Map();
  const changed = (store.requests || []).filter((item) => snapshots.get(item.id) !== JSON.stringify(item));
  await writeStore(store);
  for (const item of changed) queueSheetSync(item);
}

function readRawBody(request) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    request.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) reject(new Error(`El cuerpo de la solicitud supera el máximo de ${Math.round(config.maxUploadBytes / 1024 / 1024)} MB.`));
      chunks.push(chunk);
    });
    request.on("end", () => resolve(Buffer.concat(chunks)));
    request.on("error", reject);
  });
}

function parseJsonBody(raw) {
  if (!raw.length) return {};
  try { return JSON.parse(raw.toString("utf8")); } catch { throw new Error("El cuerpo debe ser JSON válido."); }
}

async function readBody(request) {
  return parseJsonBody(await readRawBody(request));
}

// X-Hub-Signature-256 = "sha256=" + HMAC-SHA256(cuerpo crudo, app secret de Meta).
function validWhatsAppSignature(raw, header) {
  if (!config.whatsapp.appSecret || !header?.startsWith("sha256=")) return false;
  const expected = Buffer.from(crypto.createHmac("sha256", config.whatsapp.appSecret).update(raw).digest("hex"));
  const received = Buffer.from(header.slice("sha256=".length));
  return expected.length === received.length && crypto.timingSafeEqual(expected, received);
}

// Deja rastro del envío: el wamid queda en notificationDeliveries (persistido) para que el
// webhook encuentre la solicitud, y el resultado queda en la auditoría.
function recordNotification(requestRecord, notification) {
  requestRecord.audit ||= [];
  if (notification.provider === "resend" || notification.provider === "smtp") {
    if (notification.status === "accepted") {
      requestRecord.audit.push({ action: "email_sent", provider: notification.provider, providerMessageId: notification.providerMessageId, type: notification.type, at: notification.queuedAt, actor: "recruitment", ...(notification.fallbackFrom ? { fallbackFrom: notification.fallbackFrom } : {}) });
    } else {
      requestRecord.audit.push({ action: "email_send_failed", type: notification.type, error: notification.error, at: notification.queuedAt, actor: "recruitment" });
    }
    return;
  }
  if (notification.provider !== "whatsapp-cloud") return;
  if (notification.status === "accepted") {
    requestRecord.notificationDeliveries ||= [];
    requestRecord.notificationDeliveries.push({ providerMessageId: notification.providerMessageId, status: "accepted", at: notification.queuedAt, receivedAt: notification.queuedAt, type: notification.type });
    requestRecord.audit.push({ action: "whatsapp_sent", providerMessageId: notification.providerMessageId, type: notification.type, at: notification.queuedAt, actor: "recruitment" });
  } else {
    requestRecord.audit.push({ action: "whatsapp_send_failed", type: notification.type, error: notification.error, at: notification.queuedAt, actor: "recruitment" });
  }
}

function getBearerToken(request) {
  const header = request.headers.authorization || "";
  const [scheme, token] = header.split(" ");
  return scheme === "Bearer" && token ? token : null;
}

function findActiveSession(store, token) {
  if (!token) return null;
  const session = (store.sessions || []).find((item) => item.token === token);
  if (!session) return null;
  if (new Date(session.expiresAt).getTime() <= Date.now()) return null;
  return session;
}

function currentRecruiter(store, request) {
  const session = findActiveSession(store, getBearerToken(request));
  if (!session) return null;
  return (store.recruiters || []).find((item) => item.id === session.recruiterId) || null;
}

function publicRecruiter(recruiter) {
  return { id: recruiter.id, name: recruiter.name, email: recruiter.email };
}

const CLOSED_REQUEST_MESSAGE = "El expediente ya fue entregado a contratación y no admite cambios.";

// Consentimiento para el tratamiento de datos personales (Ley 19.628, art. 4: autorización informada del titular).
// La persona lo da en la primera pantalla de su link y, sin él, la API no recibe documentos. La prueba del
// consentimiento es el evento de auditoría (append-only): en Postgres la solicitud no tiene columna propia y el
// estado se deriva de ese evento al leer, así no hace falta migrar el esquema.
const PRIVACY_CONSENT_VERSION = "2026-12-06";
const PRIVACY_CONSENT_PURPOSES = ["dataProcessing", "automatedReview"];
const PRIVACY_CONSENT_REQUIRED_MESSAGE = "Antes de subir documentos debes aceptar el tratamiento de tus datos personales.";
function privacyConsentOf(requestRecord) {
  if (requestRecord.privacyConsentAt) return { at: requestRecord.privacyConsentAt, version: requestRecord.privacyConsentVersion || null };
  const event = (requestRecord.audit || []).find((entry) => entry.action === "privacy_consent_accepted");
  return event ? { at: event.at, version: event.version || null } : null;
}

// Serialización en memoria por solicitud: persist() upsertea la solicitud entera, así que
// dos requests concurrentes sobre la misma se pisaban (last-write-wins). Cada operación
// que muta una solicitud espera a que termine la anterior sobre ese mismo requestId.
// Alcance: un solo proceso (Render corre una instancia); no protege entre instancias.
const requestLocks = new Map();
function withRequestLock(requestId, fn) {
  const previous = requestLocks.get(requestId) || Promise.resolve();
  const run = previous.then(fn);
  const tail = run.catch(() => {});
  requestLocks.set(requestId, tail);
  tail.then(() => {
    if (requestLocks.get(requestId) === tail) requestLocks.delete(requestId);
  });
  return run;
}

// Rutas que leen-modifican-escriben una solicitud y por eso van serializadas.
function lockedRequestId(method, route) {
  if (method === "POST" && route[0] === "candidate" && route[1] && route[2] === "consent") return `candidate:${route[1]}`;
  if (route[0] !== "requests" || !route[1]) return null;
  if (method === "POST" && route[2] === "dispatch") return route[1];
  if (method === "POST" && route[2] === "handoff") return route[1];
  // remind, resend y revoke también leen-modifican-escriben y esperan al proveedor de envío: un doble clic no debe duplicar correos ni invalidar el link recién enviado.
  if (method === "POST" && ["remind", "resend", "revoke"].includes(route[2])) return route[1];
  if (method === "POST" && route[2] === "documents" && ["upload", "review", "request-correction"].includes(route[4])) return route[1];
  return null;
}

async function handleRequest(request, response) {
  if (request.method === "OPTIONS") return sendJson(response, 204, {});
  const parsedUrl = new URL(request.url, `http://${request.headers.host || "localhost"}`);
  const route = parsedUrl.pathname.replace(/^\/api\/?/, "").split("/").filter(Boolean);
  const lockId = lockedRequestId(request.method, route);
  // El store se lee DENTRO del lock: si no, la segunda operación trabajaría sobre una foto vieja.
  if (lockId) return withRequestLock(lockId, () => handleRoute(request, response, route, parsedUrl));
  return handleRoute(request, response, route, parsedUrl);
}

async function handleRoute(request, response, route, parsedUrl) {

  if (request.method === "GET" && route[0] === "health") return sendJson(response, 200, { ok: true, service: "nexo-api", timestamp: new Date().toISOString() });

  const store = await readStore();
  store.recruiters ||= recruiters;
  store.sessions ||= [];
  const recruiter = currentRecruiter(store, request);
  const requireAuth = () => { if (!recruiter) { sendJson(response, 401, { message: "Sesión inválida o expirada. Inicia sesión nuevamente." }); return true; } return false; };

  if (route[0] === "auth" && route[1] === "login" && request.method === "POST") {
    const body = await readBody(request);
    const match = store.recruiters.find((item) => item.email.toLowerCase() === String(body.email || "").toLowerCase());
    if (!match || !verifyPassword(body.password, match.passwordHash)) return sendJson(response, 401, { message: "Correo o contraseña incorrectos." });
    const token = createSessionToken();
    const expiresAt = new Date(Date.now() + config.sessionTtlHours * 60 * 60 * 1000).toISOString();
    store.sessions.push({ token, recruiterId: match.id, createdAt: new Date().toISOString(), expiresAt });
    await persist(store);
    return sendJson(response, 200, { token, expiresAt, recruiter: publicRecruiter(match) });
  }
  if (route[0] === "auth" && route[1] === "google" && request.method === "POST") {
    if (!config.googleClientId) return sendJson(response, 503, { message: "Login con Google no está configurado (falta GOOGLE_CLIENT_ID)." });
    const body = await readBody(request);
    if (!body.credential) return sendJson(response, 400, { message: "Falta el credential de Google." });
    let claims;
    try {
      const verifyResponse = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(body.credential)}`);
      if (!verifyResponse.ok) return sendJson(response, 401, { message: "Token de Google inválido o expirado." });
      claims = await verifyResponse.json();
    } catch {
      return sendJson(response, 502, { message: "No pudimos validar el token con Google." });
    }
    if (claims.aud !== config.googleClientId) return sendJson(response, 401, { message: "El token no corresponde a esta aplicación." });
    if (String(claims.email_verified) !== "true") return sendJson(response, 401, { message: "El correo de Google no está verificado." });
    const email = String(claims.email || "");
    let googleRecruiter = store.recruiters.find((item) => item.email.toLowerCase() === email.toLowerCase());
    if (!canGoogleRecruiterSignIn({ email, allowedDomain: config.googleAllowedDomain, recruiterExists: Boolean(googleRecruiter) })) {
      return sendJson(response, 403, { message: "Tu cuenta de Google no está habilitada. Contacta a Reclutamiento para que te dé acceso." });
    }
    if (!googleRecruiter) {
      googleRecruiter = { id: crypto.randomUUID(), name: claims.name || email, email, passwordHash: null, provider: "google" };
      store.recruiters.push(googleRecruiter);
    }
    const googleToken = createSessionToken();
    const googleExpiresAt = new Date(Date.now() + config.sessionTtlHours * 60 * 60 * 1000).toISOString();
    store.sessions.push({ token: googleToken, recruiterId: googleRecruiter.id, createdAt: new Date().toISOString(), expiresAt: googleExpiresAt });
    await persist(store);
    return sendJson(response, 200, { token: googleToken, expiresAt: googleExpiresAt, recruiter: publicRecruiter(googleRecruiter) });
  }
  if (route[0] === "auth" && route[1] === "session" && request.method === "GET") {
    if (requireAuth()) return;
    return sendJson(response, 200, { recruiter: publicRecruiter(recruiter) });
  }
  if (route[0] === "auth" && route[1] === "logout" && request.method === "POST") {
    const token = getBearerToken(request);
    const before = store.sessions.length;
    store.sessions = store.sessions.filter((item) => item.token !== token);
    if (store.sessions.length !== before) await persist(store);
    return sendJson(response, 200, { ok: true });
  }
  if (request.method === "GET" && route[0] === "integrations" && route[1] === "status") {
    if (requireAuth()) return;
    return sendJson(response, 200, { integrations: { ...integrationStatus(), services: servicesStatus(), criteria: agentCriteria(store.agentTraining?.answers) }, sheets: sheetsStatus(), agent: agentStatus(), limits: { linkTtlDays: config.linkTtlDays, maxUploadBytes: config.maxUploadBytes } });
  }
  if (route[0] === "integrations" && route[1] === "whatsapp" && route[2] === "webhook") {
    if (request.method === "GET") {
      const mode = parsedUrl.searchParams.get("hub.mode");
      const verifyToken = parsedUrl.searchParams.get("hub.verify_token");
      const challenge = parsedUrl.searchParams.get("hub.challenge") || "";
      if (mode === "subscribe" && verifyToken === config.whatsappWebhookVerifyToken) {
        response.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
        return response.end(challenge);
      }
      return sendJson(response, 403, { message: "Token de verificación inválido." });
    }
    if (request.method === "POST") {
      const raw = await readRawBody(request);
      if (!validWhatsAppSignature(raw, request.headers["x-hub-signature-256"])) return sendJson(response, 401, { message: "Firma de WhatsApp inválida." });
      const body = parseJsonBody(raw);
      const allowedStatuses = new Set(["sent", "delivered", "read", "failed"]);
      const statuses = (body.entry || []).flatMap((entry) => (entry.changes || []).flatMap((change) => change.value?.statuses || []));
      let recorded = 0;
      let duplicates = 0;
      for (const item of statuses) {
        if (!item?.id || !allowedStatuses.has(item.status)) continue;
        const requestRecord = store.requests.find((candidate) => candidate.id === item.biz_opaque_callback_data)
          || store.requests.find((candidate) => (candidate.notificationDeliveries || []).some((entry) => entry.providerMessageId === item.id));
        if (!requestRecord) continue;
        requestRecord.notificationDeliveries ||= [];
        if (requestRecord.notificationDeliveries.some((entry) => entry.providerMessageId === item.id && entry.status === item.status)) { duplicates += 1; continue; }
        const at = item.timestamp ? new Date(Number(item.timestamp) * 1000).toISOString() : new Date().toISOString();
        const error = item.errors?.[0] ? `${item.errors[0].code} ${item.errors[0].title}` : undefined;
        requestRecord.notificationDeliveries.push({ providerMessageId: item.id, status: item.status, at, receivedAt: new Date().toISOString(), ...(error ? { error } : {}) });
        requestRecord.audit ||= [];
        requestRecord.audit.push({ action: "whatsapp_status_update", providerMessageId: item.id, status: item.status, at, actor: "whatsapp_webhook", ...(error ? { error } : {}) });
        recorded += 1;
      }
      if (recorded) await persist(store);
      // Siempre 200 con firma válida: Meta reintenta cualquier otra respuesta.
      return sendJson(response, 200, { ok: true, recorded, duplicates });
    }
    return sendJson(response, 405, { message: "Método no permitido." });
  }
  if (request.method === "GET" && route[0] === "agent" && route[1] === "status") {
    if (requireAuth()) return;
    return sendJson(response, 200, { agent: agentStatus() });
  }
  if (request.method === "GET" && route[0] === "agent" && route[1] === "training" && route[2] === "cases") {
    if (requireAuth()) return;
    return sendJson(response, 200, { cases: store.agentTrainingCases || [] });
  }
  if (request.method === "POST" && route[0] === "agent" && route[1] === "training" && route[2] === "cases") {
    if (requireAuth()) return;
    const body = await readBody(request);
    const person = store.people.find((item) => item.id === body.personId) || store.people[0];
    const document = documents.find((item) => item.id === body.documentId);
    const allowedDecisions = new Set(["approved", "needs_correction", "human_review"]);
    if (!person || !document) return sendJson(response, 400, { message: "personId y documentId deben corresponder al catálogo." });
    if (!allowedDecisions.has(body.expectedDecision)) return sendJson(response, 400, { message: "La decisión esperada no es válida." });
    const mimeType = body.mimeType || (document.type.includes("JPG") ? "image/jpeg" : "application/pdf");
    const analysis = await reviewDocument({ document, person, replacement: Boolean(body.replacement), mimeType, fileSize: Number(body.fileSize || 180000), signals: { ...body, filename: body.filename || "training-document.pdf" }, criteria: agentCriteria(store.agentTraining?.answers) });
    const actualDecision = analysis.status === "blocked" ? "needs_correction" : "human_review";
    const trainingCase = {
      id: `case-${crypto.randomUUID()}`,
      createdAt: new Date().toISOString(),
      actor: body.actor || "recruitment",
      title: String(body.title || `Caso ${document.shortName}`).trim(),
      scenario: String(body.scenario || "").trim(),
      reviewerNote: String(body.reviewerNote || "").trim(),
      input: { personId: person.id, documentId: document.id, filename: body.filename || "training-document.pdf", mimeType, fileSize: Number(body.fileSize || 180000) },
      expectedDecision: body.expectedDecision,
      actualDecision,
      status: actualDecision === body.expectedDecision ? "aligned" : "needs_review",
      analysis,
    };
    store.agentTrainingCases ||= [];
    store.agentTrainingCases.unshift(trainingCase);
    await persist(store);
    return sendJson(response, 201, { trainingCase, cases: store.agentTrainingCases });
  }
  if (request.method === "GET" && route[0] === "agent" && route[1] === "training" && route.length === 2) {
    if (requireAuth()) return;
    const training = store.agentTraining || { answers: {}, updatedAt: null, answered: 0 };
    return sendJson(response, 200, { questions: trainingQuestions, training, defaults: agentCriteria({}), cases: store.agentTrainingCases || [] });
  }
  if (request.method === "POST" && route[0] === "agent" && route[1] === "training" && route.length === 2) {
    if (requireAuth()) return;
    const body = await readBody(request);
    const answers = normalizeTrainingAnswers(body.answers);
    store.agentTraining = { answers, updatedAt: new Date().toISOString(), answered: Object.keys(answers).length, actor: body.actor || "recruitment" };
    await persist(store);
    return sendJson(response, 200, { training: store.agentTraining, questions: trainingQuestions });
  }
  if (request.method === "POST" && route[0] === "agent" && route[1] === "simulate") {
    if (requireAuth()) return;
    const body = await readBody(request);
    const person = store.people.find((item) => item.id === body.personId) || store.people[0];
    const document = documents.find((item) => item.id === body.documentId);
    if (!person || !document) return sendJson(response, 400, { message: "personId y documentId deben corresponder al catálogo." });
    const analysis = await reviewDocument({ document, person, replacement: Boolean(body.replacement), mimeType: body.mimeType || (document.type.includes("JPG") ? "image/jpeg" : "application/pdf"), fileSize: body.fileSize || 180000, signals: { ...body, filename: body.filename || "simulation-document.pdf" }, criteria: agentCriteria(store.agentTraining?.answers) });
    return sendJson(response, 200, { person, document, analysis, simulated: true });
  }
  if (request.method === "POST" && route[0] === "people" && route.length === 1) {
    if (requireAuth()) return;
    const body = await readBody(request);
    const { person, error } = buildPerson(body);
    if (error) return sendJson(response, 400, { message: error });
    const duplicate = store.people.find((item) => String(item.email || "").toLowerCase() === person.email || String(item.rut || "") === person.rut);
    if (duplicate) return sendJson(response, 409, { message: `Ya existe una persona con ese ${String(duplicate.rut || "") === person.rut ? "RUT" : "correo"}: ${duplicate.name}.`, person: duplicate });
    const created = { id: `p-${crypto.randomUUID().slice(0, 8)}`, ...person, time: "Ahora", createdAt: new Date().toISOString() };
    store.people.push(created);
    await persist(store);
    return sendJson(response, 201, { person: created });
  }
  if (request.method === "GET" && route[0] === "people") {
    if (requireAuth()) return;
    const query = (parsedUrl.searchParams.get("query") || "").toLowerCase();
    const result = store.people.filter((person) => [person.name, person.email, person.rut].some((field) => field.toLowerCase().includes(query)));
    return sendJson(response, 200, { people: result });
  }
  if (request.method === "GET" && route[0] === "profiles") {
    if (requireAuth()) return;
    return sendJson(response, 200, { profiles: store.profiles });
  }
  if (request.method === "POST" && route[0] === "profiles" && route.length === 1) {
    if (requireAuth()) return;
    const body = await readBody(request);
    const name = String(body.name || "").trim();
    const roles = Array.isArray(body.roles) ? [...new Set(body.roles.map((role) => String(role).trim()).filter(Boolean))] : [];
    const documentIds = Array.isArray(body.documentIds) ? [...new Set(body.documentIds.filter((id) => documents.some((document) => document.id === id)))] : [];
    if (name.length < 3) return sendJson(response, 400, { message: "Escribe el nombre de la plantilla (mínimo 3 letras)." });
    if (!roles.length) return sendJson(response, 400, { message: "Agrega al menos un cargo para la plantilla." });
    if (!documentIds.length) return sendJson(response, 400, { message: "Elige al menos un documento para la plantilla." });
    const base = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "plantilla";
    let code = base;
    for (let suffix = 2; store.profiles.some((item) => item.id === code); suffix += 1) code = `${base}-${suffix}`;
    const profile = {
      id: code,
      name,
      description: String(body.description || "").trim() || `Plantilla para ${roles.join(", ")}`,
      formName: String(body.formName || "").trim() || `Ingreso ${name}`,
      owner: "Reclutamiento Nexo",
      roles,
      documentIds,
      version: "v1.0",
      status: "Activa",
      updatedAt: new Date().toISOString(),
    };
    store.profiles.push(profile);
    await persist(store);
    return sendJson(response, 201, { profile });
  }
  if (request.method === "PATCH" && route[0] === "profiles" && route.length === 2) {
    if (requireAuth()) return;
    const profile = store.profiles.find((item) => item.id === route[1]);
    if (!profile) return sendJson(response, 404, { message: "Perfil no encontrado." });
    const body = await readBody(request);
    const documentIds = Array.isArray(body.documentIds) ? [...new Set(body.documentIds.filter((id) => documents.some((document) => document.id === id)))] : profile.documentIds;
    const roles = Array.isArray(body.roles) ? body.roles.map((role) => String(role).trim()).filter(Boolean) : profile.roles;
    if (!documentIds.length || !roles.length) return sendJson(response, 400, { message: "El perfil debe conservar al menos un cargo y un documento." });
    Object.assign(profile, {
      name: String(body.name || profile.name).trim(),
      description: String(body.description || profile.description).trim(),
      formName: String(body.formName || profile.formName).trim(),
      owner: String(body.owner || profile.owner || "Reclutamiento Nexo").trim(),
      roles,
      documentIds,
      version: String(body.version || profile.version || "v1.0"),
      updatedAt: body.updatedAt || new Date().toISOString(),
    });
    await persist(store);
    return sendJson(response, 200, { profile });
  }
  if (request.method === "GET" && route[0] === "requests" && route.length === 1) {
    if (requireAuth()) return;
    return sendJson(response, 200, { requests: store.requests });
  }
  if (request.method === "GET" && route[0] === "requests" && route.length === 2) {
    if (requireAuth()) return;
    const found = store.requests.find((item) => item.id === route[1]);
    return found ? sendJson(response, 200, { request: found }) : sendJson(response, 404, { message: "Solicitud no encontrada." });
  }
  if (request.method === "GET" && route[0] === "candidate" && route.length === 2) {
    const found = store.requests.find((item) => item.token === route[1]);
    if (!found) return sendJson(response, 404, { message: "Link no encontrado." });
    found.expiresAt ||= requestExpiresAt(found);
    found.candidateAccessStatus ||= requestCandidateAccessStatus(found);
    if (found.status === "blocked" && !found.blockingDocumentId) {
      const block = requestBlockPayload(found);
      found.blockingDocumentId = block.blockingDocumentId;
      found.blockReasonCode = block.reasonCode;
      found.blockMessage = block.message;
    }
    const unavailableMessage = requestUnavailableMessage(found);
    return unavailableMessage ? sendJson(response, 410, { message: unavailableMessage, expiresAt: found.expiresAt, revokedAt: found.revokedAt || null }) : sendJson(response, 200, { request: publicCandidateRequest(found) });
  }
  if (request.method === "POST" && route[0] === "candidate" && route.length === 3 && route[2] === "consent") {
    const found = store.requests.find((item) => item.token === route[1]);
    if (!found) return sendJson(response, 404, { message: "Link no encontrado." });
    const unavailableMessage = requestUnavailableMessage(found);
    if (unavailableMessage) return sendJson(response, 410, { message: unavailableMessage, expiresAt: requestExpiresAt(found), revokedAt: found.revokedAt || null });
    const body = await readBody(request);
    const missing = PRIVACY_CONSENT_PURPOSES.filter((purpose) => body?.[purpose] !== true);
    if (missing.length) return sendJson(response, 400, { message: "Para continuar debes marcar las dos autorizaciones.", missing });
    if (!privacyConsentOf(found)) {
      const at = new Date().toISOString();
      found.privacyConsentAt = at;
      found.privacyConsentVersion = PRIVACY_CONSENT_VERSION;
      found.audit ||= [];
      found.audit.push({ action: "privacy_consent_accepted", at, actor: "candidate", version: PRIVACY_CONSENT_VERSION, purposes: PRIVACY_CONSENT_PURPOSES, law: "Ley 19.628" });
      await persist(store);
    }
    return sendJson(response, 200, { request: publicCandidateRequest(found) });
  }
  if (request.method === "POST" && route[0] === "requests" && route.length === 1) {
    if (requireAuth()) return;
    const body = await readBody(request);
    if (!body.personId || !body.profileId) return sendJson(response, 400, { message: "personId y profileId son obligatorios." });
    const newRequest = createRequest({ ...body, profilesSource: store.profiles, peopleSource: store.people });
    if (!newRequest) return sendJson(response, 400, { message: "La persona indicada no existe." });
    store.requests.unshift(newRequest);
    await persist(store);
    return sendJson(response, 201, { request: newRequest });
  }
  if (request.method === "POST" && route[0] === "requests" && route[2] === "dispatch") {
    if (requireAuth()) return;
    const requestRecord = store.requests.find((item) => item.id === route[1]);
    if (!requestRecord) return sendJson(response, 404, { message: "Solicitud no encontrada." });
    const unavailableMessage = requestUnavailableMessage(requestRecord);
    if (unavailableMessage) return sendJson(response, 410, { message: unavailableMessage });
    if (requestRecord.status === "closed") return sendJson(response, 409, { message: CLOSED_REQUEST_MESSAGE });
    const body = await readBody(request);
    const notification = await sendDocumentRequest({ request: requestRecord, recruiter, channel: body.channel || "email" });
    recordNotification(requestRecord, notification);
    if (notification.status === "failed") {
      await persist(store);
      return sendJson(response, 502, { message: `No se pudo enviar ${notification.channel === "email" ? "el correo" : "el WhatsApp"}: ${notification.error}`, notification, request: requestRecord });
    }
    requestRecord.dispatchedAt = notification.queuedAt;
    requestRecord.dispatchedChannel = notification.channel;
    requestRecord.status = "collecting";
    requestRecord.audit ||= [];
    requestRecord.audit.push({ action: "request_dispatched", at: notification.queuedAt, actor: "recruitment", channel: notification.channel });
    await persist(store);
    return sendJson(response, 200, { notification, request: requestRecord });
  }
  if (request.method === "GET" && route[0] === "requests" && route[2] === "activity") {
    if (requireAuth()) return;
    const requestRecord = store.requests.find((item) => item.id === route[1]);
    if (!requestRecord) return sendJson(response, 404, { message: "Solicitud no encontrada." });
    return sendJson(response, 200, { requestId: requestRecord.id, activity: requestRecord.audit || [] });
  }
  if (request.method === "POST" && route[0] === "requests" && route[2] === "remind") {
    if (requireAuth()) return;
    const requestRecord = store.requests.find((item) => item.id === route[1]);
    if (!requestRecord) return sendJson(response, 404, { message: "Solicitud no encontrada." });
    const unavailableMessage = requestUnavailableMessage(requestRecord);
    if (unavailableMessage) return sendJson(response, 410, { message: unavailableMessage });
    if (requestRecord.status === "closed") return sendJson(response, 409, { message: CLOSED_REQUEST_MESSAGE });
    const body = await readBody(request);
    const notification = await sendDocumentRequest({ request: requestRecord, recruiter, channel: body.channel || requestRecord.dispatchedChannel || "email", type: "reminder" });
    recordNotification(requestRecord, notification);
    if (notification.status === "failed") {
      await persist(store);
      return sendJson(response, 502, { message: `No se pudo enviar ${notification.channel === "email" ? "el correo" : "el WhatsApp"}: ${notification.error}`, notification, request: requestRecord });
    }
    if (notification.status !== "accepted") {
      // Sin proveedor activo no salió nada: no se cuenta ni se registra como enviado.
      requestRecord.audit ||= [];
      requestRecord.audit.push({ action: "reminder_not_delivered", at: notification.queuedAt, actor: "recruitment", channel: notification.channel });
      await persist(store);
      return sendJson(response, 200, { notification, request: requestRecord });
    }
    requestRecord.lastReminderAt = notification.queuedAt;
    requestRecord.lastReminderChannel = notification.channel;
    requestRecord.reminderCount = (requestRecord.reminderCount || 0) + 1;
    requestRecord.audit ||= [];
    requestRecord.audit.push({ action: "reminder_sent", at: notification.queuedAt, actor: "recruitment", channel: notification.channel, count: requestRecord.reminderCount });
    await persist(store);
    return sendJson(response, 200, { notification, request: requestRecord });
  }
  if (request.method === "POST" && route[0] === "requests" && route[2] === "revoke") {
    if (requireAuth()) return;
    const requestRecord = store.requests.find((item) => item.id === route[1]);
    if (!requestRecord) return sendJson(response, 404, { message: "Solicitud no encontrada." });
    const wasRevoked = requestIsRevoked(requestRecord);
    const revokedAt = new Date().toISOString();
    requestRecord.revokedAt ||= revokedAt;
    requestRecord.status = "revoked";
    if (!wasRevoked) {
      requestRecord.audit ||= [];
      requestRecord.audit.push({ action: "link_revoked", at: requestRecord.revokedAt, actor: "recruitment" });
    }
    await persist(store);
    return sendJson(response, 200, { request: requestRecord });
  }
  if (request.method === "POST" && route[0] === "requests" && route[2] === "resend") {
    if (requireAuth()) return;
    const requestRecord = store.requests.find((item) => item.id === route[1]);
    if (!requestRecord) return sendJson(response, 404, { message: "Solicitud no encontrada." });
    if (!requestIsRevoked(requestRecord) && !requestIsExpired(requestRecord)) return sendJson(response, 409, { message: "El link todavía está activo. Usa un recordatorio o revócalo antes de generar otro." });
    const body = await readBody(request);
    const now = new Date();
    // El link nuevo se arma aparte y solo se aplica si el envío no falló: así un fallo (o una segunda llamada) no deja la solicitud con un token que nadie recibió.
    const newLink = { token: createRequestToken(requestRecord.personId), expiresAt: new Date(now.getTime() + config.linkTtlDays * 24 * 60 * 60 * 1000).toISOString() };
    const notification = await sendDocumentRequest({ request: { ...requestRecord, ...newLink }, recruiter, channel: body.channel || requestRecord.dispatchedChannel || "email", type: "resend" });
    recordNotification(requestRecord, notification);
    if (notification.status === "failed") {
      await persist(store);
      return sendJson(response, 502, { message: `No se pudo enviar ${notification.channel === "email" ? "el correo" : "el WhatsApp"}: ${notification.error}`, notification, request: requestRecord });
    }
    Object.assign(requestRecord, newLink);
    requestRecord.revokedAt = null;
    requestRecord.status = "collecting";
    requestRecord.dispatchedAt = notification.queuedAt;
    requestRecord.dispatchedChannel = notification.channel;
    requestRecord.audit ||= [];
    requestRecord.audit.push({ action: "link_resent", at: notification.queuedAt, actor: "recruitment", channel: notification.channel });
    await persist(store);
    return sendJson(response, 200, { notification, request: requestRecord });
  }
  if (request.method === "POST" && route[0] === "requests" && route[2] === "documents" && route[4] === "upload") {
    const requestRecord = store.requests.find((item) => item.id === route[1]);
    const document = requestRecord?.documents.find((item) => item.id === route[3]);
    if (!requestRecord || !document) return sendJson(response, 404, { message: "Documento no encontrado." });
    if (!privacyConsentOf(requestRecord)) return sendJson(response, 428, { message: PRIVACY_CONSENT_REQUIRED_MESSAGE, code: "privacy_consent_required" });
    if (isCandidateBlocked(requestRecord) && !canCandidateUpload(requestRecord, document.id)) return sendJson(response, 423, { ...requestBlockPayload(requestRecord), requestedDocumentId: document.id });
    const body = await readBody(request);
    const unavailableMessage = requestUnavailableMessage(requestRecord);
    if (unavailableMessage) return sendJson(response, 410, { message: unavailableMessage, expiresAt: requestExpiresAt(requestRecord), revokedAt: requestRecord.revokedAt || null });
    if (requestRecord.status === "closed") return sendJson(response, 409, { message: CLOSED_REQUEST_MESSAGE });
    const uploadError = validateUpload(document, body);
    if (uploadError) return sendJson(response, 400, { message: uploadError, documentId: document.id });
    const fileBuffer = decodeFileContent(body.fileContent);
    if (fileBuffer && fileBuffer.length !== Number(body.fileSize)) return sendJson(response, 400, { message: "El tamaño declarado no coincide con el archivo recibido.", documentId: document.id });
    const wasBlocked = isCandidateBlocked(requestRecord);
    const replacement = ["correction_requested", "needs_correction"].includes(document.reviewStatus) || document.status?.startsWith("blocked_");
    document.status = "analyzing";
    const analysis = await reviewDocument({ document, person: requestRecord.person, replacement, mimeType: body.mimeType, fileSize: body.fileSize, signals: { ...body, filename: body.filename }, criteria: agentCriteria(store.agentTraining?.answers) });
    const storage = await createUploadTarget({ requestId: requestRecord.id, documentId: document.id, filename: body.filename, fileBuffer });
    const securityScan = scanUpload({ filename: body.filename, mimeType: body.mimeType, fileSize: body.fileSize });
    const uploadedAt = new Date().toISOString();
    const blocked = analysis.status === "blocked";
    document.status = blocked ? blockedDocumentStatus(analysis.blockReason?.code) : "received";
    document.reviewStatus = blocked ? "needs_correction" : "pending_human";
    document.correctionMessage = blocked ? analysis.blockReason?.message : null;
    document.blockReasonCode = blocked ? analysis.blockReason?.code : null;
    document.filename = body.filename || `${document.id}.pdf`;
    document.mimeType = body.mimeType;
    document.fileSize = Number(body.fileSize);
    document.uploadedAt = uploadedAt;
    document.extracted = analysis.extracted;
    document.alerts = analysis.alerts;
    document.alert = analysis.alerts[0]?.message || null;
    document.analysis = analysis;
    document.storage = storage;
    document.securityScan = securityScan;
    requestRecord.audit ||= [];
    requestRecord.audit.push({ action: "document_uploaded", documentId: document.id, at: document.uploadedAt, actor: "candidate", ocrProvider: analysis.provider, agentVersion: analysis.agent.version, storageProvider: storage.provider, securityProvider: securityScan.provider, analysisStatus: analysis.status, blockReasonCode: analysis.blockReason?.code || null });
    if (blocked) {
      requestRecord.status = "blocked";
      requestRecord.candidateAccessStatus = "blocked_document_mismatch";
      requestRecord.blockingDocumentId = document.id;
      requestRecord.blockReasonCode = analysis.blockReason?.code || "document_mismatch";
      requestRecord.blockMessage = analysis.blockReason?.message || "El documento no corresponde al requisito. Reemplázalo para continuar.";
      requestRecord.audit.push({ action: "candidate_blocked", documentId: document.id, reasonCode: requestRecord.blockReasonCode, at: uploadedAt, actor: "agent" });
    } else if (wasBlocked && requestRecord.blockingDocumentId === document.id) {
      requestRecord.status = "collecting";
      requestRecord.candidateAccessStatus = "active";
      requestRecord.blockingDocumentId = null;
      requestRecord.blockReasonCode = null;
      requestRecord.blockMessage = null;
      requestRecord.audit.push({ action: "candidate_unblocked", documentId: document.id, at: uploadedAt, actor: "agent" });
    } else {
      requestRecord.candidateAccessStatus ||= "active";
    }
    await persist(store);
    return sendJson(response, 200, { document, analysis, storage, securityScan, candidateBlock: blocked ? requestBlockPayload(requestRecord) : null, request: publicCandidateRequest(requestRecord) });
  }
  if (request.method === "POST" && route[0] === "requests" && route[2] === "documents" && route[4] === "request-correction") {
    if (requireAuth()) return;
    const requestRecord = store.requests.find((item) => item.id === route[1]);
    const document = requestRecord?.documents.find((item) => item.id === route[3]);
    if (!requestRecord || !document) return sendJson(response, 404, { message: "Documento no encontrado." });
    if (!canRequestCorrection(document)) return sendJson(response, 409, { message: "Solo puedes solicitar corrección sobre un documento recibido." });
    const body = await readBody(request);
    document.reviewStatus = "correction_requested";
    document.correctionMessage = body.message || "Necesitamos un archivo más legible o vigente.";
    document.requestedAt = new Date().toISOString();
    requestRecord.audit ||= [];
    requestRecord.audit.push({ action: "correction_requested", documentId: document.id, at: document.requestedAt, actor: "recruitment" });
    await persist(store);
    return sendJson(response, 200, { document, request: requestRecord });
  }
  if (request.method === "POST" && route[0] === "requests" && route[2] === "documents" && route[4] === "review") {
    if (requireAuth()) return;
    const requestRecord = store.requests.find((item) => item.id === route[1]);
    const document = requestRecord?.documents.find((item) => item.id === route[3]);
    if (!requestRecord || !document) return sendJson(response, 404, { message: "Documento no encontrado." });
    const body = await readBody(request);
    if (!isValidReviewDecision(body.decision)) return sendJson(response, 400, { message: "La decisión debe ser approved o needs_correction." });
    if (!canReviewDocument(document)) return sendJson(response, 409, { message: "No puedes revisar un documento que todavía no fue cargado." });
    const decision = body.decision === "approved" ? "validated" : "needs_correction";
    document.reviewStatus = decision;
    document.reviewNote = body.note || null;
    document.humanReviewedAt = new Date().toISOString();
    if (decision === "needs_correction") document.correctionMessage = body.note || "Revisa el archivo y cárgalo nuevamente.";
    requestRecord.audit ||= [];
    requestRecord.audit.push({ action: "human_review", documentId: document.id, decision, at: document.humanReviewedAt, actor: body.actor || "recruitment" });
    await persist(store);
    return sendJson(response, 200, { document, request: requestRecord });
  }
  if (request.method === "GET" && route[0] === "requests" && route[2] === "documents" && route[4] === "file") {
    if (requireAuth()) return;
    const requestRecord = store.requests.find((item) => item.id === route[1]);
    const document = requestRecord?.documents.find((item) => item.id === route[3]);
    if (!requestRecord || !document) return sendJson(response, 404, { message: "Documento no encontrado." });
    const fileBuffer = await readStoredFile(document.storage?.key);
    if (!fileBuffer) return sendJson(response, 404, { message: "Este documento no tiene un archivo guardado." });
    response.writeHead(200, {
      "Content-Type": document.mimeType || "application/octet-stream",
      "Content-Length": fileBuffer.length,
      "Content-Disposition": `inline; filename="${encodeURIComponent(document.filename || document.id)}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Access-Control-Allow-Origin": resolveAllowedOrigin(request.headers.origin),
      Vary: "Origin",
    });
    return response.end(fileBuffer);
  }
  if (request.method === "GET" && route[0] === "requests" && route[2] === "summary") {
    if (requireAuth()) return;
    const requestRecord = store.requests.find((item) => item.id === route[1]);
    if (!requestRecord) return sendJson(response, 404, { message: "Solicitud no encontrada." });
    return sendJson(response, 200, { summary: buildRequestSummary(requestRecord) });
  }
  if (request.method === "POST" && route[0] === "requests" && route[2] === "handoff") {
    if (requireAuth()) return;
    const requestRecord = store.requests.find((item) => item.id === route[1]);
    if (!requestRecord) return sendJson(response, 404, { message: "Solicitud no encontrada." });
    if (requestRecord.handoff) return sendJson(response, 200, { handoff: requestRecord.handoff, request: requestRecord, summary: buildRequestSummary(requestRecord) });
    const summary = buildRequestSummary(requestRecord);
    if (!summary.readyForEntry) return sendJson(response, 409, { message: "El expediente todavía tiene documentos pendientes, alertas o revisiones humanas.", pending: summary.pending, alerts: summary.alerts, reviewPending: summary.reviewPending });
    const handoff = createHandoff({ request: requestRecord, summary, criteria: agentCriteria(store.agentTraining?.answers) });
    requestRecord.handoff = handoff;
    requestRecord.handedOffAt = handoff.queuedAt;
    requestRecord.status = "closed";
    requestRecord.audit ||= [];
    requestRecord.audit.push({ action: "request_handed_off", at: handoff.queuedAt, actor: "recruitment", provider: handoff.provider, handoffId: handoff.id });
    await persist(store);
    return sendJson(response, 200, { handoff, request: requestRecord, summary: buildRequestSummary(requestRecord) });
  }
  if (request.method === "PATCH" && route[0] === "requests" && route.length === 2) {
    if (requireAuth()) return;
    const requestRecord = store.requests.find((item) => item.id === route[1]);
    if (!requestRecord) return sendJson(response, 404, { message: "Solicitud no encontrada." });
    const body = await readBody(request);
    if (body.status && !isValidRequestStatus(body.status)) return sendJson(response, 400, { message: "Estado de solicitud no válido." });
    if (body.status === "ready_for_entry") {
      const readiness = requestReadiness(requestRecord);
      if (!readiness.ready) return sendJson(response, 409, { message: "El expediente todavía tiene documentos pendientes, alertas o revisiones humanas.", pending: readiness.pending.length, alerts: readiness.alerts.length, reviewPending: readiness.humanReview.length });
    }
    if (body.status) requestRecord.status = body.status;
    await persist(store);
    return sendJson(response, 200, { request: requestRecord });
  }
  return sendJson(response, 404, { message: "Ruta no encontrada." });
}

const server = http.createServer((request, response) => {
  handleRequest(request, response).catch((error) => {
    console.error("Error interno no manejado:", error);
    sendJson(response, 500, { message: error.message || "Error interno." });
  });
});

server.listen(port, () => {
  console.log(`Nexo API disponible en http://localhost:${port}/api`);
});
