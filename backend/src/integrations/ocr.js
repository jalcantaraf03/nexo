import { config } from "../config.js";
import { analyzeWithAnthropic } from "./ocrAnthropic.js";

function matchesAny(value, patterns) {
  return patterns.some((pattern) => value.includes(pattern));
}

function inferSignals({ document, person, replacement, signals = {} }) {
  const filename = String(signals.filename || "").toLowerCase();
  const detectedDocumentType = signals.detectedDocumentType || (matchesAny(filename, ["equivocado", "incorrecto", "otro-documento", "wrong-document"]) ? "wrong_document" : document.id);
  const issueDate = signals.issueDate || (signals.expired || matchesAny(filename, ["vencido", "expired"]) ? new Date(Date.now() - 31 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10) : document.id === "antecedentes" ? new Date().toISOString().slice(0, 10) : undefined);
  const confidence = Number(signals.confidence ?? (matchesAny(filename, ["ilegible", "blur", "borroso"]) ? 58 : document.type.includes("JPG") ? 99 : 96));
  const extractedName = signals.extractedName || (matchesAny(filename, ["nombre-distinto", "otra-persona"]) ? "Persona no identificada" : person.name);
  const extractedRut = signals.extractedRut || (matchesAny(filename, ["rut-distinto", "otra-persona"]) ? "11.111.111-1" : person.rut);
  const frontBackComplete = signals.frontBackComplete ?? !matchesAny(filename, ["reverso-faltante", "sin-reverso"]);
  const malware = Boolean(signals.malware || matchesAny(filename, ["malware", "virus", "infectado"]));
  const legibility = signals.legibility || (matchesAny(filename, ["ilegible", "blur", "borroso"]) ? "poor" : "good");
  const healthProvider = signals.healthProvider || (matchesAny(filename, ["isapre"]) ? "isapre" : matchesAny(filename, ["fonasa"]) ? "fonasa" : "");
  const healthPlanPercentage = signals.healthPlanPercentage ?? (healthProvider === "isapre" && !matchesAny(filename, ["sin-porcentaje"]) ? "7%" : "");
  return { filename, detectedDocumentType, issueDate, confidence, extractedName, extractedRut, frontBackComplete, malware, legibility, replacement, healthProvider, healthPlanPercentage };
}

async function inferFromAnthropic({ document, person, signals }) {
  const fileBuffer = Buffer.from(signals.fileContent, "base64");
  const result = await analyzeWithAnthropic({ document, person, fileBuffer, mimeType: signals.mimeType });
  return {
    filename: String(signals.filename || "").toLowerCase(),
    detectedDocumentType: result.detectedDocumentType || document.id,
    issueDate: result.issueDate || undefined,
    confidence: result.confidence,
    extractedName: result.name,
    extractedRut: result.rut,
    frontBackComplete: result.frontBackComplete,
    malware: false,
    legibility: result.legible && result.confidence >= 60 ? "good" : "poor",
    healthProvider: result.healthProvider,
    healthPlanPercentage: result.healthPlanPercentage,
  };
}

function canUseAnthropic(signals) {
  return config.providers.ocr === "anthropic" && Boolean(config.anthropicApiKey) && Boolean(signals.fileContent);
}

// Alertas que salen de la lectura. Exportada para probar que las guionadas no aparecen con lectura real.
export function ocrAlerts({ document, person, replacement, signals = {}, inferred, mode }) {
  const alerts = [];
  // Las dos alertas guionadas de abajo son parte de la demo simulada; con lectura real solo cuenta lo que la IA vio.
  const scenarioDriven = mode === "live" || inferred.detectedDocumentType !== document.id || inferred.legibility === "poor" || inferred.extractedName !== person.name || inferred.extractedRut !== person.rut || inferred.frontBackComplete === false || inferred.malware || Boolean(signals.expired);
  if (!replacement && !scenarioDriven && document.id === "identity") alerts.push({ code: "legibility", message: "El reverso de la cédula no se distingue con claridad." });
  if (!replacement && !scenarioDriven && document.id === "antecedentes") alerts.push({ code: "validity", message: "Confirma que el certificado no tenga más de 30 días de emitido." });
  if (inferred.legibility === "poor") alerts.push({ code: "legibility", message: "La imagen no permite leer la información principal." });
  if (!inferred.frontBackComplete) alerts.push({ code: "missing_page", message: "Falta una cara del documento solicitado." });
  if (inferred.malware) alerts.push({ code: "malware", message: "El archivo no superó el control de seguridad." });
  if (document.id === "antecedentes" && inferred.issueDate && new Date(inferred.issueDate).getTime() < Date.now() - 30 * 24 * 60 * 60 * 1000) alerts.push({ code: "validity", message: "El certificado supera los 30 días de vigencia." });
  return alerts;
}

// Contador en memoria: se reinicia con el servidor, lo que solo puede dar lecturas de más el día de un reinicio.
const dailyReads = { day: "", count: 0 };

// Reserva una lectura del cupo del día; false si ya se alcanzó el tope.
export function takeDailyRead(now = new Date()) {
  const day = now.toISOString().slice(0, 10);
  if (dailyReads.day !== day) Object.assign(dailyReads, { day, count: 0 });
  if (dailyReads.count >= config.aiDailyReadLimit) return false;
  dailyReads.count += 1;
  return true;
}

// Sin lectura real no se inventa una: el documento pasa a revisión humana con el motivo a la vista,
// en vez de recibir el resultado simulado como si fuera de la IA.
function unavailableAnalysis(message, error) {
  return {
    provider: config.providers.ocr,
    mode: "ai_unavailable",
    unavailable: true,
    status: "pending_human",
    extracted: { name: "", rut: "", confidence: 0, issueDate: undefined },
    alerts: [{ code: "ai_unavailable", message }],
    detectedDocumentType: null,
    frontBackComplete: null,
    error,
    analyzedAt: new Date().toISOString(),
  };
}

export async function analyzeDocument({ document, person, replacement = false, signals = {} }) {
  let inferred;
  let mode;
  if (canUseAnthropic(signals)) {
    if (!takeDailyRead()) {
      console.warn(`Tope diario de lecturas con IA alcanzado (${config.aiDailyReadLimit}).`);
      return unavailableAnalysis("Se alcanzó el tope diario de lecturas con IA; este documento queda para revisión manual.", "daily_limit");
    }
    try {
      inferred = await inferFromAnthropic({ document, person, signals });
      mode = "live";
    } catch (error) {
      console.error("Anthropic OCR falló:", error.message);
      return unavailableAnalysis("La IA no pudo leer este documento; queda para revisión manual.", error.message);
    }
  } else {
    inferred = inferSignals({ document, person, replacement, signals });
    mode = config.providers.ocr === "mock-ocr" ? "simulated" : "adapter_pending";
  }

  const extracted = {
    name: inferred.extractedName,
    rut: inferred.extractedRut,
    confidence: inferred.confidence,
    issueDate: inferred.issueDate,
    healthProvider: inferred.healthProvider || "",
    healthPlanPercentage: inferred.healthPlanPercentage || "",
  };
  const alerts = ocrAlerts({ document, person, replacement, signals, inferred, mode });
  return {
    provider: config.providers.ocr,
    mode,
    status: alerts.length ? "needs_correction" : "pending_human",
    extracted,
    alerts,
    detectedDocumentType: inferred.detectedDocumentType,
    frontBackComplete: inferred.frontBackComplete,
    analyzedAt: new Date().toISOString(),
  };
}
