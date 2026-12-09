function positiveInteger(value, fallback) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function parseServiceAccount(value) {
  if (!value) return null;
  const text = value.trim().startsWith("{") ? value : Buffer.from(value, "base64").toString("utf8");
  try {
    const parsed = JSON.parse(text);
    return parsed.client_email && parsed.private_key ? parsed : null;
  } catch {
    return null;
  }
}

export const config = Object.freeze({
  port: positiveInteger(process.env.PORT, 4000),
  linkTtlDays: positiveInteger(process.env.LINK_TTL_DAYS, 7),
  maxUploadBytes: positiveInteger(process.env.MAX_UPLOAD_BYTES, 10 * 1024 * 1024),
  allowedOrigins: (process.env.ALLOWED_ORIGIN || "*").split(",").map((origin) => origin.trim()).filter(Boolean),
  providers: Object.freeze({
    ocr: process.env.OCR_PROVIDER || "mock-ocr",
    storage: process.env.STORAGE_PROVIDER || "local-pilot",
    notifications: process.env.NOTIFICATIONS_PROVIDER || "log",
    antivirus: process.env.ANTIVIRUS_PROVIDER || "log",
    onboarding: process.env.ONBOARDING_PROVIDER || "log",
  }),
  whatsappWebhookVerifyToken: process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN || "nexo-dev-token",
  // URL pública del front: arma el link /candidate/:token que viaja en el WhatsApp.
  publicAppUrl: process.env.PUBLIC_APP_URL || "http://localhost:5180",
  whatsapp: Object.freeze({
    apiBaseUrl: process.env.WHATSAPP_API_BASE_URL || "https://graph.facebook.com",
    graphVersion: process.env.WHATSAPP_GRAPH_VERSION || "v24.0",
    phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID || null,
    token: process.env.WHATSAPP_TOKEN || null,
    // Con la clave se valida X-Hub-Signature-256 en el webhook; sin ella, los avisos de Meta se rechazan.
    appSecret: process.env.WHATSAPP_APP_SECRET || null,
    templateName: process.env.WHATSAPP_TEMPLATE_NAME || "nexo_documentacion_link_v1",
    templateLanguage: process.env.WHATSAPP_TEMPLATE_LANG || "es",
  }),
  // Correo transaccional con Resend. Sin RESEND_API_KEY el canal "email" solo se registra, como antes.
  resend: Object.freeze({
    apiBaseUrl: process.env.RESEND_API_BASE_URL || "https://api.resend.com",
    apiKey: process.env.RESEND_API_KEY || null,
    from: process.env.EMAIL_FROM || "Reclutamiento Nexo <reclutamiento@ejemplo.cl>",
  }),
  // Respaldo del correo por SMTP (Gmail con contraseña de aplicación). Se usa solo si Resend falla o no está configurado.
  smtp: Object.freeze({
    host: process.env.SMTP_HOST || "smtp.gmail.com",
    port: positiveInteger(process.env.SMTP_PORT, 465),
    secure: (process.env.SMTP_SECURE || "true") !== "false",
    user: process.env.SMTP_USER || null,
    // Google muestra la contraseña de aplicación en grupos de 4 separados por espacios; el servidor SMTP la espera sin ellos.
    password: (process.env.SMTP_PASSWORD || "").replace(/\s+/g, "") || null,
    from: process.env.SMTP_FROM || (process.env.SMTP_USER ? `Reclutamiento Nexo <${process.env.SMTP_USER}>` : null),
  }),
  pilotRecruiterPassword: process.env.PILOT_RECRUITER_PASSWORD || "cambia-esta-clave",
  sessionTtlHours: positiveInteger(process.env.SESSION_TTL_HOURS, 12),
  // Confianza de la lectura: bajo `blockConfidence` bloquea por ilegible; entre ambos pasa con aviso para Reclutamiento.
  agent: Object.freeze({
    blockConfidence: positiveInteger(process.env.AGENT_BLOCK_CONFIDENCE, 60),
    reviewConfidence: positiveInteger(process.env.AGENT_REVIEW_CONFIDENCE, 85),
  }),
  googleClientId: process.env.GOOGLE_CLIENT_ID || null,
  googleAllowedDomain: process.env.GOOGLE_ALLOWED_DOMAIN || "",
  anthropicApiKey: process.env.ANTHROPIC_API_KEY || null,
  anthropicModel: process.env.ANTHROPIC_OCR_MODEL || "claude-sonnet-5-5",
  // Tope de lecturas con IA por día (UTC). Protege el saldo si alguien sube y reemplaza archivos en loop desde un link
  // público; al llegar al tope el documento va a revisión humana, igual que cuando la IA falla.
  aiDailyReadLimit: positiveInteger(process.env.AI_DAILY_READ_LIMIT, 150),
  sheets: Object.freeze({
    enabled: process.env.SHEETS_PROVIDER === "google-sheets",
    spreadsheetId: process.env.SHEETS_SPREADSHEET_ID || null,
    // JSON de la cuenta de servicio de Google, tal cual o en base64 (una sola línea en el panel de Render).
    serviceAccount: parseServiceAccount(process.env.GOOGLE_SERVICE_ACCOUNT_JSON),
    tokenUrl: process.env.GOOGLE_TOKEN_URL || "https://oauth2.googleapis.com/token",
    apiBaseUrl: process.env.SHEETS_API_BASE_URL || "https://sheets.googleapis.com",
  }),
  databaseUrl: process.env.DATABASE_URL || null,
});

export function integrationStatus() {
  return {
    ocr: config.providers.ocr,
    storage: config.providers.storage,
    notifications: config.providers.notifications,
    antivirus: config.providers.antivirus,
    onboarding: config.providers.onboarding,
    configured: {
      ocr: config.providers.ocr !== "mock-ocr",
      storage: config.providers.storage !== "local-pilot",
      notifications: config.providers.notifications !== "log",
      antivirus: config.providers.antivirus !== "log",
      onboarding: config.providers.onboarding !== "log",
    },
    humanReview: "required",
  };
}
