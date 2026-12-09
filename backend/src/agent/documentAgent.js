import { config } from "../config.js";
import { analyzeDocument } from "../integrations/ocr.js";
import { agentCriteria } from "./training.js";

const agentName = "Nexo Document Agent";
const agentVersion = "0.1.0";

function check(id, label, status, detail) {
  return { id, label, status, detail };
}

function isPhoto(document) {
  return document.type.includes("JPG");
}

// El OCR real (cuando esté activo) devuelve texto libre — comparar con "===" contra el
// nombre/RUT guardado rechazaría casi cualquier lectura real por mayúsculas, acentos,
// espacios extra o el formato del RUT (con puntos/guión vs. sin ellos).
function normalizeText(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function normalizeRut(value) {
  return String(value || "").toLowerCase().replace(/[^0-9k]/g, "");
}

// Un documento real no siempre trae los dos datos ni el nombre igual que la ficha: un CV no lleva RUT,
// una cédula lleva el nombre completo. Reglas:
// - RUT: si el documento lo trae, tiene que coincidir; si no lo trae, no se usa.
// - Nombre: todas las palabras del nombre más corto tienen que estar en el más largo, con al menos
//   dos palabras ("José Alcántara" ⊂ "José Antonio Alcántara Fuentes"; "José" solo no alcanza).
// - Sin nombre ni RUT (p. ej. una foto carnet) no hay con qué comparar: no bloquea, lo ve Reclutamiento.
function nameTokens(value) {
  return normalizeText(value).split(" ").filter(Boolean);
}

function namesMatch(extractedName, personName) {
  const [shorter, longer] = [nameTokens(extractedName), nameTokens(personName)].sort((a, b) => a.length - b.length);
  const minimum = Math.min(2, nameTokens(personName).length);
  return shorter.length >= minimum && shorter.every((token) => longer.includes(token));
}

export function identityCheck(extracted, person) {
  const hasName = Boolean(normalizeText(extracted?.name));
  const hasRut = Boolean(normalizeRut(extracted?.rut));
  if (!hasName && !hasRut) return "no_data";
  if (hasRut && normalizeRut(extracted.rut) !== normalizeRut(person.rut)) return "mismatch";
  if (hasName && !namesMatch(extracted.name, person.name)) return "mismatch";
  return "passed";
}

export function identityMatches(extracted, person) {
  return identityCheck(extracted, person) !== "mismatch";
}

function hasAlert(alerts, code) {
  return alerts.some((alert) => alert.code === code);
}

function addAlert(alerts, code, message) {
  if (!hasAlert(alerts, code)) alerts.push({ code, message });
}

function blockingStatus(code) {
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

const DAY_MS = 24 * 60 * 60 * 1000;

function olderThan(isoDate, days) {
  const time = new Date(isoDate).getTime();
  return Number.isFinite(time) && time < Date.now() - days * DAY_MS;
}

// Ajusta las alertas del OCR según los criterios de Reclutamiento (panel "Entrenar agente").
// Las alertas que dejan de bloquear no se borran: pasan a un código de revisión, para que Reclutamiento las vea.
function applyCriteria({ alerts, analysis, document, criteria }) {
  let result = [...alerts];
  if (document.id === "identity" && analysis.frontBackComplete === false) {
    if (criteria.identity_format === "front_only") {
      result = result.map((alert) => alert.code === "missing_page" ? { code: "missing_back_review", message: "Falta el reverso de la cédula; por criterio de Reclutamiento no bloquea, revísalo." } : alert);
    } else if (criteria.identity_format === "any_readable") {
      result = result.filter((alert) => alert.code !== "missing_page");
    }
  }
  if (criteria.validity_scope === "all_documents" && document.id !== "antecedentes" && analysis.extracted?.issueDate && olderThan(analysis.extracted.issueDate, Number(criteria.validity_days) || 30)) {
    addAlert(result, "validity", `Por criterio de Reclutamiento, todo documento debe tener máximo ${Number(criteria.validity_days) || 30} días de emitido.`);
  }
  if (document.id === "salud" && criteria.health_certificate === "plan_percentage" && analysis.extracted?.healthProvider === "isapre" && !analysis.extracted?.healthPlanPercentage) {
    addAlert(result, "health_plan_review", "El certificado es de ISAPRE y no informa el porcentaje del plan.");
  }
  return result;
}

export async function reviewDocument({ document, person, replacement = false, mimeType, fileSize, signals = {}, criteria = agentCriteria() }) {
  const analysis = await analyzeDocument({ document, person, replacement, signals });
  const normalizedMimeType = String(mimeType || "").toLowerCase();
  const allowedMimeTypes = isPhoto(document) ? ["image/jpeg", "image/png"] : ["application/pdf"];
  const formatPassed = allowedMimeTypes.includes(normalizedMimeType);
  if (analysis.unavailable) return unreadableReview({ analysis, formatPassed, isPhotoDocument: isPhoto(document), normalizedMimeType, fileSize, criteria });
  // Criterio "siempre manual" para salud: solo se valida el formato y el documento va a revisión humana.
  if (document.id === "salud" && criteria.health_certificate === "manual_always") {
    return unreadableReview({ analysis: { ...analysis, alerts: [{ code: "manual_by_criteria", message: "Por criterio de Reclutamiento, este documento se revisa a mano." }] }, formatPassed, isPhotoDocument: false, normalizedMimeType, fileSize, criteria, status: "manual_by_criteria" });
  }
  const identity = identityCheck(analysis.extracted, person);
  const identityPassed = identity !== "mismatch";
  const confidence = Number(analysis.extracted.confidence);
  // Dos umbrales: bajo el de bloqueo la lectura no sirve; entre ambos pasa con aviso para Reclutamiento.
  const confidenceDelta = ({ strict: 10, standard: 0, flexible: -10 })[criteria.confidence_level] ?? 0;
  const confidenceBlocks = confidence < config.agent.blockConfidence + confidenceDelta;
  const confidenceReview = !confidenceBlocks && confidence < config.agent.reviewConfidence + confidenceDelta;
  const documentTypePassed = analysis.detectedDocumentType === document.id;
  const alerts = applyCriteria({ alerts: analysis.alerts, analysis, document, criteria });
  const legibilityPassed = !hasAlert(alerts, "legibility") && !confidenceBlocks;
  const validityPassed = !hasAlert(alerts, "validity");
  const frontBackPassed = !hasAlert(alerts, "missing_page") && !hasAlert(alerts, "missing_back_review");

  if (!formatPassed) alerts.push({ code: "format", message: `El archivo debe ser ${isPhoto(document) ? "JPG o PNG" : "PDF"}.` });
  if (!documentTypePassed) addAlert(alerts, "wrong_document_type", `El archivo corresponde a otro tipo de documento. Se esperaba ${document.shortName}.`);
  if (!identityPassed) alerts.push({ code: "identity_mismatch", message: "El nombre o RUT no coincide con la persona seleccionada." });
  if (confidenceBlocks) addAlert(alerts, "low_confidence", "La lectura automática tiene baja confianza y no permite continuar.");
  if (confidenceReview) addAlert(alerts, "confidence_review", `La lectura tiene ${confidence}% de confianza: revisa el documento.`);

  const checks = [
    check("format", "Formato", formatPassed ? "passed" : "alert", formatPassed ? "Formato compatible" : "Formato no compatible"),
    check("document_type", "Tipo documental", documentTypePassed ? "passed" : "alert", documentTypePassed ? "Corresponde al requisito" : "Documento equivocado"),
    check("legibility", "Legibilidad", !legibilityPassed ? "alert" : confidenceReview ? "review" : "passed", !legibilityPassed ? "Revisar calidad de imagen" : `${confidence}% de confianza`),
    check("identity", "Identidad", identity === "passed" ? "passed" : identity === "no_data" ? "not_evaluated" : "alert", { passed: "Nombre y RUT coinciden", no_data: "El documento no trae nombre ni RUT", mismatch: "Revisar nombre y RUT" }[identity]),
    check("validity", "Vigencia", validityPassed ? "passed" : "alert", validityPassed ? "Sin alerta de vigencia" : "Documento vencido"),
    check("front_back", "Páginas", hasAlert(alerts, "missing_page") ? "alert" : hasAlert(alerts, "missing_back_review") ? "review" : "passed", frontBackPassed ? "Páginas requeridas presentes" : "Falta una cara"),
    // Sin antivirus conectado no se puede afirmar que el archivo esté limpio: se informa como no verificado.
    check("malware", "Seguridad", hasAlert(alerts, "malware") ? "alert" : "not_evaluated", hasAlert(alerts, "malware") ? "Archivo bloqueado" : "Sin antivirus conectado"),
  ];

  // Si la lectura no sirve, el tipo y la identidad que la IA dedujo tampoco son confiables: se informa primero
  // que no se puede leer, para no decirle "documento equivocado" a quien subió una foto borrosa. "legibility" va antes
  // que "low_confidence" porque su mensaje le dice a la persona qué corregir (toda lectura bajo el umbral trae ambas).
  const blockingCodes = ["legibility", "low_confidence", "wrong_document_type", "identity_mismatch", "format", "validity", "missing_page", "malware"];
  const blockReason = blockingCodes.map((code) => alerts.find((alert) => alert.code === code)).find(Boolean);
  const blocked = Boolean(blockReason);

  return {
    ...analysis,
    alerts,
    status: blocked ? "blocked" : "pending_human",
    decision: blocked ? "needs_correction" : "human_review",
    blockReason: blockReason ? { code: blockReason.code, status: blockingStatus(blockReason.code), message: blockReason.message } : null,
    agent: {
      name: agentName,
      version: agentVersion,
      mode: "rules+ocr",
      status: "completed",
      nextStep: blocked ? "replace_blocked_document" : "human_review",
      humanReviewRequired: true,
      checks,
      criteria,
      input: { mimeType: normalizedMimeType, fileSize: Number(fileSize || 0) },
    },
  };
}

// La IA no devolvió lectura: solo se puede evaluar el formato. Si el formato falla se bloquea
// como siempre; si no, el documento va a revisión humana sin controles de contenido.
function unreadableReview({ analysis, formatPassed, isPhotoDocument, normalizedMimeType, fileSize, criteria, status = "ocr_unavailable" }) {
  const alerts = [...analysis.alerts];
  if (!formatPassed) alerts.push({ code: "format", message: `El archivo debe ser ${isPhotoDocument ? "JPG o PNG" : "PDF"}.` });
  const notEvaluated = (id, label) => check(id, label, "not_evaluated", status === "manual_by_criteria" ? "Revisión manual por criterio" : "Sin lectura de la IA");
  const checks = [
    check("format", "Formato", formatPassed ? "passed" : "alert", formatPassed ? "Formato compatible" : "Formato no compatible"),
    notEvaluated("document_type", "Tipo documental"),
    notEvaluated("legibility", "Legibilidad"),
    notEvaluated("identity", "Identidad"),
    notEvaluated("validity", "Vigencia"),
    notEvaluated("front_back", "Páginas"),
    notEvaluated("malware", "Seguridad"),
  ];
  const blockReason = formatPassed ? null : alerts.find((alert) => alert.code === "format");
  const blocked = Boolean(blockReason);
  return {
    ...analysis,
    alerts,
    status: blocked ? "blocked" : "pending_human",
    decision: blocked ? "needs_correction" : "human_review",
    blockReason: blockReason ? { code: blockReason.code, status: blockingStatus(blockReason.code), message: blockReason.message } : null,
    agent: {
      name: agentName,
      version: agentVersion,
      mode: "rules+ocr",
      status,
      nextStep: blocked ? "replace_blocked_document" : "human_review",
      humanReviewRequired: true,
      checks,
      criteria,
      input: { mimeType: normalizedMimeType, fileSize: Number(fileSize || 0) },
    },
  };
}

export function agentStatus() {
  return {
    name: agentName,
    version: agentVersion,
    mode: "rules+ocr",
    status: "pilot_ready",
    humanReviewRequired: true,
    description: "Prepara evidencia y alertas; no aprueba contrataciones.",
    rules: ["Tipo documental", "Formato", "Legibilidad", "Identidad", "Vigencia", "Páginas", "Seguridad"],
  };
}
