import nodemailer from "nodemailer";
import { config } from "../config.js";

// Envío del link a la persona. Con NOTIFICATIONS_PROVIDER=whatsapp-cloud y el canal
// "whatsapp", manda la plantilla aprobada por Meta (WhatsApp Cloud API); en cualquier
// otro caso solo registra el envío como antes ("log"), sin mandar nada.

const allowedChannels = new Set(["email", "whatsapp", "sms"]);

export function whatsappConfigured() {
  const whatsapp = config.whatsapp;
  return config.providers.notifications === "whatsapp-cloud" && Boolean(whatsapp.token && whatsapp.phoneNumberId && whatsapp.templateName);
}

function firstName(person) {
  return String(person?.name || "").trim().split(/\s+/)[0] || "";
}

function messageText(request, type) {
  const name = request.person?.name || "la persona";
  return type === "reminder" ? `Recordatorio documental para ${name}` : `Solicitud documental para ${name}`;
}

export function candidateLink(request) {
  return `${config.publicAppUrl.replace(/\/$/, "")}/candidate/${request.token}`;
}

function formatExpiry(isoDate) {
  return new Date(isoDate).toLocaleDateString("es-CL", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Santiago" });
}

// Meta exige el número en formato internacional; se aceptan espacios, guiones y "+".
export function whatsappRecipient(phone) {
  const digits = String(phone || "").replace(/\D/g, "");
  return digits.length >= 8 ? digits : null;
}

// Variables de la plantilla nexo_documentacion_link_v1 (specs/INTEGRATION-MAP.md):
// {{1}} nombre, {{2}} reclutador, {{3}} cargo, {{4}} link, {{5}} vencimiento. Nunca RUT ni documentos.
export function templateParameters({ request, recruiter }) {
  return [
    firstName(request.person),
    recruiter?.name || "Reclutamiento",
    request.role,
    candidateLink(request),
    formatExpiry(request.expiresAt),
  ];
}

async function sendWhatsAppTemplate({ request, recruiter, to }) {
  const { apiBaseUrl, graphVersion, phoneNumberId, token, templateName, templateLanguage } = config.whatsapp;
  const response = await fetch(`${apiBaseUrl.replace(/\/$/, "")}/${graphVersion}/${phoneNumberId}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to,
      type: "template",
      // Meta devuelve este valor en cada aviso de estado del webhook: así se sabe a qué solicitud pertenece.
      biz_opaque_callback_data: request.id,
      template: {
        name: templateName,
        language: { code: templateLanguage },
        components: [{ type: "body", parameters: templateParameters({ request, recruiter }).map((text) => ({ type: "text", text })) }],
      },
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error?.message || `WhatsApp respondió ${response.status}.`);
  const providerMessageId = payload.messages?.[0]?.id;
  if (!providerMessageId) throw new Error("WhatsApp no devolvió el id del mensaje.");
  return providerMessageId;
}

export function resendConfigured() {
  return Boolean(config.resend.apiKey && config.resend.from);
}

export function smtpConfigured() {
  return Boolean(config.smtp.user && config.smtp.password && config.smtp.from);
}

// El canal de correo está disponible si hay al menos un proveedor: Resend, o el respaldo por SMTP.
export function emailConfigured() {
  return resendConfigured() || smtpConfigured();
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}

// Correo con el link del candidato. Igual que el WhatsApp: nunca lleva el RUT ni documentos.
// Lista los documentos pendientes por nombre (sin datos de la persona) y cierra con pie de firma y aviso de seguridad.
export function emailContent({ request, recruiter, type }) {
  const name = firstName(request.person);
  const greeting = name ? `Hola ${name},` : "Hola,";
  const recruiterName = recruiter?.name || "Reclutamiento";
  const link = candidateLink(request);
  const expiry = formatExpiry(request.expiresAt);
  const reminder = type === "reminder";
  const renewed = type === "resend";
  const renewedNote = "Este es tu enlace nuevo: el anterior ya no funciona.";
  const introFor = (role) => (reminder ? `Te recordamos que aún tienes documentos pendientes para tu ingreso como ${role}.` : `Para continuar con tu ingreso como ${role} necesitamos tus documentos.`);
  const subject = reminder ? "Recordatorio: documentos pendientes para tu ingreso a la empresa" : "Sube tus documentos para tu ingreso a la empresa";
  const pending = (request.documents || []).filter((document) => document.status !== "received").map((document) => document.shortName || document.name).filter(Boolean);
  const listText = pending.length ? ["", "Documentos que necesitamos:", ...pending.map((item) => `- ${item}`)] : [];
  const footerText = [
    "--",
    recruiterName,
    "Reclutamiento · Nexo",
    "",
    "Este correo se envió automáticamente desde el portal de documentación de la empresa. No respondas a este mensaje.",
    "El enlace es personal: no lo compartas. Nunca te pediremos contraseñas ni datos bancarios por correo.",
    "Si no esperabas este correo, puedes ignorarlo.",
  ];
  const text = [
    greeting,
    "",
    `${introFor(request.role)} Puedes subirlos desde el celular o el computador, sin crear una cuenta:`,
    ...(renewed ? ["", renewedNote] : []),
    "",
    link,
    ...listText,
    "",
    `El enlace vence el ${expiry}.`,
    "",
    ...footerText,
  ].join("\n");
  const listHtml = pending.length
    ? `<p style="margin:0 0 8px;font-size:14px;color:#475569;">Documentos que necesitamos:</p><ul style="margin:0 0 20px;padding-left:20px;font-size:14px;color:#0f172a;line-height:1.6;">${pending.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`
    : "";
  const html = `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(`Sube tus documentos antes del ${expiry}. Sin crear cuenta.`)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:24px 12px;"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;border:1px solid #e2e8f0;">
<tr><td style="padding:24px 28px 8px;font-size:13px;font-weight:600;letter-spacing:.04em;color:#475569;">NEXO · RECLUTAMIENTO</td></tr>
<tr><td style="padding:8px 28px 4px;font-size:20px;font-weight:600;line-height:1.3;">${escapeHtml(greeting)}</td></tr>
<tr><td style="padding:8px 28px 20px;font-size:15px;line-height:1.6;color:#334155;">${escapeHtml(introFor("\u0000")).replace("\u0000", `<strong>${escapeHtml(request.role)}</strong>`)} Puedes subirlos desde el celular o el computador, sin crear una cuenta.${renewed ? `<br><strong>${escapeHtml(renewedNote)}</strong>` : ""}</td></tr>
<tr><td style="padding:0 28px 20px;">${listHtml}<a href="${escapeHtml(link)}" style="display:inline-block;background:#0f172a;color:#ffffff;text-decoration:none;font-size:15px;font-weight:600;padding:12px 22px;border-radius:8px;">Subir mis documentos</a></td></tr>
<tr><td style="padding:0 28px 20px;font-size:13px;line-height:1.6;color:#64748b;">Si el botón no abre, copia este enlace en tu navegador:<br><a href="${escapeHtml(link)}" style="color:#334155;word-break:break-all;">${escapeHtml(link)}</a><br>El enlace vence el <strong>${escapeHtml(expiry)}</strong>.</td></tr>
<tr><td style="padding:16px 28px;border-top:1px solid #e2e8f0;font-size:14px;line-height:1.5;color:#0f172a;"><strong>${escapeHtml(recruiterName)}</strong><br><span style="color:#475569;">Reclutamiento · Nexo</span></td></tr>
<tr><td style="padding:0 28px 24px;font-size:12px;line-height:1.6;color:#94a3b8;">Este correo se envió automáticamente desde el portal de documentación de la empresa. No respondas a este mensaje.<br>El enlace es personal: no lo compartas. Nunca te pediremos contraseñas ni datos bancarios por correo. Si no esperabas este correo, puedes ignorarlo.</td></tr>
</table></td></tr></table></body></html>`;
  return { subject, text, html };
}

async function sendEmailWithResend({ request, recruiter, type }) {
  const { apiBaseUrl, apiKey, from } = config.resend;
  const content = emailContent({ request, recruiter, type });
  const response = await fetch(`${apiBaseUrl.replace(/\/$/, "")}/emails`, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: [request.person.email], subject: content.subject, text: content.text, html: content.html }),
    signal: AbortSignal.timeout(15_000),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.message || `Resend respondió ${response.status}.`);
  if (!payload.id) throw new Error("Resend no devolvió el id del correo.");
  return payload.id;
}

// Respaldo: el mismo correo (texto + HTML) por SMTP. Gmail reescribe el remitente a la cuenta autenticada.
async function sendEmailWithSmtp({ request, recruiter, type }) {
  const { host, port, secure, user, password, from } = config.smtp;
  const content = emailContent({ request, recruiter, type });
  const transport = nodemailer.createTransport({ host, port, secure, auth: { user, pass: password }, connectionTimeout: 15_000, greetingTimeout: 15_000, socketTimeout: 20_000 });
  try {
    const info = await transport.sendMail({ from, to: request.person.email, subject: content.subject, text: content.text, html: content.html });
    return info.messageId || "smtp-sin-id";
  } finally {
    transport.close();
  }
}

// Resend primero; si falla (clave inválida, cuenta suspendida, red caída), se intenta por SMTP. Sin Resend, solo SMTP.
async function sendEmail({ request, recruiter, type }) {
  let resendError = null;
  if (resendConfigured()) {
    try {
      return { provider: "resend", providerMessageId: await sendEmailWithResend({ request, recruiter, type }) };
    } catch (error) {
      resendError = error;
      if (!smtpConfigured()) throw error;
    }
  }
  try {
    return { provider: "smtp", providerMessageId: await sendEmailWithSmtp({ request, recruiter, type }), ...(resendError ? { fallbackFrom: "resend", fallbackReason: resendError.message } : {}) };
  } catch (error) {
    throw new Error(resendError ? `Resend: ${resendError.message}; respaldo SMTP: ${error.message}` : error.message);
  }
}

export async function sendDocumentRequest({ request, recruiter, channel = "email", type = "request" }) {
  const selectedChannel = allowedChannels.has(channel) ? channel : "email";
  const queuedAt = new Date().toISOString();
  const base = { id: `notification-${Date.now()}`, channel: selectedChannel, queuedAt, type, message: messageText(request, type) };

  if (selectedChannel === "email" && emailConfigured()) {
    const to = request.person.email;
    if (!to) return { ...base, provider: resendConfigured() ? "resend" : "smtp", recipient: null, status: "failed", error: "La persona no tiene un correo registrado." };
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return { ...base, provider: resendConfigured() ? "resend" : "smtp", recipient: to, status: "failed", error: "El correo registrado no es válido." };
    try {
      const sent = await sendEmail({ request, recruiter, type });
      return { ...base, ...sent, recipient: to, status: "accepted" };
    } catch (error) {
      return { ...base, provider: resendConfigured() ? "resend" : "smtp", recipient: to, status: "failed", error: error.message };
    }
  }

  if (selectedChannel !== "whatsapp" || !whatsappConfigured()) {
    return {
      ...base,
      provider: config.providers.notifications,
      recipient: request.person.email,
      status: config.providers.notifications === "log" ? "queued" : "adapter_pending",
    };
  }

  const to = whatsappRecipient(request.person.phone);
  if (!to) return { ...base, provider: "whatsapp-cloud", recipient: null, status: "failed", error: "La persona no tiene un teléfono registrado para WhatsApp." };
  try {
    const providerMessageId = await sendWhatsAppTemplate({ request, recruiter, to });
    return { ...base, provider: "whatsapp-cloud", recipient: to, status: "accepted", providerMessageId };
  } catch (error) {
    return { ...base, provider: "whatsapp-cloud", recipient: to, status: "failed", error: error.message };
  }
}
